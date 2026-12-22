// proxy/src/index.ts
import { connect } from "cloudflare:sockets";

// proxy/src/connection-diagnostics.ts
var ConnectionDiagnostics = class {
  constructor(identity, emit = (record) => console.log(record)) {
    this.identity = identity;
    this.emit = emit;
  }
  identity;
  emit;
  startedAt = Date.now();
  sentBytes = 0;
  receivedBytes = 0;
  lastSentAt = null;
  lastReceivedAt = null;
  sent(bytes) {
    this.sentBytes += bytes;
    this.lastSentAt = Date.now();
  }
  received(bytes) {
    this.receivedBytes += bytes;
    this.lastReceivedAt = Date.now();
  }
  event(event, details = {}) {
    const time = Date.now();
    this.emit({
      ...this.identity,
      event,
      timestamp: new Date(time).toISOString(),
      elapsedMs: time - this.startedAt,
      sentBytes: this.sentBytes,
      receivedBytes: this.receivedBytes,
      lastSentAgoMs: this.lastSentAt === null ? null : time - this.lastSentAt,
      lastReceivedAgoMs: this.lastReceivedAt === null ? null : time - this.lastReceivedAt,
      ...details
    });
  }
};
function errorDetails(error) {
  return error instanceof Error ? { errorName: error.name, errorMessage: error.message.slice(0, 500) } : { errorName: "UnknownError" };
}

