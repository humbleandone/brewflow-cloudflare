// The ONLY place the UI learns where the API lives: one explicit pair per frontend origin.
// Public URLs — never a token or password (everything in public/ is downloadable).
// An origin that is not listed fails loudly instead of silently calling production.
const API_BY_FRONTEND = {
  "http://127.0.0.1:8788": "http://127.0.0.1:8787",
  "http://localhost:8788": "http://localhost:8787",
  "https://cafe-front.cafe-front.workers.dev": "https://cafe-api.cafe-front.workers.dev",
};

globalThis.BREWFLOW_CONFIG = Object.freeze({
  apiBaseUrl: API_BY_FRONTEND[location.origin] ?? null,
});
