import { NextResponse } from "next/server";
import { COLLECTIONS, backendName, readState, writeState, type CollectionName } from "@/lib/server/store";
import { verifyPin } from "@/lib/pin";
import { remoteConfigured } from "@/lib/server/kv";

export const dynamic = "force-dynamic";

/** Simple in-memory throttle: 8 wrong PINs per IP locks writes for 10 minutes. */
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILURES = 8;
const LOCK_MS = 10 * 60_000;
// Upstash free tier caps one REST request at ~1MB.
const MAX_BYTES = remoteConfigured() ? 900_000 : 6_000_000;

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "local";
}

export async function GET() {
  try {
    const state = await readState();
    return NextResponse.json({ ok: true, ...state });
  } catch {
    // No database configured (or unreachable): the UI shows setup instructions.
    return NextResponse.json({
      ok: true,
      backend: backendName(),
      error: "no-db",
      collections: { videos: null, resources: null, dream: null },
      updatedAt: { videos: 0, resources: 0, dream: 0 },
      stats: { rows: 0, bytes: 0 },
    });
  }
}

export async function POST(request: Request) {
  const key = clientKey(request);
  const now = Date.now();
  const previous = failures.get(key);
  if (previous && previous.count >= MAX_FAILURES && previous.until > now) {
    return NextResponse.json(
      { ok: false, error: "locked", retryIn: Math.ceil((previous.until - now) / 1000) },
      { status: 429 },
    );
  }

  let body: {
    pin?: unknown;
    collection?: unknown;
    data?: unknown;
    collections?: Record<string, unknown>;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad-json" }, { status: 400 });
  }

  const pin = typeof body.pin === "string" ? body.pin : "";
  if (!(await verifyPin(pin))) {
    failures.set(key, { count: (previous?.count ?? 0) + 1, until: now + LOCK_MS });
    return NextResponse.json({ ok: false, error: "bad-pin" }, { status: 401 });
  }
  failures.delete(key);

  const payloads: Array<[CollectionName, unknown]> = [];

  if (body.collections && typeof body.collections === "object") {
    for (const name of COLLECTIONS) {
      const value = (body.collections as Record<string, unknown>)[name];
      if (value && typeof value === "object") payloads.push([name, value]);
    }
  } else if (
    typeof body.collection === "string" &&
    COLLECTIONS.includes(body.collection as CollectionName) &&
    body.data &&
    typeof body.data === "object"
  ) {
    payloads.push([body.collection as CollectionName, body.data]);
  }

  if (payloads.length === 0) {
    return NextResponse.json({ ok: false, error: "no-data" }, { status: 400 });
  }

  const updatedAt: Record<string, number> = {};
  try {
    for (const [name, data] of payloads) {
      if (JSON.stringify(data).length > MAX_BYTES) {
        return NextResponse.json({ ok: false, error: "too-large" }, { status: 413 });
      }
      updatedAt[name] = await writeState(name, data);
    }
  } catch {
    return NextResponse.json({ ok: false, error: "no-db" }, { status: 503 });
  }

  return NextResponse.json({ ok: true, backend: backendName(), updatedAt });
}
