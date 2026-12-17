// Calls the Gemini API's generateContent for a model, with the Worker's API key, and returns the HTTP status and parsed
// body without judging them, so the parsing request decides what each answer means. The key never leaves this call.
export type ModelAnswer = { status: number; body: unknown };
export type RunModel = (model: string, request: object) => Promise<ModelAnswer>;

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models';
// A busy timetable took Gemini about 40 seconds in testing, and when overloaded it often never answers; past this the
// request is abandoned as unavailable.
const timeoutMs = 90_000;

export function geminiModel(apiKey: string, send: typeof fetch = fetch): RunModel {
  return async (model, request) => {
    const response = await send(`${endpoint}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
}
