import { useEffect, useState } from "react";
import { api } from "../api.ts";

type Diff = { stat: string; patch: string; truncated?: boolean };

export function RunDiff({ runId }: { runId: string }) {
  const [diff, setDiff] = useState<Diff | null>(null);

  useEffect(() => {
    let live = true;
    api<Diff>(`/api/runs/${runId}/diff`)
      .then((d) => live && setDiff(d))
      .catch(() => live && setDiff(null)); // 404 (no branch) or failure: hide section
    return () => void (live = false);
  }, [runId]);

  if (!diff) return null;
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-lg font-semibold">Changes</h2>
      {!diff.stat.trim() ? (
        <p className="text-sm text-slate-400">No changes</p>
      ) : (
        <>
          <pre className="overflow-x-auto rounded border border-slate-800 bg-slate-900 p-3 font-mono text-xs">{diff.stat}</pre>
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer py-2 text-sm text-sky-400">Patch</summary>
            <pre className="overflow-x-auto rounded border border-slate-800 bg-slate-950 p-3 font-mono text-xs">
              {diff.patch.split("\n").map((l, i) => (
                <div key={i} className={l.startsWith("+") && !l.startsWith("+++") ? "text-emerald-400" : l.startsWith("-") && !l.startsWith("---") ? "text-red-400" : undefined}>
                  {l || " "}
                </div>
              ))}
            </pre>
            {diff.truncated && <p className="mt-2 text-xs text-amber-300">Patch truncated</p>}
          </details>
        </>
      )}
    </section>
  );
}
