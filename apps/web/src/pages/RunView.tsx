import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { AgentRun, Persona, RunEvent } from "@agenthub/shared";
import { api, ApiError } from "../api.ts";
import { openRunStream } from "../ws.ts";
import { LogStream } from "../components/LogStream.tsx";
import { RunDiff } from "../components/RunDiff.tsx";
import { RunStatusBadge } from "../components/RunStatusBadge.tsx";

export function RunView() {
  const { id } = useParams();
  const [run, setRun] = useState<AgentRun | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [personaName, setPersonaName] = useState("");
  const [queuePosition, setQueuePosition] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    let stream: { close(): void } | undefined;
    let live = true;
    setRun(null);
    setEvents([]);
    setReconnecting(false);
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
          (connected) => live && setReconnecting(!connected),
        );
      })
      .catch((e) => live && setError(e instanceof ApiError && e.status === 404 ? "Run not found" : "Could not load run"));
    return () => {
      live = false;
      stream?.close();
    };
  }, [id]);

  const status = run?.status;
  useEffect(() => {
    if (status && status !== "queued" && status !== "running") setError("");
  }, [status]);

  const personaId = run?.personaId;
  useEffect(() => {
    if (!personaId) return setPersonaName("");
    api<Persona>(`/api/personas/${personaId}`)
      .then((p) => setPersonaName(p.name))
      .catch(() => setPersonaName(""));
  }, [personaId]);

  // Queue position is not on the status stream; poll while queued.
  useEffect(() => {
    if (!id || status !== "queued") return setQueuePosition(null);
    const load = () =>
      api<{ queuePosition?: number | null }>(`/api/runs/${id}`)
        .then((r) => setQueuePosition(r.queuePosition ?? null))
        .catch(() => {});
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [id, status]);

  async function cancel() {
    if (!window.confirm("Cancel this run? The agent process will be stopped.")) return;
    setError("");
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
            <span className="truncate text-sm text-slate-400">
              {personaName && `${personaName} · `}
              {run.model}
              {run.branch && ` · ${run.branch}`}
            </span>
          </div>
          {active && (
            <button
              onClick={cancel}
              disabled={cancelling}
              className="min-h-11 rounded border border-red-800 px-4 text-red-400 hover:bg-red-950 disabled:opacity-60"
            >
              {cancelling ? "Cancelling…" : "Cancel"}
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
          {run.status === "queued" && <p className="text-sm text-slate-300">Queued{queuePosition != null && ` (position ${queuePosition})`}</p>}
          {reconnecting && active && <p className="text-sm text-amber-300">Connection lost, retrying…</p>}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
      </header>
      <LogStream events={events} />
      {!active && run.branch && <RunDiff runId={run.id} />}
    </>
  );
}
