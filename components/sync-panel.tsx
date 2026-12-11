"use client";

import { useEffect, useMemo, useState } from "react";
import { useLang } from "./lang-context";
import { fetchServerState, pushCollections, type CollectionKey, type ServerSnapshot } from "@/lib/sync-client";
import { loadWatchStore, saveWatchStore } from "@/lib/watchlist";
import { loadResourceStore, saveResourceStore } from "@/lib/resources";
import { loadDreamStore, saveDreamStore } from "@/lib/dream";

const PIN_KEY = "hh-sync-pin";

type Summary = { added: number; removed: number; edited: number };

function summarize(collection: CollectionKey, data: unknown): Summary {
  const value = (data ?? {}) as {
    added?: unknown[];
    removed?: unknown[];
    edits?: Record<string, unknown>;
  };
  return {
    added: Array.isArray(value.added) ? value.added.length : 0,
    removed: Array.isArray(value.removed) ? value.removed.length : 0,
    edited: value.edits ? Object.keys(value.edits).length : 0,
  };
}

export default function SyncPanel() {
  const { t } = useLang();
  const copy = t.sync;

  const [pin, setPin] = useState("");
  const [snapshot, setSnapshot] = useState<ServerSnapshot | null>(null);
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState<"push" | "pull" | null>(null);
  const [local, setLocal] = useState<Record<CollectionKey, Summary>>({
    videos: { added: 0, removed: 0, edited: 0 },
    resources: { added: 0, removed: 0, edited: 0 },
    dream: { added: 0, removed: 0, edited: 0 },
  });

  useEffect(() => {
    const videos = loadWatchStore();
    const resources = loadResourceStore();
    const dream = loadDreamStore();
    setLocal({
      videos: {
        added: videos.added.length,
        removed: videos.removed.length,
        edited: Object.keys(videos.moved).length + videos.groups.length + videos.removedGroups.length,
      },
      resources: summarize("resources", resources),
      dream: summarize("dream", dream),
    });
    setPin(window.sessionStorage.getItem(PIN_KEY) ?? "");
  }, []);

  useEffect(() => {
    let alive = true;
    fetchServerState(true).then((value) => {
      if (alive) setSnapshot(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  const noDb = snapshot?.error === "no-db";
  const backendLabel =
    snapshot?.backend === "upstash"
      ? copy.backendUpstash
      : snapshot?.backend === "sqlite"
        ? copy.backendSqlite
        : "—";

  const rows = useMemo(
    () =>
      (["videos", "resources", "dream"] as CollectionKey[]).map((key) => ({
        key,
        label: key === "videos" ? copy.colVideo : key === "resources" ? copy.colResource : copy.colDream,
        local: local[key],
        server: summarize(key, snapshot?.collections?.[key]),
        updatedAt: snapshot?.updatedAt?.[key] ?? 0,
      })),
    [copy.colVideo, copy.colResource, copy.colDream, local, snapshot],
  );

  function rememberPin(value: string) {
    setPin(value);
    window.sessionStorage.setItem(PIN_KEY, value);
  }

  async function push() {
    if (pin.length !== 6) {
      setStatus(copy.pinNeeded);
      return;
    }
    setBusy("push");
    setStatus(copy.busy);

    const stores: Record<CollectionKey, unknown> = {
      videos: loadWatchStore(),
      resources: loadResourceStore(),
      dream: loadDreamStore(),
    };

    // Never overwrite the server with an empty copy from a fresh device.
    const payload: Partial<Record<CollectionKey, unknown>> = {};
    for (const key of ["videos", "resources", "dream"] as CollectionKey[]) {
      const summary = summarize(key, stores[key]);
      if (summary.added + summary.removed + summary.edited > 0) payload[key] = stores[key];
    }

    if (Object.keys(payload).length === 0) {
      setBusy(null);
      setStatus(copy.pushEmpty);
      return;
    }

    const result = await pushCollections(pin, payload);
    setBusy(null);

    if (result.ok) {
      setStatus(copy.pushOk);
      const fresh = await fetchServerState(true);
      setSnapshot(fresh);
    } else if (result.error === "bad-pin") {
      setStatus(copy.badPin);
    } else if (result.error === "locked") {
      setStatus(copy.locked.replace("{s}", String(result.retryIn ?? 600)));
    } else if (result.error === "no-db") {
      setStatus(copy.noDbPush);
    } else {
      setStatus(copy.error);
    }
  }

  async function pull() {
    if (!window.confirm(copy.pullConfirm)) return;
    setBusy("pull");
    setStatus(copy.busy);
    const fresh = await fetchServerState(true);
    if (!fresh) {
      setBusy(null);
      setStatus(copy.error);
      return;
    }

    const videos = fresh.collections.videos;
    const resources = fresh.collections.resources;
    const dream = fresh.collections.dream;

    if (!videos && !resources && !dream) {
      setBusy(null);
      setStatus(copy.pullEmpty);
      return;
    }

    if (videos) saveWatchStore(videos as never);
    if (resources) saveResourceStore(resources as never);
    if (dream) saveDreamStore(dream as never);

    setSnapshot(fresh);
    setStatus(copy.pullOk + " " + copy.reloadHint);
    setBusy(null);
    window.setTimeout(() => window.location.reload(), 1200);
  }

  return (
    <div className="page-workspace page-sync">
      <header className="page-hero">
        <div className="container page-hero__inner">
          <div className="page-hero__copy">
            <p className="eyebrow">
              <span className="eyebrow__num">S1</span>
              {copy.label}
            </p>
            <h1 className="page-hero__title">{copy.title}</h1>
            <p className="lede page-hero__lede">{copy.lede}</p>
          </div>
        </div>
      </header>

      <section className="section">
        <div className="container">
          {noDb ? (
            <div className="sync-alert" role="alert">
              <h2 className="sync-alert__title">{copy.noDbTitle}</h2>
              <p className="sync-alert__text">{copy.noDbBody}</p>
              <pre className="sync-alert__code">{copy.noDbVars}</pre>
              <p className="sync-alert__text">{copy.noDbAfter}</p>
            </div>
          ) : null}

          <div className="sync-grid">
            <div className="sync-card">
              <div className="sync-card__head">
                <h2 className="sync-card__title">{copy.localTitle}</h2>
              </div>
              <ul className="sync-list">
                {rows.map((row) => (
                  <li key={`local-${row.key}`}>
                    <span className="sync-list__name">{row.label}</span>
                    <span className="sync-list__val">
                      {row.local.added + row.local.removed + row.local.edited === 0
                        ? copy.empty
                        : `+${row.local.added} · −${row.local.removed}${
                            row.local.edited ? ` · ${copy.edited} ${row.local.edited}` : ""
                          }`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="sync-card">
              <div className="sync-card__head">
                <h2 className="sync-card__title">{copy.serverTitle}</h2>
                {snapshot?.stats ? (
                  <span className="sync-card__meta">
                    {backendLabel} · {snapshot.stats.rows} · {(snapshot.stats.bytes / 1024).toFixed(0)} KB
                  </span>
                ) : null}
              </div>
              <ul className="sync-list">
                {rows.map((row) => (
                  <li key={`server-${row.key}`}>
                    <span className="sync-list__name">{row.label}</span>
                    <span className="sync-list__val">
                      {row.updatedAt
                        ? `+${row.server.added} · −${row.server.removed}${
                            row.server.edited ? ` · ${copy.edited} ${row.server.edited}` : ""
                          }`
                        : copy.empty}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="sync-actions">
            <div className="field sync-field">
              <label htmlFor="sync-pin">{copy.pinLabel}</label>
              <input
                id="sync-pin"
                className="pin-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={pin}
                onChange={(event) => rememberPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="••••••"
              />
            </div>

            <div className="sync-buttons">
              <button
                type="button"
                className="btn-n btn-n--primary"
                onClick={push}
                disabled={busy !== null}
              >
                {busy === "push" ? copy.busy : copy.push}
              </button>
              <button type="button" className="btn-n" onClick={pull} disabled={busy !== null}>
                {busy === "pull" ? copy.busy : copy.pull}
              </button>
            </div>
          </div>

          {status ? (
            <p className="sync-status" role="status">
              {status}
            </p>
          ) : null}

          <p className="sync-note">{copy.note}</p>
        </div>
      </section>
    </div>
  );
}
