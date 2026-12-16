export type VisualQuotaDecision =
  | { allowed: true }
  | { allowed: false; reason: "unauthenticated" | "limit" };

export type VisualQuotaConfig = {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  userDailyLimit: number;
  globalDailyLimit: number;
};

type QuotaGuardDependencies = {
  getConfig: () => VisualQuotaConfig;
  fetcher?: typeof fetch;
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 5_000;
const MAX_POSTGRES_INTEGER = 2_147_483_647;
const USER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requiredEnv(getEnv: (name: string) => string | undefined, name: string) {
  const value = getEnv(name)?.trim();
  if (!value) throw new Error(`Missing required visual search configuration: ${name}`);
  return value;
}

function positiveInteger(value: string, name: string): number {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`Invalid visual search configuration: ${name}`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > MAX_POSTGRES_INTEGER) {
    throw new Error(`Invalid visual search configuration: ${name}`);
  }
  return parsed;
}

export function readVisualQuotaConfig(
  getEnv: (name: string) => string | undefined,
): VisualQuotaConfig {
  const supabaseUrl = requiredEnv(getEnv, "SUPABASE_URL");
  const parsedUrl = new URL(supabaseUrl);
  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.pathname !== "/" ||
    parsedUrl.search ||
    parsedUrl.hash ||
    parsedUrl.username ||
    parsedUrl.password
  ) {
    throw new Error("Invalid visual search configuration: SUPABASE_URL");
  }

  return {
    supabaseUrl: parsedUrl.origin,
    anonKey: requiredEnv(getEnv, "SUPABASE_ANON_KEY"),
    serviceRoleKey: requiredEnv(getEnv, "SUPABASE_SERVICE_ROLE_KEY"),
    userDailyLimit: positiveInteger(
      requiredEnv(getEnv, "VISUAL_SEARCH_USER_DAILY_LIMIT"),
      "VISUAL_SEARCH_USER_DAILY_LIMIT",
    ),
    globalDailyLimit: positiveInteger(
      requiredEnv(getEnv, "VISUAL_SEARCH_GLOBAL_DAILY_LIMIT"),
      "VISUAL_SEARCH_GLOBAL_DAILY_LIMIT",
    ),
  };
}

function bearerToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  const match = authorization?.match(/^Bearer ([^\s]+)$/i);
  return match?.[1] ?? null;
}

async function fetchWithTimeout<T>(
  fetcher: typeof fetch,
  request: Request,
  url: URL,
  init: RequestInit,
  timeoutMs: number,
  readResponse: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const abortOnRequest = () => controller.abort();
  if (request.signal.aborted) throw new Error("Visual search request cancelled");
  request.signal.addEventListener("abort", abortOnRequest, { once: true });
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetcher(url, { ...init, signal: controller.signal });
    return await readResponse(response);
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abortOnRequest);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function validatedUserId(
  request: Request,
  config: VisualQuotaConfig,
  fetcher: typeof fetch,
  timeoutMs: number,
): Promise<string | null> {
  const token = bearerToken(request);
  if (!token) return null;

  return await fetchWithTimeout(
    fetcher,
    request,
    new URL("/auth/v1/user", config.supabaseUrl),
    {
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${token}`,
      },
    },
    timeoutMs,
    async (response) => {
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error("Supabase session validation failed");

      let user: unknown;
      try {
        user = await response.json();
      } catch {
        throw new Error("Supabase returned an invalid session response");
      }
      const userId = isRecord(user) ? user.id : null;
      return typeof userId === "string" && USER_ID_PATTERN.test(userId)
        ? userId
        : null;
    },
  );
}

export function createVisualQuotaGuard(
  dependencies: QuotaGuardDependencies,
): (request: Request) => Promise<VisualQuotaDecision> {
  const fetcher = dependencies.fetcher ?? fetch;
  const timeoutMs = dependencies.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return async (request) => {
    const config = dependencies.getConfig();
    const userId = await validatedUserId(request, config, fetcher, timeoutMs);
    if (!userId) return { allowed: false, reason: "unauthenticated" };

    return await fetchWithTimeout(
      fetcher,
      request,
      new URL(
        "/rest/v1/rpc/mc_reservar_cuota_busqueda_visual",
        config.supabaseUrl,
      ),
      {
        method: "POST",
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_user_id: userId,
          p_user_daily_limit: config.userDailyLimit,
          p_global_daily_limit: config.globalDailyLimit,
        }),
      },
      timeoutMs,
      async (response) => {
        if (!response.ok) throw new Error("Visual search quota RPC failed");

        let result: unknown;
        try {
          result = await response.json();
        } catch {
          throw new Error("Visual search quota RPC returned invalid JSON");
        }
        if (
          !Array.isArray(result) ||
          result.length !== 1 ||
          !isRecord(result[0]) ||
          typeof result[0].allowed !== "boolean"
        ) {
          throw new Error("Visual search quota RPC returned an invalid decision");
        }

        return result[0].allowed
          ? { allowed: true }
          : { allowed: false, reason: "limit" };
      },
    );
  };
}
