import { lstatSync, mkdirSync, rmdirSync, unlinkSync } from "node:fs";
import { hash } from "./installation";
import { RouterError, workers } from "./decision";
import { checkoutIdentity, type ProjectPaths } from "./project";

const question = "What is 17 + 25? No files or shell. [check ";

// Only an exact synthetic prompt can report a result. The ordinary hook path
// never opens a socket or looks for a verification session.
export function probeToken(prompt: string) {
  if (!prompt.startsWith(question)) return;
  return /^([a-f0-9]{24})\]$/.exec(prompt.slice(question.length))?.[1];
}

// Use a short path for macOS Unix sockets, independent of the two processes'
// TMPDIR values. Bind a check to one checkout, including its filesystem identity.
function directory(project: ProjectPaths, token: string) {
  return "/tmp/codex-router-" + hash(checkoutIdentity(project) + token).slice(0, 40);
}

const outcomes = ["blocked", ...workers.map((role) => role.name)];
const signal = (token: string, outcome: string) => hash(token + outcome);

export async function reportProbe(project: ProjectPaths, token: string, outcome: string) {
  // A stale prompt, different user or unavailable socket must never block routing.
  try {
    const dir = directory(project, token);
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (!stat?.isDirectory() || stat.uid !== process.getuid?.() || stat.mode & 0o077) return;
    const path = dir + "/result";
    if (!lstatSync(path, { throwIfNoEntry: false })?.isSocket()) return;
    const { createConnection } = await import("node:net");
    await new Promise<void>((resolve) => {
      const client = createConnection(path);
      const timer = setTimeout(finish, 150);
      function finish() {
        clearTimeout(timer);
        client.destroy();
        resolve();
      }
      client.once("error", finish);
      client.once("connect", () => client.end(signal(token, outcome), finish));
    });
  } catch {
    // The guide explains missing evidence. Never change the hook response.
  }
}

export async function startProbe(project: ProjectPaths) {
  const { createServer } = await import("node:net");
  const token = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  const dir = directory(project, token);
  const path = dir + "/result";
  let result: string | undefined;
  // Interrupt the waiting menu on the first valid digest, and the worker
  // confirmation menu if a second digest makes the selection ambiguous.
  const received = new AbortController();
  const duplicate = new AbortController();
  const server = createServer((client) => {
    let data = "";
    client.setTimeout(500, () => client.destroy());
    client.on("error", () => client.destroy());
    client.on("data", (chunk: Buffer) => {
      if (data.length + chunk.length > 64) {
        data = "";
        client.destroy();
      } else data += chunk.toString("latin1");
    });
    client.once("end", () => {
      const outcome = outcomes.find((value) => signal(token, value) === data);
      if (!outcome) return;
      if (result) {
        result = "duplicate";
        duplicate.abort();
      } else {
        result = outcome;
        received.abort();
      }
    });
  });
  function close() {
    server.close();
    if (lstatSync(path, { throwIfNoEntry: false })?.isSocket()) unlinkSync(path);
    rmdirSync(dir);
  }
  try {
    mkdirSync(dir, { mode: 0o700 });
  } catch {
    throw new RouterError(
      "Could not create a private directory for this check. Check access to /tmp.",
    );
  }
  try {
    await new Promise<void>((resolve, reject) => {
      server.on("error", reject);
      server.listen(path, resolve);
    });
  } catch {
    close();
    throw new RouterError("Could not start the local check. Check access to /tmp.");
  }
  return {
    prompt: question + token + "]",
    result: () => result,
    received: received.signal,
    duplicate: duplicate.signal,
    close,
  };
}
