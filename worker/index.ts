// Cloudflare Worker for app.moddue.com. Static assets serve the web view without running this code; it answers the
// `/api/*` requests, including timetable parsing with Gemini, and exports the Durable Object that counts usage.
import { geminiModel } from './gemini';
import { handleRequest } from './handler';
import { readParsingConfig, type ParsingVars } from './parseTimetable';
import { UsageCounter } from './usageCounter';

export { UsageCounter };

type Env = ParsingVars & {
  USAGE: DurableObjectNamespace<UsageCounter>;
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, () => ({
      runModel: geminiModel(env.GEMINI_API_KEY ?? ''),
      // One ledger for the whole service, so the limits hold across every Worker instance.
      usage: env.USAGE.get(env.USAGE.idFromName('daily-usage')),
      config: readParsingConfig(env),
    }));
  },
};
