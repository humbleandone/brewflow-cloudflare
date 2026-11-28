// One WebSocket to the café room (Durable Object) with heartbeat and reconnect.
// After every (re)connect the screen refetches from D1, so a message missed while
// offline is never lost — the socket only says "something changed".
import { wsURL } from "./config.js";

export function connectLive(query, { onMessage, onState, onOpen }) {
  let socket;
  let retryTimer;
  let heartbeat;
  let attempt = 0;
  let stopped = false;

  async function open() {
    onState?.("connecting");
    let path;
    try {
      path = `/api/live${typeof query === "function" ? await query() : query}`;
    } catch (error) {
      onState?.("closed", error);
      return schedule();
    }
    socket = new WebSocket(wsURL(path));
    socket.addEventListener("open", () => {
      attempt = 0;
      onState?.("open");
      onOpen?.();
      heartbeat = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('{"type":"ping"}'), 25_000);
    });
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.type !== "pong") onMessage(message);
    });
    socket.addEventListener("close", () => {
      clearInterval(heartbeat);
      if (stopped) return;
      onState?.("closed");
      schedule();
    });
  }

  function schedule() {
    if (stopped) return;
    retryTimer = setTimeout(open, Math.min(10_000, 500 * 2 ** attempt++));
  }

  open();
  return {
    close() {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(heartbeat);
      socket?.close(1000);
    },
  };
}