// proxy/src/index.ts
var LIMIT = 1024 * 1024;
var list = (value) => (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
function equalSecret(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
async function readLimited(stream, limit) {
  if (!stream) return null;
  const reader = stream.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
var src_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") return Response.json({ ok: true });
    if (url.pathname === "/fox/chessbook/TXWQFetchChessList") {
      const origin2 = request.headers.get("Origin");
      if (!origin2 || !list(env.ALLOWED_ORIGINS).includes(origin2)) return new Response("Origin forbidden", { status: 403 });
      const headers = {
        "Access-Control-Allow-Origin": origin2,
        "Vary": "Origin",
        "Cache-Control": "no-store"
      };
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
        ...headers,
        "Access-Control-Allow-Methods": "GET",
        "Access-Control-Allow-Headers": "Authorization"
      } });
      const reply = (message, status) => new Response(message, { status, headers });
      if (request.method !== "GET") return reply("GET required", 405);
      if (!equalSecret(request.headers.get("Authorization"), `Bearer ${env.PROXY_TOKEN ?? ""}`) || !env.PROXY_TOKEN) return reply("Unauthorized", 401);
      const target = new URL("https://newframe.foxwq.com/chessbook/TXWQFetchChessList");
      target.search = url.search;
      try {
        const upstream = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(15e3) });
        const bytes = await readLimited(upstream.body, LIMIT);
        if (!bytes) return reply("Invalid or oversized Fox response", 502);
        return new Response(bytes, { status: upstream.status, headers: {
          ...headers,
          "Content-Type": upstream.headers.get("Content-Type") ?? "application/json; charset=utf-8"
        } });
      } catch {
        return reply("Fox game history failed", 502);
      }
    }
    if (url.pathname !== "/proxy") return new Response("Not found", { status: 404 });
    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("WebSocket required", { status: 426 });
    const protocols = list(request.headers.get("Sec-WebSocket-Protocol"));
    if (protocols[0] !== "tcp-proxy" || !equalSecret(protocols[1], env.PROXY_TOKEN)) return new Response("Unauthorized", { status: 401 });
    const origins = list(env.ALLOWED_ORIGINS);
    const origin = request.headers.get("Origin");
    if (!origin || !origins.includes(origin)) return new Response("Origin forbidden", { status: 403 });
    const hostname = url.searchParams.get("host") ?? "", rawPort = url.searchParams.get("port") ?? "";
    const port = Number(rawPort);
    if (!/^[a-zA-Z0-9.-]+$/.test(hostname) || !/^\d{1,5}$/.test(rawPort) || port < 1 || port > 65535) return new Response("Invalid target", { status: 400 });
    if (!list(env.ALLOWED_TARGETS).includes(`${hostname}:${port}`)) return new Response("Target forbidden", { status: 403 });
    const suppliedId = url.searchParams.get("connection_id") ?? "";
    const diagnostics = new ConnectionDiagnostics({
      connectionId: /^[a-f0-9-]{36}$/i.test(suppliedId) ? suppliedId : crypto.randomUUID(),
      target: `${hostname}:${port}`,
      rayId: request.headers.get("cf-ray"),
      colo: typeof request.cf?.colo === "string" ? request.cf.colo : null
    });
    diagnostics.event("proxy_connecting");
    let socket;
    try {
      socket = connect({ hostname, port }, { secureTransport: "off", allowHalfOpen: false });
      let timer;
      try {
        await Promise.race([socket.opened, new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error("timeout")), 1e4);
        })]);
      } finally {
        if (timer !== void 0) clearTimeout(timer);
      }
    } catch (error) {
      diagnostics.event("proxy_connect_failed", errorDetails(error));
      socket?.close().catch(() => {
      });
      return new Response("TCP connection failed", { status: 502 });
    }
    diagnostics.event("proxy_open");
    const tcpSocket = socket;
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    server.binaryType = "arraybuffer";
    const writer = tcpSocket.writable.getWriter();
    let closed = false, queued = 0, writes = Promise.resolve();
    const shutdown = (code = 1e3, reason = "TCP connection closed", initiator = "tcp_eof", details = {}) => {
      if (closed) return;
      closed = true;
      diagnostics.event("proxy_closed", { code, reason, initiator, queuedBytes: queued, ...details });
      try {
        server.close(code, reason);
      } catch {
      }
      tcpSocket.close().catch(() => {
      });
    };
    server.addEventListener("message", (event) => {
      if (closed) return;
      if (!(event.data instanceof ArrayBuffer)) {
        shutdown(1003, "Binary messages required", "invalid_message");
        return;
      }
      const bytes = new Uint8Array(event.data);
      queued += bytes.byteLength;
      if (queued > LIMIT) {
        shutdown(1009, "Write buffer limit exceeded", "write_buffer_limit");
        return;
      }
      writes = writes.then(async () => {
        if (!closed) {
          await writer.write(bytes);
          diagnostics.sent(bytes.byteLength);
        }
        queued -= bytes.byteLength;
      }).catch((error) => shutdown(1011, "TCP write failed", "tcp_write_error", errorDetails(error)));
    });
    server.addEventListener("close", (event) => shutdown(1e3, "TCP connection closed", "websocket_close", {
      peerCode: event.code,
      peerReason: event.reason.slice(0, 123),
      peerWasClean: event.wasClean
    }));
    server.addEventListener("error", () => shutdown(1011, "WebSocket failed", "websocket_error"));
    tcpSocket.closed.catch((error) => shutdown(1011, "TCP connection failed", "tcp_socket_error", errorDetails(error)));
    void (async () => {
      const reader = tcpSocket.readable.getReader();
      try {
        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          try {
            server.send(value);
          } catch (error) {
            shutdown(1011, "WebSocket send failed", "websocket_send_error", errorDetails(error));
            return;
          }
          diagnostics.received(value.byteLength);
        }
        shutdown();
      } catch (error) {
        shutdown(1011, "TCP read failed", "tcp_read_error", errorDetails(error));
      } finally {
        reader.releaseLock();
      }
    })();
    return new Response(null, { status: 101, webSocket: client, headers: { "Sec-WebSocket-Protocol": "tcp-proxy" } });
  }
};

// <stdin>
var config = {
  "ALLOWED_ORIGINS": "https://horenso.github.io,http://127.0.0.1:4173",
  "ALLOWED_TARGETS": "43.132.13.39:10000,119.91.247.46:3001,134.175.158.86:8000",
  "PROXY_TOKEN": "NV7Uabi5t02dStW9gW4TAc2mhUWkGgLGQdXh1-kTUuU"
};
var stdin_default = { fetch(request) {
  return src_default.fetch(request, config);
} };
export {
  stdin_default as default
};
