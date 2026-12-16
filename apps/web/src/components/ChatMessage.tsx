import type { ChatMessage as Msg } from "@agenthub/shared";

function short(meta: unknown): string {
  if (meta == null) return "";
  const s = typeof meta === "string" ? meta : JSON.stringify(meta);
  return s.length > 60 ? `${s.slice(0, 60)}…` : s;
}

export function ChatMessage({ m }: { m: Msg }) {
  if (m.role === "user" || m.role === "assistant") {
    const user = m.role === "user";
    return (
      <div className={`flex ${user ? "justify-end" : "justify-start"}`}>
        <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${user ? "bg-sky-700" : "bg-slate-800"}`}>
          {m.content}
        </p>
      </div>
    );
  }
  if (m.role === "tool") {
    return (
      <details className="rounded border border-slate-800 bg-slate-900 px-2 text-xs text-slate-400">
        <summary className="min-h-8 cursor-pointer truncate py-1.5">
          <span className="text-sky-300">{m.content}</span> {short(m.meta)}
        </summary>
        <pre className="mb-2 overflow-x-auto whitespace-pre-wrap break-words font-mono">{JSON.stringify(m.meta, null, 2)}</pre>
      </details>
    );
  }
  return <p className="text-center text-xs text-slate-400">{m.content}</p>;
}
