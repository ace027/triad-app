import { useEffect, useState, type FormEvent } from "react";
import type { Persona } from "@agenthub/shared";
import { api, ApiError } from "../api.ts";

const field =
  "min-h-11 w-full rounded border border-slate-700 bg-slate-900 px-3";
const fieldArea =
  "w-full rounded border border-slate-700 bg-slate-900 px-3 py-2";

type Issue = { path: (string | number)[]; message: string };

export function PersonaForm({
  persona,
  onSaved,
  onCancel,
}: {
  persona?: Persona;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(persona?.name ?? "");
  const [backend, setBackend] = useState<Persona["backend"]>(
    persona?.backend ?? "claude",
  );
  const [model, setModel] = useState(persona?.model ?? "");
  const [rolePrompt, setRolePrompt] = useState(persona?.rolePrompt ?? "");
  const [tools, setTools] = useState(persona?.allowedTools.join(", ") ?? "");
  const [maxParallel, setMaxParallel] = useState(
    String(persona?.maxParallel ?? 1),
  );
  const [isOrchestrator, setIsOrchestrator] = useState(
    persona?.isOrchestrator ?? false,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setError("");
    const body = {
      name,
      backend,
      model,
      rolePrompt,
      allowedTools: tools
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      maxParallel: Number(maxParallel),
      isOrchestrator,
    };
    try {
      await api(persona ? `/api/personas/${persona.id}` : "/api/personas", {
        method: persona ? "PATCH" : "POST",
        body: JSON.stringify(body),
      });
      onSaved();
    } catch (err) {
      handle(err);
      setBusy(false);
    }
  }

  async function remove() {
    if (!persona || !window.confirm(`Delete persona "${persona.name}"?`))
      return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/personas/${persona.id}`, { method: "DELETE" });
      onSaved();
    } catch (err) {
      handle(err);
      setBusy(false);
    }
  }

  function handle(err: unknown) {
    if (!(err instanceof ApiError)) return setError("Could not save persona");
    const b = err.body as { error?: string; issues?: Issue[] } | null;
    if (err.status === 400 && Array.isArray(b?.issues)) {
      const m: Record<string, string> = {};
      for (const i of b.issues) m[String(i.path[0] ?? "form")] ??= i.message;
      setErrors(m);
    } else if (err.status === 409) {
      if (b?.error === "persona_in_use") setError("Persona has active runs");
      else setErrors({ name: "Name already used" });
    } else setError("Could not save persona");
  }

  useEffect(() => {
    const k = Object.keys(errors)[0];
    if (k) document.getElementById(`f-${k}`)?.focus();
  }, [errors]);

  const a = (k: string, extra?: string) => ({
    id: `f-${k}`,
    "aria-invalid": !!errors[k],
    "aria-describedby":
      [extra, errors[k] && `${k}-error`].filter(Boolean).join(" ") || undefined,
  });

  const err = (k: string) =>
    errors[k] && (
      <span
        id={`${k}-error`}
        role="alert"
        className="mt-1 block text-sm text-red-400"
      >
        {errors[k]}
      </span>
    );

  return (
    <form
      onSubmit={save}
      className="max-w-xl space-y-4 rounded border border-slate-800 bg-slate-900 p-4"
    >
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Name</span>
          <input
            required
            autoFocus
            maxLength={60}
            {...a("name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={field}
          />
        </label>
        {err("name")}
      </div>
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Backend</span>
          <select
            value={backend}
            onChange={(e) => setBackend(e.target.value as Persona["backend"])}
            className={field}
          >
            <option value="claude">claude</option>
            <option value="codex">codex</option>
          </select>
        </label>
      </div>
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Model</span>
          <input
            required
            maxLength={100}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            {...a("model", "model-hint")}
            className={field}
          />
          <span id="model-hint" className="mt-1 block text-xs text-slate-400">
            Any model name the CLI accepts
          </span>
        </label>
        {err("model")}
      </div>
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Role prompt</span>
          <textarea
            rows={6}
            {...a("rolePrompt")}
            maxLength={20000}
            value={rolePrompt}
            onChange={(e) => setRolePrompt(e.target.value)}
            className={fieldArea}
          />
        </label>
        {err("rolePrompt")}
      </div>
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">
            Allowed tools (comma-separated)
          </span>
          <input
            value={tools}
            onChange={(e) => setTools(e.target.value)}
            {...a(
              "allowedTools",
              backend === "codex" ? "tools-note" : undefined,
            )}
            className={field}
          />
          {backend === "codex" && (
            <span id="tools-note" className="mt-1 block text-xs text-slate-400">
              Ignored by Codex
            </span>
          )}
        </label>
        {err("allowedTools")}
      </div>
      <div>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">
            Max parallel runs (1-16)
          </span>
          <input
            type="number"
            {...a("maxParallel")}
            min={1}
            max={16}
            required
            value={maxParallel}
            onChange={(e) => setMaxParallel(e.target.value)}
            className={field}
          />
        </label>
        {err("maxParallel")}
      </div>
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          checked={isOrchestrator}
          onChange={(e) => setIsOrchestrator(e.target.checked)}
          className="h-5 w-5"
        />
        <span className="text-sm">Orchestrator</span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          disabled={busy}
          className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded px-4 text-slate-300 hover:bg-slate-800"
        >
          Cancel
        </button>
        {persona && (
          <button
            type="button"
            disabled={busy}
            onClick={remove}
            className="min-h-11 rounded border border-red-800 px-4 text-red-400 hover:bg-red-950 disabled:opacity-60"
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
