// The timetable parsing request: checks the image and the daily limits, asks the vision model to read the image and
// returns a validated parsing draft. Images and results are never stored.
import * as v from 'valibot';
import { parsingDraftSchema, type ParsingDraft } from '../src/shared/features/timetable/parsingDraft';
import {
  deviceIdHeader, isParseLevel, isParseSchool, levelHeader, maxImageBytes, schoolHeader, type ParseSchool,
} from '../src/shared/features/timetable/parsingContract';
import { timetableInstructions, timetableOutputShape } from './timetablePrompt';
import type { Reservation, UsageRequest } from './usageLedger';

export type ParsingConfig = {
  model: string;
  perDevice: number;
  perNetwork: number;
  neuronCap: number | null;
  hashSalt: string;
};

export type ParsingDeps = {
  runModel(model: string, input: object): Promise<unknown>;
  usage: { reserve(request: UsageRequest): Promise<Reservation>; recordNeurons(day: string, neurons: number): Promise<void> };
  config: ParsingConfig | null;
  now?: () => Date;
};

const maxOutputTokens = 4096;
const deviceIdPattern = /^[A-Za-z0-9_-]{16,128}$/;

// Workers AI neurons per million tokens, from Cloudflare's published prices. Only models listed here can be used, so
// every parse is counted against the daily cap.
const neuronRates: Record<string, { input: number; output: number }> = {
  '@cf/meta/llama-4-scout-17b-16e-instruct': { input: 24545, output: 77273 },
  '@cf/google/gemma-3-12b-it': { input: 31371, output: 50560 },
  '@cf/mistralai/mistral-small-3.1-24b-instruct': { input: 31876, output: 50488 },
};

// Charged when the model reports no usage: a large image's input plus the longest answer allowed.
const unreportedUsage = { prompt_tokens: 4000, completion_tokens: maxOutputTokens };

const modelAnswer = v.object({
  response: v.unknown(),
  usage: v.optional(v.object({ prompt_tokens: v.number(), completion_tokens: v.number() })),
});

export type ParsingVars = {
  PARSE_MODEL?: string;
  DEVICE_DAILY_LIMIT?: string;
  NETWORK_DAILY_LIMIT?: string;
  DAILY_NEURON_CAP?: string;
  USAGE_HASH_SALT?: string;
};

// Reads the limits from the Worker's settings. A missing or invalid setting disables parsing instead of removing a
// limit, except the neuron cap, whose absence means no cap.
export function readParsingConfig(vars: ParsingVars): ParsingConfig | null {
  const count = (text: string | undefined) => text !== undefined && /^\d+$/.test(text.trim()) ? Number(text) : null;
  const perDevice = count(vars.DEVICE_DAILY_LIMIT);
  const perNetwork = count(vars.NETWORK_DAILY_LIMIT);
  const capText = vars.DAILY_NEURON_CAP?.trim() ?? '';
  const neuronCap = capText === '' ? null : count(capText);
  if (!vars.PARSE_MODEL || !vars.USAGE_HASH_SALT || perDevice === null || perNetwork === null) return null;
  if (capText !== '' && neuronCap === null) return null;
  return { model: vars.PARSE_MODEL, perDevice, perNetwork, neuronCap, hashSalt: vars.USAGE_HASH_SALT };
}

export async function parseTimetable(request: Request, deps: ParsingDeps): Promise<Response> {
  if (request.method !== 'POST') return failure(405, 'method_not_allowed');
  const config = deps.config;
  const rates = config && neuronRates[config.model];
  if (!config || !rates) return failure(500, 'not_configured');

  const deviceId = request.headers.get(deviceIdHeader) ?? '';
  if (!deviceIdPattern.test(deviceId)) return failure(400, 'missing_device_id');
  const level = request.headers.get(levelHeader);
  if (!level) return failure(400, 'missing_level');
  if (!isParseLevel(level)) return failure(400, 'invalid_level');
  const schoolText = request.headers.get(schoolHeader);
  if (schoolText !== null && !isParseSchool(schoolText)) return failure(400, 'invalid_school');
  const school = schoolText as ParseSchool | null;
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'image/jpeg') return failure(415, 'unsupported_image');
  if (Number(request.headers.get('Content-Length') ?? 0) > maxImageBytes) return failure(413, 'image_too_large');
  const image = await readLimited(request.body, maxImageBytes);
  if (image === 'too_large') return failure(413, 'image_too_large');
  if (!isJpeg(image)) return failure(415, 'unsupported_image');

  const day = (deps.now?.() ?? new Date()).toISOString().slice(0, 10);
  const network = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const reservation = await deps.usage.reserve({
    day,
    deviceKey: await hash(config.hashSalt, day, 'device', deviceId),
    networkKey: await hash(config.hashSalt, day, 'network', network),
    limits: { perDevice: config.perDevice, perNetwork: config.perNetwork, neuronCap: config.neuronCap },
  });
  if (!reservation.ok) return failure(429, 'limit_reached', { limit: reservation.limit });

  let answer: unknown;
  try {
    answer = await deps.runModel(config.model, {
      messages: [
        { role: 'system', content: timetableInstructions(level, school) },
        { role: 'user', content: [
          { type: 'text', text: 'Read this timetable.' },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.toBase64()}` } },
        ] },
      ],
      response_format: { type: 'json_schema', json_schema: timetableOutputShape },
      max_tokens: maxOutputTokens,
      temperature: 0,
    });
  } catch {
    // Workers AI also fails this way once the account's free daily allowance is used up.
    return failure(503, 'parsing_unavailable');
  }

  const parsedAnswer = v.safeParse(modelAnswer, answer);
  const usage = (parsedAnswer.success && parsedAnswer.output.usage) || unreportedUsage;
  await deps.usage.recordNeurons(day, Math.ceil((usage.prompt_tokens * rates.input + usage.completion_tokens * rates.output) / 1e6));

  const draft = parsedAnswer.success ? readDraft(parsedAnswer.output.response) : null;
  return draft ? Response.json(draft) : failure(502, 'unreadable_result');
}

function readDraft(response: unknown): ParsingDraft | null {
  let output = response;
  if (typeof output === 'string') {
    try { output = JSON.parse(output); } catch { return null; }
  }
  const modules = typeof output === 'object' && output !== null ? (output as { modules?: unknown }).modules : undefined;
  const result = v.safeParse(parsingDraftSchema, { draftVersion: 1, modules });
  return result.success ? result.output : null;
}

// Reads the body but stops as soon as it passes the limit, since Content-Length can be missing or wrong.
async function readLimited(body: ReadableStream<Uint8Array> | null, limit: number): Promise<Uint8Array | 'too_large'> {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return 'too_large'; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

const isJpeg = (bytes: Uint8Array) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

// The day is part of the hash, so the same device or network can't be linked from one day to the next.
async function hash(salt: string, day: string, kind: string, value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}\n${day}\n${kind}\n${value}`));
  return new Uint8Array(digest).toHex();
}

function failure(status: number, error: string, details: Record<string, string> = {}): Response {
  return Response.json({ error, ...details }, { status });
}
