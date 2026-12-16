import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { AgentRun } from "@agenthub/shared";
import { api, ApiError } from "../api.ts";

const MODEL_KEY = "ah.lastModel";

export function StartRunForm({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [task, setTask] = useState("");
  const [model, setModel] = useState(() => localStorage.getItem(MODEL_KEY) ?? "sonnet");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const run = await api<AgentRun>(`/api/projects/${projectId}/runs`, {
        method: "POST",
        body: JSON.stringify({ task, model }),
      });
      localStorage.setItem(MODEL_KEY, model);
      navigate(`/runs/${run.id}`);
    } catch (err) {
      const s = err instanceof ApiError ? err.status : 0;
      setError(s === 409 ? "A run is already active on this project" : s === 400 ? "Check the task and model" : "Could not start run");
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
        <span className="mb-1 block text-sm text-slate-300">Model</span>
        <input
          required
          maxLength={200}
          value={model}
          list="model-options"
          placeholder="e.g. sonnet, opus, claude-sonnet-4-5"
          aria-describedby={error ? "start-error" : undefined}
          onChange={(e) => setModel(e.target.value)}
          className="min-h-11 w-full rounded border border-slate-700 bg-slate-900 px-3"
        />
        <datalist id="model-options">
          <option value="sonnet" />
          <option value="opus" />
          <option value="haiku" />
        </datalist>
      </label>
      {error && (
        <p id="start-error" role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <button disabled={busy} className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60">
        {busy ? "Starting…" : "Start"}
      </button>
    </form>
  );
}
