import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { AgentRun, Persona } from "@agenthub/shared";
import { api } from "../api.ts";
import { RunStatusBadge } from "./RunStatusBadge.tsx";
import { relativeTime } from "./ProjectCard.tsx";

export function RunList({ projectId }: { projectId: string }) {
  const [runs, setRuns] = useState<AgentRun[] | null>(null);
  const [error, setError] = useState("");
  const [personas, setPersonas] = useState<Record<string, string>>({});

  useEffect(() => {
    api<Persona[]>("/api/personas")
      .then((l) => setPersonas(Object.fromEntries(l.map((p) => [p.id, p.name]))))
      .catch(() => {});
  }, []);

  const active = runs?.some((r) => r.status === "queued" || r.status === "running") ?? false;

  useEffect(() => {
    let live = true;
    const load = () =>
      api<AgentRun[]>(`/api/projects/${projectId}/runs`)
        .then((r) => live && (setRuns(r), setError("")))
        .catch(() => live && setError("Could not load runs"));
    load();
    if (!active) return () => void (live = false);
    const t = setInterval(load, 5000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [projectId, active]);

  return (
    <section className="mt-8 max-w-xl">
      <h2 className="mb-3 text-lg font-semibold">Runs</h2>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {runs && runs.length === 0 && <p className="text-sm text-slate-400">No runs yet</p>}
      <ul className="space-y-2">
        {runs?.map((r) => (
          <li key={r.id}>
            <Link to={`/runs/${r.id}`} className="block rounded border border-slate-800 bg-slate-900 p-3 hover:border-slate-600">
              <div className="flex items-center justify-between gap-2">
                <RunStatusBadge status={r.status} />
                <span className="text-xs text-slate-400">{relativeTime(r.createdAt)}</span>
              </div>
              <p className="mt-2 line-clamp-1 break-words text-sm">{r.task}</p>
              <p className="break-all text-xs text-slate-400">
                {personas[r.personaId ?? ""] ?? "No persona"} · {r.model}
                {r.branch && ` · ${r.branch}`}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
