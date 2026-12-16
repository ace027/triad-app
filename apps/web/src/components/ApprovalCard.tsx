import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Approval } from "@agenthub/shared";
import { api, errorDetail } from "../api.ts";
import { SpecView } from "./SpecView.tsx";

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

const FAILURES: Record<string, string> = {
  github_failed: "GitHub repo creation failed; nothing was created",
  dirty_tree: "The project folder has uncommitted changes",
  base_changed: "The project is not on its main branch",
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
    if (a.kind === "write_spec") return <p className="text-sm text-emerald-300">Spec saved and committed</p>;
    const github = s(r.githubUrl);
    return (
      <p className="text-sm text-emerald-300">
        Project created: {s(obj(r.project).name) || s(obj(a.payload).name)}
        {s(r.projectId) && (
          <Link to={`/projects/${s(r.projectId)}`} className="ml-2 text-sky-400 hover:underline">
            Open project
          </Link>
        )}
        {github.startsWith("https://github.com/") && (
          <a href={github} target="_blank" rel="noreferrer" className="ml-2 text-sky-400 hover:underline">
            GitHub
          </a>
        )}
      </p>
    );
  }
  if (a.status === "failed") {
    const reason = s(r.reason) || s(r.error);
    const known = FAILURES[reason];
    if (known) return <p className="break-words text-sm text-red-300">{known}</p>;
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
  const spec = a.kind === "write_spec";
  const tasks = Array.isArray(p.firstTasks) ? p.firstTasks.map(obj) : [];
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
    <section aria-label={merge ? "Merge approval" : spec ? "Spec approval" : "Create project approval"} className="rounded-lg border border-slate-700 bg-slate-900 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{merge ? "Merge agent run" : spec ? `Update spec for ${s(p.projectName)}` : "Create project"}</h3>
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
      ) : spec ? (
        <SpecView markdown={s(p.markdown)} />
      ) : (
        <div className="space-y-2 text-sm">
          <p className="font-medium">{s(p.name)}</p>
          {s(p.slug) && (
            <p className="break-words text-slate-300">
              Repo: <span className="font-mono">{s(p.slug)}</span> · Private GitHub repository
            </p>
          )}
          <p className="whitespace-pre-wrap break-words text-slate-300">{s(p.description)}</p>
          {s(p.stack) && <p className="text-slate-300">Stack: {s(p.stack)}</p>}
          {s(p.spec) && <SpecView markdown={s(p.spec)} />}
          {tasks.length > 0 && (
            <div>
              <p className="text-slate-400">First tasks</p>
              <ul className="list-disc pl-5">
                {tasks.map((t, i) => (
                  <li key={i} className="break-words">
                    {s(t.persona)}: {s(t.task)}
                  </li>
                ))}
              </ul>
            </div>
          )}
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
