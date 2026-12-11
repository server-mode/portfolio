/**
 * Upstash Redis REST client (also compatible with Vercel KV, which is Upstash
 * under the hood). Pure fetch — no SDK, works on Vercel serverless.
 *
 * Env (either pair works):
 *   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
 *   KV_REST_API_URL        / KV_REST_API_TOKEN
 */
const URL = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL ?? "";
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN ?? "";

export function remoteConfigured(): boolean {
  return Boolean(URL && TOKEN);
}

async function command<T>(body: unknown[]): Promise<T> {
  const response = await fetch(URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`kv-http-${response.status}`);
  }

  const payload = (await response.json()) as { result?: T; error?: string };
  if (payload.error) throw new Error(payload.error);
  return payload.result as T;
}

export function kvMget(keys: string[]): Promise<Array<string | null>> {
  return command<Array<string | null>>(["MGET", ...keys]);
}

export function kvSet(key: string, value: string): Promise<string> {
  return command<string>(["SET", key, value]);
}

export function kvDel(key: string): Promise<number> {
  return command<number>(["DEL", key]);
}
