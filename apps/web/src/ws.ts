import { TERMINAL_STATUSES, type StreamMessage } from "@agenthub/shared";

/**
 * Streams a run over WebSocket. Reconnects with exponential backoff (1s..15s) and since=lastSeq
 * until a terminal status is seen (or the run is unknown). onState(false) fires on each drop, onState(true) on open.
 */
export function openRunStream(
  runId: string,
  onMessage: (m: StreamMessage) => void,
  onState: (connected: boolean) => void,
): { close(): void } {
  let lastSeq = 0;
  let terminal = false;
  let stopped = false;
  let delay = 1000;
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/api/runs/${runId}/stream?since=${lastSeq}`);
    ws.onopen = () => {
      delay = 1000;
      onState(true);
    };
    ws.onmessage = (ev) => {
      let m: StreamMessage;
      try {
        m = JSON.parse(String(ev.data)) as StreamMessage;
      } catch {
        return;
      }
      if (m.kind === "event") lastSeq = Math.max(lastSeq, m.event.seq);
      else if (TERMINAL_STATUSES.includes(m.run.status)) terminal = true;
      onMessage(m);
    };
    ws.onclose = (ev) => {
      if (stopped) return;
      if (terminal || ev.code === 4404) return;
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
