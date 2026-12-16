import { useEffect, useState, type FormEvent } from "react";
import type { SettingsView } from "@agenthub/shared";
import { api } from "../api.ts";

export function Settings() {
  const [s, setS] = useState<SettingsView | null>(null);
  const [cap, setCap] = useState("1");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<SettingsView>("/api/settings")
      .then((v) => (setS(v), setCap(String(v.globalMaxParallel))))
      .catch(() => setError("Could not load settings"));
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    setError("");
    try {
      const v = await api<SettingsView>("/api/settings", { method: "PATCH", body: JSON.stringify({ globalMaxParallel: Number(cap) }) });
      setS(v);
      setCap(String(v.globalMaxParallel));
      setMsg("Saved");
    } catch {
      setError("Could not save settings (1-32)");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Settings</h1>
      {error && (
        <p role="alert" className="mb-3 text-red-400">
          {error}
        </p>
      )}
      {s && (
        <>
          <form onSubmit={save} className="max-w-xl space-y-3">
            <label className="block">
              <span className="mb-1 block text-sm text-slate-300">Global max parallel runs (1-32)</span>
              <input type="number" min={1} max={32} required value={cap} onChange={(e) => setCap(e.target.value)} className="min-h-11 w-full rounded border border-slate-700 bg-slate-900 px-3" />
            </label>
            <button disabled={busy} className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60">
              Save
            </button>
            <p aria-live="polite" className="text-sm text-emerald-400">
              {msg}
            </p>
          </form>
          <h2 className="mb-2 mt-6 text-lg font-semibold">Environment</h2>
          <p className="mb-2 text-sm text-slate-400">These values are set in .env.</p>
          <dl className="max-w-xl space-y-2 text-sm">
            {Object.entries(s.readOnly).map(([k, v]) => (
              <div key={k}>
                <dt className="text-slate-400">{k}</dt>
                <dd className="break-all font-mono">{v}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </>
  );
}
