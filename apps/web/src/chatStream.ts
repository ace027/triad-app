import type { ChatStreamMessage } from "@agenthub/shared";

/**
 * Streams a chat over WebSocket. Reconnects with exponential backoff (1s..15s) and since=lastSeq.
 * Messages already seen are replayed by seq only past lastSeq, so callers upsert by seq/id.
 */
export function openChatStream(
  chatId: string,
  onMessage: (m: ChatStreamMessage) => void,
  onState: (connected: boolean) => void,
): { close(): void } {
  let lastSeq = 0;
  let stopped = false;
  let delay = 1000;
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/api/chats/${chatId}/stream?since=${lastSeq}`);
    ws.onopen = () => {
      delay = 1000;
      onState(true);
    };
    ws.onmessage = (ev) => {
      let m: ChatStreamMessage;
      try {
        m = JSON.parse(String(ev.data)) as ChatStreamMessage;
      } catch {
        return;
      }
      if (m.kind === "message") lastSeq = Math.max(lastSeq, m.message.seq);
      onMessage(m);
    };
    ws.onclose = (ev) => {
      if (stopped || ev.code === 4404) return;
      onState(false);
      timer = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 15000);
    };
  }

  connect();
  return {
    close() {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    },
  };
}
