// The timetable parsing request: checks the image and the daily limits, asks Gemini to read the image and returns a
// validated parsing draft. Images and results are never stored here.
import * as v from 'valibot';
import { parsingDraftSchema, type ParsingDraft } from '../src/shared/features/timetable/parsingDraft';
import {
  deviceIdHeader, isOfferedParseLevel, isParseLevel, isParseSchool, levelHeader, maxImageBytes, schoolHeader, type ParseSchool,
} from '../src/shared/features/timetable/parsingContract';
import type { RunModel } from './gemini';
import { timetableInstructions, timetableOutputShape } from './timetablePrompt';
import type { Reservation, UsageRequest } from './usageLedger';

export type ParsingConfig = {
  model: string;
  perDevice: number;
  perNetwork: number;
  perService: number | null;
  hashSalt: string;
};

export type ParsingDeps = {
  runModel: RunModel;
  usage: { reserve(request: UsageRequest): Promise<Reservation> };
  config: ParsingConfig | null;
  now?: () => Date;
};

// Gemini's thinking counts against this limit and used up to about 6,500 tokens on a busy timetable in testing.
const maxOutputTokens = 16384;
const deviceIdPattern = /^[A-Za-z0-9_-]{16,128}$/;
// The model name goes into the request's address, so only Gemini model names are accepted.
const modelPattern = /^gemini-[a-z0-9.-]+$/;

const modelAnswer = v.object({
  candidates: v.pipe(v.array(v.object({
    content: v.object({ parts: v.array(v.object({ text: v.optional(v.string()) })) }),
    finishReason: v.literal('STOP'),
  })), v.minLength(1)),
});

export type ParsingVars = {
  PARSE_MODEL?: string;
  GEMINI_API_KEY?: string;
  DEVICE_DAILY_LIMIT?: string;
  NETWORK_DAILY_LIMIT?: string;
  DAILY_PARSE_CAP?: string;
  USAGE_HASH_SALT?: string;
};

// Reads the limits from the Worker's settings. A missing or invalid setting disables parsing instead of removing a
// limit, except the service cap, whose absence means no cap. The API key is checked here but stays out of the config.
export function readParsingConfig(vars: ParsingVars): ParsingConfig | null {
  const count = (text: string | undefined) => text !== undefined && /^\d+$/.test(text.trim()) ? Number(text) : null;
  const perDevice = count(vars.DEVICE_DAILY_LIMIT);
  const perNetwork = count(vars.NETWORK_DAILY_LIMIT);
  const capText = vars.DAILY_PARSE_CAP?.trim() ?? '';
  const perService = capText === '' ? null : count(capText);
  if (!vars.PARSE_MODEL || !modelPattern.test(vars.PARSE_MODEL) || !vars.GEMINI_API_KEY || !vars.USAGE_HASH_SALT) return null;
  if (perDevice === null || perNetwork === null || (capText !== '' && perService === null)) return null;
  return { model: vars.PARSE_MODEL, perDevice, perNetwork, perService, hashSalt: vars.USAGE_HASH_SALT };
}

export async function parseTimetable(request: Request, deps: ParsingDeps): Promise<Response> {
  if (request.method !== 'POST') return failure(405, 'method_not_allowed');
  const config = deps.config;
  if (!config) return failure(500, 'not_configured');

  const deviceId = request.headers.get(deviceIdHeader) ?? '';
  if (!deviceIdPattern.test(deviceId)) return failure(400, 'missing_device_id');
  const level = request.headers.get(levelHeader);
  if (!level) return failure(400, 'missing_level');
  if (!isParseLevel(level)) return failure(400, 'invalid_level');
  if (!isOfferedParseLevel(level)) return failure(403, 'level_not_offered');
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
    limits: { perDevice: config.perDevice, perNetwork: config.perNetwork, perService: config.perService },
  });
  if (!reservation.ok) return failure(429, 'limit_reached', { limit: reservation.limit });

  let answer;
  const started = Date.now();
  // How long Gemini takes, for the Worker's logs, so the timeout can be checked against real parses.
  const took = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
  try {
    answer = await deps.runModel(config.model, {
      systemInstruction: { parts: [{ text: timetableInstructions(level, school) }] },
      contents: [{ role: 'user', parts: [
        { inlineData: { mimeType: 'image/jpeg', data: image.toBase64() } },
        { text: 'Read this timetable.' },
      ] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens,
        responseMimeType: 'application/json',
        responseJsonSchema: timetableOutputShape,
      },
    });
  } catch (error) {
    // No connection to Gemini, or no answer before the timeout.
    console.warn(`Gemini request failed after ${took()}: ${error instanceof Error ? error.name : 'unknown'}`);
    return failure(503, 'parsing_unavailable');
  }
  console.log(`Gemini answered ${answer.status} in ${took()}`);
  // Gemini's own daily quota can run out before the service cap, since its day starts at midnight Pacific time.
  if (answer.status === 429) return failure(429, 'limit_reached', { limit: 'service' });
  if (answer.status !== 200) {
    console.warn(`Gemini error: ${geminiError(answer.body)}`);
    return failure(503, 'parsing_unavailable');
  }

  const draft = readDraft(answer.body);
  return draft ? Response.json(draft) : failure(502, 'unreadable_result');
}

// An answer cut short, blocked or not valid JSON is unreadable, as is JSON that breaks the draft contract.
function readDraft(body: unknown): ParsingDraft | null {
  const answer = v.safeParse(modelAnswer, body);
  if (!answer.success) return null;
  let output: unknown;
  try { output = JSON.parse(answer.output.candidates[0].content.parts.map(part => part.text ?? '').join('')); } catch { return null; }
  const modules = typeof output === 'object' && output !== null ? (output as { modules?: unknown }).modules : undefined;
  const result = v.safeParse(parsingDraftSchema, { draftVersion: 1, modules });
  return result.success ? result.output : null;
}

// Gemini's error code and message, such as an unsupported region or a rejected key, for the Worker's logs. It holds no
// key, image or timetable text.
function geminiError(body: unknown): string {
  const error = typeof body === 'object' && body !== null ? (body as { error?: { status?: unknown; message?: unknown } }).error : undefined;
  return `${String(error?.status ?? 'no status')} ${String(error?.message ?? '').slice(0, 200)}`.trim();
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
