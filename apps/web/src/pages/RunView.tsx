import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { AgentRun, RunEvent } from "@agenthub/shared";
import { api, ApiError } from "../api.ts";
import { openRunStream } from "../ws.ts";
import { LogStream } from "../components/LogStream.tsx";
import { RunStatusBadge } from "../components/RunStatusBadge.tsx";

export function RunView() {
  const { id } = useParams();
  const [run, setRun] = useState<AgentRun | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [streamEnded, setStreamEnded] = useState(false);

  useEffect(() => {
    if (!id) return;
    let stream: { close(): void } | undefined;
    let live = true;
    setRun(null);
    setEvents([]);
    setStreamEnded(false);
    api<AgentRun>(`/api/runs/${id}`)
      .then((r) => {
        if (!live) return;
        setRun(r);
        stream = openRunStream(
          id,
          (m) => {
            if (m.kind === "status") return setRun(m.run);
            // dedupe by seq; replays after a reconnect may overlap
            setEvents((prev) => {
              const last = prev[prev.length - 1];
              if (!last || m.event.seq > last.seq) return [...prev, m.event];
              return prev.some((e) => e.seq === m.event.seq) ? prev : [...prev, m.event].sort((a, b) => a.seq - b.seq);
            });
          },
          () => live && setStreamEnded(true),
        );
      })
      .catch((e) => live && setError(e instanceof ApiError && e.status === 404 ? "Run not found" : "Could not load run"));
    return () => {
      live = false;
      stream?.close();
    };
  }, [id]);

  async function cancel() {
    setCancelling(true);
    try {
      setRun(await api<AgentRun>(`/api/runs/${id}/cancel`, { method: "POST" }));
    } catch {
      setError("Could not cancel");
    } finally {
      setCancelling(false);
    }
  }

  if (!run) {
    return error ? (
      <p role="alert" className="text-red-400">
        {error}
      </p>
    ) : (
      <p className="text-slate-400">Loading…</p>
    );
  }

  const active = run.status === "queued" || run.status === "running";
  return (
    <>
      <Link to={`/projects/${run.projectId}`} className="mb-4 inline-flex min-h-11 items-center text-sm text-sky-400 hover:underline">
        ← Project
      </Link>
      <header className="mb-4 space-y-2 border-b border-slate-800 pb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span role="status">
              <RunStatusBadge status={run.status} />
            </span>
            <span className="truncate text-sm text-slate-400">{run.model}</span>
          </div>
          {active && (
            <button
              onClick={cancel}
              disabled={cancelling}
              className="min-h-11 rounded border border-red-800 px-4 text-red-400 hover:bg-red-950 disabled:opacity-60"
            >
              Cancel
            </button>
          )}
        </div>
        <p className="whitespace-pre-wrap break-words text-sm">{run.task}</p>
        <p className="text-xs text-slate-400">
          {run.startedAt && `Started ${new Date(run.startedAt).toLocaleString()}`}
          {run.endedAt && ` · Ended ${new Date(run.endedAt).toLocaleString()}`}
        </p>
        {run.sessionId && <p className="break-all text-xs text-slate-400">session {run.sessionId}</p>}
        <div aria-live="polite">
          {streamEnded && active && <p className="text-sm text-amber-300">Live updates stopped. Reload the page to retry.</p>}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
      </header>
      <LogStream events={events} />
    </>
  );
}
