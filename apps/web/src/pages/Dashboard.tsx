import { useEffect, useState } from "react";
import type { Project } from "@agenthub/shared";
import { api } from "../api.ts";
import { ProjectCard } from "../components/ProjectCard.tsx";
import { CreateProjectForm } from "../components/CreateProjectForm.tsx";

export function Dashboard() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api<Project[]>("/api/projects")
      .then(setProjects)
      .catch(() => setError("Could not load projects"));
  }, []);

  const newButton = (
    <button onClick={() => setCreating(true)} className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500">
      New project
    </button>
  );

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Projects</h1>
        {!creating && projects && projects.length > 0 && newButton}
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
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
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
            <ProjectCard key={p.id} project={p} />
          ))}
        </div>
      )}
    </>
  );
}
