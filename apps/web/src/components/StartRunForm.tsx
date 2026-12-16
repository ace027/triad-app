import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { AgentRun, Persona } from "@agenthub/shared";
import { api, ApiError } from "../api.ts";

const PERSONA_KEY = "ah.lastPersona";

const FIELDS = ["task", "personaId", "model"];

type Issue = { path: (string | number)[]; message: string };

export function StartRunForm({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [task, setTask] = useState("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [personaId, setPersonaId] = useState(
    () => localStorage.getItem(PERSONA_KEY) ?? "",
  );
  const [model, setModel] = useState("");
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  function load() {
    setLoadFailed(false);
    api<Persona[]>("/api/personas")
      .then((l) => {
        const ok = l.filter((p) => !p.isOrchestrator);
        setPersonas(ok);
        setPersonaId((cur) =>
          ok.some((p) => p.id === cur) ? cur : (ok[0]?.id ?? ""),
        );
        setLoaded(true);
      })
      .catch(() => setLoadFailed(true));
  }
  useEffect(load, []);

  const persona = personas.find((p) => p.id === personaId);

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setErrors({});
    try {
      const run = await api<AgentRun>(`/api/projects/${projectId}/runs`, {
        method: "POST",
        body: JSON.stringify({
          task,
          personaId,
          ...(model.trim() ? { model: model.trim() } : {}),
        }),
      });
      localStorage.setItem(PERSONA_KEY, personaId);
      navigate(`/runs/${run.id}`);
    } catch (err) {
      const b =
        err instanceof ApiError
          ? (err.body as { issues?: Issue[] } | null)
          : null;
      if (
        err instanceof ApiError &&
        err.status === 400 &&
        Array.isArray(b?.issues) &&
        b.issues.length
      ) {
        const m: Record<string, string> = {};
        for (const i of b.issues) m[String(i.path[0] ?? "form")] ??= i.message;
        if (Object.keys(m).some((k) => FIELDS.includes(k))) setErrors(m);
        else setError("Check the task, persona and model");
      } else
        setError(
          err instanceof ApiError && err.status === 400
            ? "Check the task, persona and model"
            : "Could not start run",
        );
      setBusy(false);
    }
  }

  useEffect(() => {
    const k = FIELDS.find((f) => errors[f]);
    if (k) document.getElementById(`run-${k}`)?.focus();
  }, [errors]);

  const a = (k: string) => ({
    id: `run-${k}`,
    "aria-invalid": !!errors[k],
    "aria-describedby": errors[k] ? `run-${k}-error` : undefined,
  });
  const fe = (k: string) =>
    errors[k] && (
      <p
        id={`run-${k}-error`}
        role="alert"
        className="mt-1 text-sm text-red-400"
      >
        {errors[k]}
      </p>
    );

  return (
    <form onSubmit={start} className="max-w-xl space-y-4">
      <h2 className="text-lg font-semibold">Start a run</h2>
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Task</span>
          <textarea
            required
            maxLength={20000}
            rows={4}
            value={task}
            {...a("task")}
            onChange={(e) => setTask(e.target.value)}
            className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2"
          />
        </label>
        {fe("task")}
      </div>
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Persona</span>
          <select
            required
            {...a("personaId")}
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
        {fe("personaId")}
        {loadFailed ? (
          <p role="alert" className="mt-1 text-sm text-red-400">
            Could not load personas.{" "}
            <button type="button" onClick={load} className="min-h-11 underline">
              Retry
            </button>
          </p>
        ) : (
          loaded &&
          personas.length === 0 && (
            <p role="status" className="mt-1 text-sm text-slate-300">
              No runnable personas. Create one in{" "}
              <Link to="/personas" className="underline">
                Personas
              </Link>
              .
            </p>
          )
        )}
      </div>
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">
            Model override (optional)
          </span>
          <input
            maxLength={100}
            {...a("model")}
            value={model}
            placeholder={persona?.model ?? ""}
            onChange={(e) => setModel(e.target.value)}
            className="min-h-11 w-full rounded border border-slate-700 bg-slate-900 px-3"
          />
        </label>
        {fe("model")}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <button
        disabled={busy || !personaId}
        className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60"
      >
        {busy ? "Starting…" : "Start"}
      </button>
    </form>
  );
}
