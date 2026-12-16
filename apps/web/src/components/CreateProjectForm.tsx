import { useState, type FormEvent } from "react";
import type { Project } from "@agenthub/shared";
import { api, ApiError, errorDetail } from "../api.ts";

export function CreateProjectForm({ onCreated, onCancel }: { onCreated: (p: Project) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const p = await api<Project>("/api/projects", {
        method: "POST",
        body: JSON.stringify({ name, ...(description ? { description } : {}) }),
      });
      onCreated(p);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(
        status === 409
          ? "A project with that name already exists"
          : status === 502
            ? `GitHub repo creation failed: ${errorDetail(err)}`
            : "Could not create project",
      );
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mb-6 space-y-4 rounded-lg border border-slate-800 bg-slate-900 p-4">
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">Name</span>
        <input
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-h-11 w-full rounded border border-slate-700 bg-slate-950 px-3"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">Description (optional)</span>
        <textarea
          maxLength={2000}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <button disabled={busy} className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60">
          {busy ? "Creating…" : "Create"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded border border-slate-700 px-4 text-slate-300 hover:bg-slate-800">
          Cancel
        </button>
      </div>
    </form>
  );
}
