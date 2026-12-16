import { useState } from "react";

/** Renders markdown source as plain text (not parsed), collapsed after `collapsedLines`. */
export function SpecView({ markdown, collapsedLines = 20 }: { markdown: string; collapsedLines?: number }) {
  const [open, setOpen] = useState(false);
  const lines = markdown.split("\n");
  const long = lines.length > collapsedLines;
  const shown = long && !open ? lines.slice(0, collapsedLines).join("\n") + "\n…" : markdown;
  return (
    <div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded border border-slate-800 bg-slate-950 p-2 font-mono text-xs">{shown}</pre>
      {long && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="mt-1 min-h-11 text-sm text-sky-400 hover:underline"
        >
          {open ? "Show less" : "Show all"}
        </button>
      )}
    </div>
  );
}
