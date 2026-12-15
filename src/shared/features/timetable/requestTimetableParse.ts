// Sends a prepared timetable image to the parsing service and turns every outcome into either a validated parsing draft
// or a named failure with a message for the user. The service address is passed in, because the web view calls its own
// origin and the Android app calls the hosted one.
import * as v from 'valibot';
import { parsingDraftSchema, type ParsingDraft } from './parsingDraft';
import { mergeParsedModules } from './mergeParsedModules';
import { deviceIdHeader, levelHeader, schoolHeader, type ParseLevel, type ParseSchool } from './parsingContract';

export type ParseFailure =
  | 'offline' | 'device_limit' | 'network_limit' | 'service_limit' | 'unavailable' | 'unreadable_result' | 'no_timetable' | 'not_offered'
  | 'unexpected';
export type ParseOutcome = { ok: true; draft: ParsingDraft } | { ok: false; failure: ParseFailure };
export type ParseRequest = { jpeg: Blob; level: ParseLevel; school: ParseSchool | null; deviceId: string; baseUrl: string };

const manually = 'or enter your timetable manually.';
const failureMessages: Record<ParseFailure, string> = {
  offline: `Reading a timetable needs an internet connection. Connect and try again, ${manually}`,
  device_limit: `You've used all of today's timetable reads on this device. Try again tomorrow, ${manually}`,
  network_limit: `Too many timetables have been read from this network today. Try again tomorrow or from another network, ${manually}`,
  service_limit: `Timetable reading has reached its limit for today. Try again tomorrow, ${manually}`,
  unavailable: `Timetable reading isn't available right now. Try again later, ${manually}`,
  unreadable_result: `The timetable couldn't be read from this image. Try a clearer image, ${manually}`,
  no_timetable: `No timetable was found in this image. Use an image that shows the days and clock times, ${manually}`,
  not_offered: 'Reading a timetable from an image is only available for university Handbooks. Enter your timetable manually.',
  unexpected: `Something went wrong while reading the timetable. Try again, ${manually}`,
};

export const parseFailureMessage = (failure: ParseFailure): string => failureMessages[failure];

const limitFailures = { device: 'device_limit', network: 'network_limit', service: 'service_limit' } as const;

export async function requestTimetableParse(
  { jpeg, level, school, deviceId, baseUrl }: ParseRequest,
  send: typeof fetch = fetch,
): Promise<ParseOutcome> {
  let response: Response;
  try {
    response = await send(`${baseUrl}/api/parse-timetable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'image/jpeg',
        [deviceIdHeader]: deviceId,
        [levelHeader]: level,
        ...school ? { [schoolHeader]: school } : {},
      },
      body: jpeg,
    });
  } catch {
    return { ok: false, failure: 'offline' };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.status === 200) {
    const draft = v.safeParse(parsingDraftSchema, body);
    if (!draft.success) return { ok: false, failure: 'unreadable_result' };
    return draft.output.modules.length ? { ok: true, draft: mergeParsedModules(draft.output) } : { ok: false, failure: 'no_timetable' };
  }
  if (response.status === 429) {
    const limit = typeof body === 'object' && body !== null ? (body as { limit?: unknown }).limit : undefined;
    return { ok: false, failure: typeof limit === 'string' && limit in limitFailures ? limitFailures[limit as keyof typeof limitFailures] : 'service_limit' };
  }
  if (response.status === 502) return { ok: false, failure: 'unreadable_result' };
  if (response.status === 403) return { ok: false, failure: 'not_offered' };
  if (response.status === 503 || response.status === 500) return { ok: false, failure: 'unavailable' };
  return { ok: false, failure: 'unexpected' };
}
