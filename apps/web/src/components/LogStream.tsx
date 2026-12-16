import { useEffect, useRef, useState } from "react";
import type { RunEvent } from "@agenthub/shared";

type P = Record<string, unknown>;
const pl = (e: RunEvent): P => (e.payload && typeof e.payload === "object" ? (e.payload as P) : {});
const str = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2) ?? "");
const dim = "text-xs text-slate-400 break-words";
const mono = "whitespace-pre-wrap break-words font-mono text-xs";

function Row({ e }: { e: RunEvent }) {
  const p = pl(e);
  switch (e.type) {
    case "assistant_text":
      return <p className="whitespace-pre-wrap break-words text-sm">{str(p.text)}</p>;
    case "tool_use":
      return (
        <details className="rounded border border-slate-800 bg-slate-900 p-2">
          <summary className="cursor-pointer text-sm text-sky-300">Tool: {str(p.name)}</summary>
          <pre className={`${mono} mt-2`}>{str(p.input)}</pre>
        </details>
      );
    case "tool_result":
      return (
        <details className={`rounded border p-2 ${p.isError ? "border-red-800 bg-red-950" : "border-slate-800 bg-slate-900"}`}>
          <summary className={`cursor-pointer text-sm ${p.isError ? "text-red-300" : "text-slate-400"}`}>
            {p.isError ? "Tool error" : "Tool result"}
          </summary>
          <pre className={`${mono} mt-2`}>{str(p.content)}</pre>
        </details>
      );
    case "stderr":
      return <pre className={`${mono} text-red-400`}>{str(p.text)}</pre>;
    case "system":
      return <p className={dim}>system{p.model ? `: ${str(p.model)}` : ""}</p>;
    case "status":
      return <p className={dim}>status: {str(p.status)}</p>;
    case "result":
      return (
        <div className="rounded border border-slate-700 bg-slate-900 p-3 text-sm">
          <p className="font-medium">{p.isError ? "Finished with error" : "Finished"}</p>
          {typeof p.result === "string" && <p className="mt-1 whitespace-pre-wrap break-words">{p.result}</p>}
          <p className="mt-2 text-xs text-slate-400">
            {typeof p.costUsd === "number" && `$${p.costUsd.toFixed(4)} · `}
            {typeof p.numTurns === "number" && `${p.numTurns} turns · `}
            {typeof p.durationMs === "number" && `${(p.durationMs / 1000).toFixed(1)}s`}
          </p>
        </div>
      );
    default:
      return <pre className={`${mono} text-slate-400`}>{str(e.payload)}</pre>;
  }
}

export function LogStream({ events }: { events: RunEvent[] }) {
  const endRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(true);

  useEffect(() => {
    const onScroll = () => setPinned(window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (pinned) endRef.current?.scrollIntoView({ block: "end" });
  }, [events, pinned]);

  if (events.length === 0) return <p className="text-slate-400">Waiting for output…</p>;

  return (
    <div role="log" aria-live="polite" aria-relevant="additions" className="min-w-0 space-y-2">
      {events.map((e) => (
        <Row key={e.seq} e={e} />
      ))}
      <div ref={endRef} />
      {!pinned && (
        <button
          onClick={() => endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" })}
          className="fixed bottom-4 right-4 min-h-11 rounded-full bg-sky-600 px-4 text-sm font-medium shadow-lg hover:bg-sky-500"
        >
          Jump to latest
        </button>
      )}
    </div>
  );
}
