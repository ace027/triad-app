import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { Project } from "@agenthub/shared";
import { api, ApiError } from "../api.ts";
import { StartRunForm } from "../components/StartRunForm.tsx";
import { RunList } from "../components/RunList.tsx";
import { ChatView } from "../components/ChatView.tsx";
import { SpecView } from "../components/SpecView.tsx";

const field = "min-h-11 w-full rounded border border-slate-700 bg-slate-900 px-3";

export function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<Project["status"]>("active");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"overview" | "chat">("overview");

  function load(p: Project) {
    setProject(p);
    setName(p.name);
    setDescription(p.description);
    setStatus(p.status);
  }

  useEffect(() => {
    api<Project>(`/api/projects/${id}`)
      .then(load)
      .catch((e) => setError(e instanceof ApiError && e.status === 404 ? "Project not found" : "Could not load project"));
  }, [id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      load(await api<Project>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify({ name, description, status }) }));
      setMsg("Saved");
    } catch (err) {
      const httpStatus = err instanceof ApiError ? err.status : 0;
      setError(httpStatus === 400 ? "Check the name and description and try again" : httpStatus === 404 ? "Project not found" : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${project?.name}"? The local folder and GitHub repo are kept.`)) return;
    setBusy(true);
    try {
      const res = await api<{ note?: string; message?: string } | null>(`/api/projects/${id}`, { method: "DELETE" });
      const note = res?.note ?? res?.message;
      if (note) window.alert(note);
      navigate("/");
    } catch {
      setError("Could not delete");
      setBusy(false);
    }
  }

  if (!project) {
    return error ? (
      <p role="alert" className="text-red-400">
        {error}
      </p>
    ) : (
      <p className="text-slate-400">Loading…</p>
    );
  }

  return (
    <>
      <Link to="/" className="mb-4 inline-flex min-h-11 items-center text-sm text-sky-400 hover:underline">
        ← Projects
      </Link>
      <div role="tablist" aria-label="Project sections" className="mb-4 flex gap-1 border-b border-slate-800">
        {(["overview", "chat"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            id={`tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`panel-${t}`}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                const otherTab = t === "overview" ? "chat" : "overview";
                setTab(otherTab);
                document.getElementById(`tab-${otherTab}`)?.focus();
              }
            }}
            className={`min-h-11 px-4 text-sm ${tab === t ? "border-b-2 border-sky-400 text-sky-400" : "text-slate-300 hover:bg-slate-800"}`}
          >
            {t === "overview" ? "Overview" : "Chat"}
          </button>
        ))}
      </div>
      {tab === "chat" && (
        <div role="tabpanel" id="panel-chat" aria-labelledby="tab-chat">
          <ChatView chatPath={`/api/projects/${project.id}/chat`} />
        </div>
      )}
      <div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" hidden={tab !== "overview"}>
      <form onSubmit={save} className="max-w-xl space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Name</span>
          <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Description</span>
          <textarea
            maxLength={2000}
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-300">Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as Project["status"])} className={field}>
            <option value="active">active</option>
            <option value="archived">archived</option>
          </select>
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        {msg && <p role="status" className="text-sm text-emerald-400">{msg}</p>}
        <div className="flex gap-3">
          <button disabled={busy} className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60">
            Save
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={remove}
            className="min-h-11 rounded border border-red-800 px-4 text-red-400 hover:bg-red-950 disabled:opacity-60"
          >
            Delete
          </button>
        </div>
      </form>
      <div className="mt-8 border-t border-slate-800 pt-6">
        <h2 className="mb-2 text-lg font-semibold">Spec</h2>
        {project.spec ? (
          <SpecView markdown={project.spec} />
        ) : (
          <p className="text-sm text-slate-400">No spec yet. Ask the orchestrator in the Chat tab to write one.</p>
        )}
      </div>
      <div className="mt-8 border-t border-slate-800 pt-6">
        <StartRunForm projectId={project.id} />
        <RunList projectId={project.id} />
      </div>
      </div>
    </>
  );
}
