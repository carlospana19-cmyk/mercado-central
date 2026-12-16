import { createVisualSearchHandler } from "./handler.ts";
import { createVisualQuotaGuard, readVisualQuotaConfig } from "./quota.ts";

Deno.serve(createVisualSearchHandler({
  getApiKey: () => Deno.env.get("OPENAI_API_KEY"),
  reserveQuota: createVisualQuotaGuard({
    getConfig: () => readVisualQuotaConfig((name) => Deno.env.get(name)),
  }),
}));
