// CORS lets JavaScript on an allowed origin READ our responses. It is not
// authentication: curl and servers ignore it, so writes still need the staff token.

export function allowedOrigins(env) {
  return new Set(String(env.FRONTEND_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean));
}

/** Echo the exact origin only if it is on the list — never "*" for an API with state. */
export function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || !allowedOrigins(env).has(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,Idempotency-Key",
    "Access-Control-Max-Age": "600",
    Vary: "Origin", // a cache must not hand one origin's answer to another
  };
}

/** Browsers send OPTIONS before a JSON POST/PATCH or an Authorization header. */
export function preflight(request, env) {
  const headers = corsHeaders(request, env);
  return new Response(null, { status: Object.keys(headers).length ? 204 : 403, headers });
}

/** A browser on an unknown origin is refused; no Origin (curl, server) goes on to auth. */
export function isBlockedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  return origin !== null && !allowedOrigins(env).has(origin);
}

export function withCors(response, request, env) {
  if (response.status === 101) return response; // WebSocket handshake: headers are not ours to add
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(corsHeaders(request, env))) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
