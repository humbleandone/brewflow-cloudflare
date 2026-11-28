// Start cafe-api (8787) and cafe-front (8788) together; Ctrl+C stops both.
// `npm run dev --workspaces` would NOT work: the first long-running server blocks the next.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const wrangler = `${root}node_modules/wrangler/bin/wrangler.js`; // the one root install both projects use

const jobs = [
  { label: "API  ", cwd: `${root}cafe-api`, args: ["dev", "--ip", "127.0.0.1", "--port", "8787", "--inspector-port", "9229"] },
  { label: "FRONT", cwd: `${root}cafe-front`, args: ["dev", "--ip", "127.0.0.1", "--port", "8788", "--inspector-port", "9230"] },
];

const children = jobs.map(({ label, cwd, args }) => {
  const child = spawn(process.execPath, [wrangler, ...args], { cwd, stdio: ["inherit", "pipe", "pipe"] });
  const prefix = (stream) => (chunk) => {
    for (const line of chunk.toString().split("\n")) if (line.trim()) stream.write(`[${label}] ${line}\n`);
  };
  child.stdout.on("data", prefix(process.stdout));
  child.stderr.on("data", prefix(process.stderr));
  child.on("exit", (code) => { console.log(`[${label}] exited with ${code}`); stopAll(); });
  return child;
});

function stopAll() {
  for (const child of children) if (child.exitCode === null) child.kill("SIGINT");
}
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);
