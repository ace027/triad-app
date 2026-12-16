import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { AgentRun, Persona } from "@agenthub/shared";
import { api, ApiError } from "../api.ts";

const PERSONA_KEY = "ah.lastPersona";

type Issue = { path: (string | number)[]; message: string };

export function StartRunForm({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [task, setTask] = useState("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [personaId, setPersonaId] = useState(() => localStorage.getItem(PERSONA_KEY) ?? "");
  const [model, setModel] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Persona[]>("/api/personas")
      .then((l) => {
        const ok = l.filter((p) => !p.isOrchestrator);
        setPersonas(ok);
        setPersonaId((cur) => (ok.some((p) => p.id === cur) ? cur : (ok[0]?.id ?? "")));
      })
      .catch(() => setError("Could not load personas"));
  }, []);

  const persona = personas.find((p) => p.id === personaId);

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const run = await api<AgentRun>(`/api/projects/${projectId}/runs`, {
        method: "POST",
        body: JSON.stringify({ task, personaId, ...(model.trim() ? { model: model.trim() } : {}) }),
      });
      localStorage.setItem(PERSONA_KEY, personaId);
      navigate(`/runs/${run.id}`);
    } catch (err) {
      const b = err instanceof ApiError ? (err.body as { issues?: Issue[] } | null) : null;
      setError(
        err instanceof ApiError && err.status === 400
          ? Array.isArray(b?.issues) && b.issues.length
            ? b.issues.map((i) => `${i.path.join(".") || "form"}: ${i.message}`).join("; ")
            : "Check the task, persona and model"
          : "Could not start run",
      );
      setBusy(false);
    }
  }

  return (
    <form onSubmit={start} className="max-w-xl space-y-4">
      <h2 className="text-lg font-semibold">Start a run</h2>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">Task</span>
        <textarea
          required
          maxLength={20000}
          rows={4}
          value={task}
          aria-describedby={error ? "start-error" : undefined}
          onChange={(e) => setTask(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">Persona</span>
        <select
          required
          value={personaId}
          onChange={(e) => setPersonaId(e.target.value)}
          className="min-h-11 w-full rounded border border-slate-700 bg-slate-900 px-3"
        >
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.backend}, {p.model})
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">Model override (optional)</span>
        <input
          maxLength={200}
          value={model}
          placeholder={persona?.model ?? ""}
          onChange={(e) => setModel(e.target.value)}
          className="min-h-11 w-full rounded border border-slate-700 bg-slate-900 px-3"
        />
      </label>
      {error && (
        <p id="start-error" role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <button disabled={busy || !personaId} className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60">
        {busy ? "Starting…" : "Start"}
      </button>
    </form>
  );
}
