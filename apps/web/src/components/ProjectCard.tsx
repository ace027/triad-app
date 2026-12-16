import { Link } from "react-router-dom";
import type { Project } from "@agenthub/shared";

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
];

export function relativeTime(iso: string): string {
  const secs = (new Date(iso).getTime() - Date.now()) / 1000;
  for (const [unit, size] of UNITS) {
    if (Math.abs(secs) >= size) return rtf.format(Math.round(secs / size), unit);
  }
  return rtf.format(Math.round(secs), "second");
}

export function ProjectCard({ project, activeRuns = 0 }: { project: Project; activeRuns?: number }) {
  return (
    <div className="flex flex-col rounded-lg border border-slate-800 bg-slate-900 p-4">
      <div className="flex items-start justify-between gap-2">
        <Link to={`/projects/${project.id}`} className="flex min-h-11 items-center font-medium hover:underline">
          {project.name}
        </Link>
        <span
          className={`mt-2 rounded-full px-2 py-0.5 text-xs ${
            project.status === "active" ? "bg-emerald-900 text-emerald-300" : "bg-slate-700 text-slate-300"
          }`}
        >
          {project.status}
        </span>
      </div>
      <p className="line-clamp-2 min-h-10 text-sm text-slate-400">{project.description}</p>
      {activeRuns > 0 && (
        <p className="mt-2 flex items-center gap-2 text-sm text-sky-300">
          <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400" aria-hidden="true" />
          {activeRuns} {activeRuns === 1 ? "agent" : "agents"} running
        </p>
      )}
      <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
        <span>Updated {relativeTime(project.updatedAt)}</span>
        {project.githubUrl && (
          <a
            href={project.githubUrl}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center text-sky-400 hover:underline"
          >
            GitHub
          </a>
        )}
      </div>
    </div>
  );
}
