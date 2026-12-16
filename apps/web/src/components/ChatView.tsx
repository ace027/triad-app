import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import type { Approval, AgentRun, Chat, ChatMessage as Msg } from "@agenthub/shared";
import { api, ApiError } from "../api.ts";
import { openChatStream } from "../chatStream.ts";
import { ApprovalCard } from "./ApprovalCard.tsx";
import { ChatMessage } from "./ChatMessage.tsx";
import { RunChip } from "./RunChip.tsx";

type Item = { key: string; msg?: Msg; run?: AgentRun; approval?: Approval };

// Upsert by key: replays after a reconnect and merged tool results (same seq) replace in place, never duplicate.
function upsert(items: Item[], item: Item): Item[] {
  const i = items.findIndex((x) => x.key === item.key);
  if (i < 0) return [...items, item];
  const next = items.slice();
  next[i] = item;
  return next;
}

export function ChatView({ chatPath }: { chatPath: string }) {
  const [chat, setChat] = useState<Chat | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [active, setActive] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<{ text: string; personas?: boolean } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [pinned, setPinned] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    let stream: { close(): void } | undefined;
    setChat(null);
    setItems([]);
    setActive(false);
    setLoadError("");
    api<Chat>(chatPath)
      .then((c) => {
        if (!live) return;
        setChat(c);
        stream = openChatStream(
          c.id,
          (m) => {
            if (m.kind === "turn") setActive(m.active);
            else if (m.kind === "message") setItems((p) => upsert(p, { key: `m${m.message.seq}`, msg: m.message }));
            else if (m.kind === "run") setItems((p) => upsert(p, { key: `r${m.run.id}`, run: m.run }));
            else setItems((p) => upsert(p, { key: `a${m.approval.id}`, approval: m.approval }));
          },
          (connected) => live && setReconnecting(!connected),
        );
        // Seed approvals the stream does not replay (pending ones must survive a reload).
        api<Approval[]>(`/api/approvals?chatId=${c.id}`)
          .then((list) => live && setItems((p) => list.reduce((acc, a) => (acc.some((x) => x.key === `a${a.id}`) ? acc : upsert(acc, { key: `a${a.id}`, approval: a })), p)))
          .catch(() => {});
        // Seed run chips for workers this chat spawned. shortcut: filters the latest 200 runs client-side, add an originChatId query param to /api/runs when that is not enough.
        api<(AgentRun & { originChatId?: string | null })[]>("/api/runs?limit=200")
          .then((list) =>
            live &&
            setItems((p) =>
              list
                .filter((r) => r.originChatId === c.id)
                .reverse()
                .reduce((acc, r) => (acc.some((x) => x.key === `r${r.id}`) ? acc : upsert(acc, { key: `r${r.id}`, run: r })), p),
            ),
          )
          .catch(() => {});
      })
      .catch(() => live && setLoadError("Could not load chat"));
    return () => {
      live = false;
      stream?.close();
    };
  }, [chatPath]);

  useEffect(() => {
    const onScroll = () => setPinned(window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (pinned) endRef.current?.scrollIntoView({ block: "end" });
  }, [items, active, pinned]);

  async function send() {
    const content = text.trim();
    if (!chat || !content || active) return;
    setError(null);
    try {
      const { message } = await api<{ message: Msg }>(`/api/chats/${chat.id}/messages`, { method: "POST", body: JSON.stringify({ content }) });
      setItems((p) => upsert(p, { key: `m${message.seq}`, msg: message }));
      setText("");
      setActive(true);
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const code = e instanceof ApiError && e.body && typeof e.body === "object" ? (e.body as { error?: string }).error : "";
      if (status === 409) setError({ text: "The orchestrator is still replying" });
      else if (code === "no_orchestrator") setError({ text: "No orchestrator persona is set up yet. Create one in", personas: true });
      else if (code === "orchestrator_backend_unsupported") setError({ text: "The orchestrator persona must use the Claude backend. Change it in", personas: true });
      else setError({ text: "Could not send the message" });
    }
  }

  async function stop() {
    if (chat) await api(`/api/chats/${chat.id}/cancel`, { method: "POST" }).catch(() => setError({ text: "Could not stop the turn" }));
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  if (!chat) {
    return loadError ? (
      <p role="alert" className="text-red-400">
        {loadError}
      </p>
    ) : (
      <p className="text-slate-400">Loading…</p>
    );
  }

  return (
    <div className="flex min-h-[60vh] flex-col">
      <div role="log" aria-label="Conversation" className="min-w-0 flex-1 space-y-3 pb-4">
        {items.length === 0 && <p className="text-sm text-slate-400">No messages yet. Ask the orchestrator to plan or start some work.</p>}
        {items.map((it) =>
          it.msg ? (
            <ChatMessage key={it.key} m={it.msg} />
          ) : it.run ? (
            <RunChip key={it.key} run={it.run} />
          ) : it.approval ? (
            <ApprovalCard key={it.key} approval={it.approval} />
          ) : null,
        )}
        <div aria-live="polite">
          {active && <p className="text-sm text-slate-400 motion-safe:animate-pulse">Orchestrator is typing…</p>}
          {reconnecting && <p className="text-sm text-amber-300">Connection lost, retrying…</p>}
        </div>
        <div ref={endRef} />
      </div>
      <div className="sticky bottom-0 border-t border-slate-800 bg-slate-950 pb-[env(safe-area-inset-bottom)] pt-2">
        {!pinned && (
          <button
            onClick={() => endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" })}
            className="mb-2 min-h-11 w-full rounded border border-sky-700 text-sm text-sky-300 hover:bg-slate-900"
          >
            {items.some((x) => x.approval?.status === "pending") ? "Approval waiting" : "Jump to latest"}
          </button>
        )}
        {error && (
          <p role="alert" className="mb-2 text-sm text-red-400">
            {error.text}
            {error.personas && (
              <>
                {" "}
                <Link to="/personas" className="text-sky-400 underline">
                  Personas
                </Link>
              </>
            )}
          </p>
        )}
        <div className="flex gap-2">
          <textarea
            aria-label="Message"
            rows={2}
            maxLength={20000}
            value={text}
            readOnly={active}
            aria-disabled={active}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder="Message the orchestrator (Shift+Enter for a new line)"
            className="min-h-11 min-w-0 flex-1 resize-none rounded border border-slate-700 bg-slate-900 px-3 py-2"
          />
          {active ? (
            <button onClick={stop} className="min-h-11 rounded border border-red-800 px-4 text-red-400 hover:bg-red-950">
              Stop
            </button>
          ) : (
            <button
              onClick={send}
              disabled={!text.trim()}
              className="min-h-11 rounded bg-sky-600 px-4 font-medium hover:bg-sky-500 disabled:opacity-60"
            >
              Send
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
