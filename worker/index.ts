// Cloudflare Worker for app.moddue.com. Static assets serve the web view without running this code; it answers the
// `/api/*` requests, including timetable parsing with Workers AI, and exports the Durable Object that counts usage.
import { handleRequest } from './handler';
import { readParsingConfig, type ParsingVars } from './parseTimetable';
import { UsageCounter } from './usageCounter';

export { UsageCounter };

type Env = ParsingVars & {
  AI: { run(model: string, input: object): Promise<unknown> };
  USAGE: DurableObjectNamespace<UsageCounter>;
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, () => ({
      runModel: (model, input) => env.AI.run(model, input),
      // One ledger for the whole service, so the limits hold across every Worker instance.
      usage: env.USAGE.get(env.USAGE.idFromName('daily-usage')),
      config: readParsingConfig(env),
    }));
  },
};
