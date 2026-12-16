import { useCallback, useEffect, useState } from "react";
import type { Persona } from "@agenthub/shared";
import { api } from "../api.ts";
import { PersonaForm } from "../components/PersonaForm.tsx";

export function Personas() {
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<Persona[]>("/api/personas")
      .then((p) => (setPersonas(p), setError("")))
      .catch(() => setError("Could not load personas"));
  }, []);
  useEffect(load, [load]);

  const done = () => (setEditing(null), load());

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Personas</h1>
        <button disabled={editing !== null} onClick={() => setEditing("new")} className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60">
          New persona
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      {editing === "new" && <PersonaForm onSaved={done} onCancel={() => setEditing(null)} />}
      {personas && personas.length === 0 && editing !== "new" && <p className="text-slate-400">No personas yet. Create one to start runs.</p>}
      <ul className="mt-4 space-y-3">
        {personas?.map((p) => (
          <li key={p.id}>
            {editing === p.id ? (
              <PersonaForm persona={p} onSaved={done} onCancel={() => setEditing(null)} />
            ) : (
              <div className="flex items-start justify-between gap-3 rounded border border-slate-800 bg-slate-900 p-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {p.name}
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{p.backend}</span>
                    {p.isOrchestrator && <span className="rounded bg-violet-900 px-2 py-0.5 text-xs text-violet-200">Orchestrator</span>}
                  </p>
                  <p className="break-all text-sm text-slate-400">
                    {p.model} · max parallel {p.maxParallel}
                  </p>
                </div>
                <button onClick={() => setEditing(p.id)} aria-label={`Edit ${p.name}`} className="min-h-11 rounded px-3 text-sm text-sky-400 hover:bg-slate-800">
                  Edit
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
