import { useEffect, useState } from "react";
import type { AgentRun, Project } from "@agenthub/shared";
import { api } from "../api.ts";
import { ProjectCard } from "../components/ProjectCard.tsx";
import { CreateProjectForm } from "../components/CreateProjectForm.tsx";

export function Dashboard() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [activeByProject, setActiveByProject] = useState<Record<string, number>>({});

  useEffect(() => {
    const loadActive = () =>
      Promise.all([api<AgentRun[]>("/api/runs?status=running"), api<AgentRun[]>("/api/runs?status=queued")])
        .then(([a, b]) => {
          const counts: Record<string, number> = {};
          for (const r of [...a, ...b]) counts[r.projectId] = (counts[r.projectId] ?? 0) + 1;
          setActiveByProject(counts);
        })
        .catch(() => {});
    loadActive();
    const t = setInterval(loadActive, 10000);
    return () => clearInterval(t);
  }, []);

  const load = () => {
    setError("");
    api<Project[]>("/api/projects")
      .then(setProjects)
      .catch(() => setError("Could not load projects"));
  };

  useEffect(load, []);

  const newButton = (
    <button onClick={() => setCreating(true)} className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500">
      New project
    </button>
  );

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Projects</h1>
        {!creating && !(projects && projects.length === 0) && newButton}
      </div>
      {creating && (
        <CreateProjectForm
          onCancel={() => setCreating(false)}
          onCreated={(p) => {
            setProjects((prev) => [p, ...(prev ?? [])]);
            setCreating(false);
          }}
        />
      )}
      {projects === null && !error && (
        <p role="status" className="text-slate-400">
          Loading projects…
        </p>
      )}
      {error && (
        <div role="alert" className="flex items-center gap-4 text-red-400">
          <p>{error}</p>
          <button onClick={load} className="min-h-11 rounded border border-slate-600 px-4 text-slate-200 hover:bg-slate-800">
            Retry
          </button>
        </div>
      )}
      {projects && projects.length === 0 && !creating && (
        <div className="rounded-lg border border-dashed border-slate-700 p-8 text-center">
          <p className="mb-4 text-slate-400">No projects yet</p>
          {newButton}
        </div>
      )}
      {projects && projects.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} activeRuns={activeByProject[p.id] ?? 0} />
          ))}
        </div>
      )}
    </>
  );
}
