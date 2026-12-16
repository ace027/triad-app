import { Link } from "react-router-dom";
import type { AgentRun } from "@agenthub/shared";
import { RunStatusBadge } from "./RunStatusBadge.tsx";

export function RunChip({ run }: { run: AgentRun }) {
  return (
    <Link
      to={`/runs/${run.id}`}
      className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-3 text-sm hover:bg-slate-800"
    >
      <RunStatusBadge status={run.status} />
      <span className="truncate text-slate-300">
        {run.model} · {run.task}
      </span>
    </Link>
  );
}
