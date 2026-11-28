// Durable Object: ONE live room for the café. Every kitchen and customer WebSocket is
// held by this single instance, so a broadcast reaches everyone in a fixed order.
// Uses the WebSocket Hibernation API: idle sockets stay open while the object sleeps.
import { DurableObject } from "cloudflare:workers";

export class CafeRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Heartbeats are answered by the runtime without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }

  /** Only the API Worker calls this (after checking origin, ticket or order id). */
  async fetch(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    const role = request.headers.get("X-Cafe-Role") === "kitchen" ? "kitchen" : "customer";
    const orderId = request.headers.get("X-Cafe-Order") || "";
    // Tags let getWebSockets(tag) pick the right audience without keeping our own lists.
    const tags = role === "kitchen" ? ["kitchen"] : ["customer", ...(orderId ? [`order:${orderId}`] : [])];

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, tags);
    server.serializeAttachment({ role, orderId, joinedAt: Date.now() }); // survives hibernation
    server.send(JSON.stringify({ type: "hello", role, orderId: orderId || null }));
    this.#sendPresence();
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * RPC from the Worker after a D1 write.
   * order    → kitchen + the one customer watching that order
   * settings → everyone (new banner / open-closed state)
   * menu     → everyone (new photo)
   */
  broadcast(event) {
    const message = JSON.stringify(event);
    const targets = event.type === "order"
      ? [...this.ctx.getWebSockets("kitchen"), ...this.ctx.getWebSockets(`order:${event.order.id}`)]
      : this.ctx.getWebSockets();
    let sent = 0;
    for (const ws of targets) if (this.#send(ws, message)) sent++;
    return { sent };
  }

  /** Who is connected right now (used by tests and the kitchen header). */
  presence(leaving = null) {
    const open = this.ctx.getWebSockets().filter((ws) => ws !== leaving && ws.readyState === WebSocket.OPEN);
    const kitchen = open.filter((ws) => ws.deserializeAttachment()?.role === "kitchen").length;
    return { kitchen, customers: open.length - kitchen };
  }

  webSocketMessage(ws) {
    // Clients only listen; changes go through the HTTP API so D1 stays the source of truth.
    this.#send(ws, JSON.stringify({ type: "error", message: "Энэ сувгаар зөвхөн мэдэгдэл ирнэ" }));
  }

  webSocketClose(ws, code) {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye");
    } catch {
      // already closed by the runtime
    }
    this.#sendPresence(ws);
  }

  webSocketError(ws) {
    this.#sendPresence(ws);
  }

  #sendPresence(leaving = null) {
    const message = JSON.stringify({ type: "presence", ...this.presence(leaving) });
    for (const ws of this.ctx.getWebSockets("kitchen")) if (ws !== leaving) this.#send(ws, message);
  }

  #send(ws, message) {
    try {
      if (ws.readyState !== WebSocket.OPEN) return false;
      ws.send(message);
      return true;
    } catch {
      return false;
    }
  }
}
