import type { RunStatus } from "@agenthub/shared";

const STYLES: Record<RunStatus, string> = {
  queued: "bg-slate-700 text-slate-300",
  running: "bg-sky-900 text-sky-300 motion-safe:animate-pulse",
  succeeded: "bg-emerald-900 text-emerald-300",
  failed: "bg-red-900 text-red-300",
  cancelled: "bg-slate-700 text-slate-400",
  interrupted: "bg-amber-900 text-amber-300",
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STYLES[status]}`}>{status}</span>;
}
