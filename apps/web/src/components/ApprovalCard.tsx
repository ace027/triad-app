import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Approval } from "@agenthub/shared";
import { api, errorDetail } from "../api.ts";

type P = Record<string, unknown>;
const obj = (v: unknown): P => (v && typeof v === "object" ? (v as P) : {});
const s = (v: unknown) => (typeof v === "string" ? v : "");

const BADGE: Record<Approval["status"], string> = {
  pending: "bg-amber-900 text-amber-300",
  approved: "bg-sky-900 text-sky-300",
  rejected: "bg-slate-700 text-slate-300",
  expired: "bg-slate-700 text-slate-400",
  executed: "bg-emerald-900 text-emerald-300",
  failed: "bg-red-900 text-red-300",
};

function Result({ a }: { a: Approval }) {
  const r = obj(a.result);
  if (a.status === "executed") {
    if (a.kind === "merge_result") {
      return (
        <p className="text-sm text-emerald-300">
          Merged {s(r.mergeSha).slice(0, 8)}
          {s(r.pushError) && <span className="block text-amber-300">Push failed: {s(r.pushError)}</span>}
        </p>
      );
    }
    return <p className="text-sm text-emerald-300">Project created: {s(obj(r.project).name)}</p>;
  }
  if (a.status === "failed") {
    return (
      <p className="break-words text-sm text-red-300">
        {s(r.reason) === "conflict" ? `Merge conflict in: ${Array.isArray(r.files) ? r.files.join(", ") : "unknown files"}` : `Failed: ${s(r.message) || s(r.error) || s(r.reason) || "unknown error"}`}
      </p>
    );
  }
  if (a.status === "expired") return <p className="text-sm text-slate-400">Expired{s(r.reason) && `: ${s(r.reason).replace(/_/g, " ")}`}</p>;
  return null;
}

export function ApprovalCard({ approval }: { approval: Approval }) {
  const [a, setA] = useState(approval);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stat, setStat] = useState<string | null>(null);
  const [statError, setStatError] = useState(false);
  useEffect(() => setA(approval), [approval]);

  const p = obj(a.payload);
  const merge = a.kind === "merge_result";
  const runId = s(p.runId);
  useEffect(() => {
    if (!merge || !runId) return;
    let live = true;
    api<{ stat: string }>(`/api/runs/${runId}/diff`)
      .then((d) => live && setStat(d.stat))
      .catch(() => live && setStatError(true));
    return () => void (live = false);
  }, [merge, runId]);

  async function decide(action: "approve" | "reject") {
    setBusy(true);
    setError("");
    try {
      setA(await api<Approval>(`/api/approvals/${a.id}/${action}`, { method: "POST" }));
    } catch (e) {
      setError(errorDetail(e) || "Could not send decision");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={merge ? "Merge approval" : "Create project approval"} className="rounded-lg border border-slate-700 bg-slate-900 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{merge ? "Merge agent run" : "Create project"}</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs ${BADGE[a.status]}`}>{a.status}</span>
      </div>
      {merge ? (
        <div className="space-y-2 text-sm">
          <p className="break-words">
            {s(p.branch)} → {s(p.base)}{" "}
            {runId && (
              <Link to={`/runs/${runId}`} className="text-sky-400 hover:underline">
                View run
              </Link>
            )}
          </p>
          {stat?.trim() ? (
            <pre className="overflow-x-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-xs">{stat}</pre>
          ) : (
            (statError || stat !== null) && <p className="text-amber-300">{statError ? "Could not load changes" : "No changes"}</p>
          )}
        </div>
      ) : (
        <div className="space-y-1 text-sm">
          <p className="font-medium">{s(p.name)}</p>
          <p className="whitespace-pre-wrap break-words text-slate-300">{s(p.description)}</p>
        </div>
      )}
      {a.status === "pending" ? (
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => decide("approve")}
            disabled={busy}
            className="min-h-11 rounded bg-sky-600 px-4 text-sm font-medium hover:bg-sky-500 disabled:opacity-60"
          >
            Approve
          </button>
          <button
            onClick={() => decide("reject")}
            disabled={busy}
            className="min-h-11 rounded border border-slate-600 px-4 text-sm hover:bg-slate-800 disabled:opacity-60"
          >
            Reject
          </button>
        </div>
      ) : (
        <div className="mt-2" aria-live="polite">
          <Result a={a} />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
