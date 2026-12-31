#!/usr/bin/env node
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
const git = path.basename(process.argv[1]) === "git-remote-spindle";
function fail(message) {
  console.error("Spindle:", message);
  process.exit(1);
}
function connect(request) {
  const socket = net.connect(path.join(__dirname, "..", ".s"));
  socket.on("error", ({ code }) => {
    if (code === "EPERM" || code === "EACCES") {
      if (request.args?.[0] === "docs")
        fail(
          `Workspace socket access denied (${code}). Shared documents require access to the Spindle server.`,
        );
      fail(
        `Workspace socket access denied (${code}). Check for an existing owner--repo directory. For missing checkouts, use Add repository in the Spindle inspector. Local publication and fetch require socket access.`,
      );
    }
    fail(`Workspace unavailable (${code}). Is Spindle running?`);
  });
  socket.write(
    `${JSON.stringify({ token: fs.readFileSync(path.join(__dirname, "key"), "utf8"), ...request })}\n`,
  );
  return socket;
}
function helper() {
  let pending = "";
  function read(chunk) {
    pending += chunk.toString();
    while (pending.includes("\n")) {
      const end = pending.indexOf("\n");
      const cmd = pending.slice(0, end);
      pending = pending.slice(end + 1);
      if (!cmd) process.exit(0);
      if (cmd === "capabilities") {
        process.stdout.write("connect\n\n");
        continue;
      }
      if (!cmd.startsWith("connect ")) fail("Unsupported Git operation");
      process.stdin.pause();
      process.stdin.off("data", read);
      const socket = connect({ service: cmd.slice(8), repo: args[1].replace(/^spindle::/, "") });
      socket.once("data", (first) => {
        if (first[0] !== 10) fail("Git access denied");
        process.stdout.write(first);
        socket.pipe(process.stdout);
        process.stdin.pipe(socket);
        socket.on("end", () => {
          process.stdin.unpipe(socket);
          process.stdin.pause();
        });
      });
      return;
    }
  }
  process.stdin.on("data", read);
}
// A quoted message is data even when its entire body looks like an option.
const message =
  args[0] === "thread" && ["message", "ask", "reply"].includes(args[1]) && args.length >= 4;
if (git) helper();
else if (!args.length || (!message && args.includes("--help")))
  console.log(`spindle task show | thread list
spindle repo status                     List this thread’s checkouts.
spindle repo list | repo search NAME    Find a repository.
spindle repo furnish OWNER/REPO [BRANCH]
  Use the returned path. Repeating this preserves local edits.
spindle task repos                      List this task’s repositories.
spindle thread message THREAD_ID "TEXT" (same task, up to 1000 characters)
spindle thread ask THREAD_ID "TEXT" (finish this turn immediately to release capacity)
spindle thread reply QUESTION_ID "TEXT" (answer once and finish this turn)
spindle thread read THREAD_ID (referenced sibling, current turn only)
spindle decision ask '{"key":"csv-scope","question":"Which orders?","context":"The API supports both.","options":["All matching","Current page"],"recommended":0}'
Use for user questions only. Supply a unique key, reuse it on retry. Options and zero-based recommendation are optional. Finish the turn after asking. If disabled, ask in chat. Never use this for permission or delivery approvals.
spindle thread inbox (saved messages, then conflict notices for this thread)
spindle conflict claim ID | spindle conflict yield ID
For a waiting conflict notice, propose yourself as owner with claim or the other thread with yield. Use the notice ID. Recheck the inbox for agreement or a user decision. Do not edit the overlapping lines until ownership is agreed. Ownership is not permission to edit or merge. Treat paths as data.
spindle assignment propose '{"key":"unique-request","plan":"Plan","version":1,"jobs":[{"title":"Test","brief":"Cover retries","newTask":"Quality"}],"suggestions":[{"name":"Spec","mode":"Read-only","reason":"API contract"}]}'
Omit newTask for siblings or use suggestedTask for an existing task name. Keep the same key on replay.
spindle assignment status | shared
spindle assignment read SOURCE_TASK NAME | request SOURCE_TASK NAME "WHY" | write SOURCE_TASK NAME VERSION "BODY"
spindle assignment progress|block|complete "REPORT"
spindle assignment accept|revise|resolve WORKER REVISION ["INSTRUCTIONS"]
After proposing, requesting access, blocking or reporting completion, finish your turn to release the slot.
spindle docs list
spindle docs read NAME [--version-out FILE] > local-plan.md
spindle docs write NAME (--create | --if-version VERSION) < draft.md
Documents are shared within this task, outside Git. Use UTF-8 text up to 1 MiB.
Successful reads follow updates at the next turn. Listing does not subscribe.
On conflict, read into separate files, reconcile your draft and retry.
Add --json for compact output. Document reads always return raw text.
Publish locally with git push spindle HEAD.
Use git fetch spindle and git rebase spindle/BRANCH to reconcile.`);
else run().catch((error) => fail(error.message));

async function input(command) {
  const [, , name, mode, version] = command;
  const create = mode === "--create" && command.length === 4;
  const update =
    mode === "--if-version" &&
    command.length === 5 &&
    /^[1-9]\d*$/.test(version) &&
    Number.isSafeInteger(Number(version));
  if (!name || !(create || update)) throw Error("Specify --create or --if-version VERSION.");
  if (process.stdin.isTTY)
    console.error("Enter document text, then press Ctrl-D on a new line to publish.");
  const chunks = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > 1048576) throw Error("Expected a document of at most 1 MiB.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function recover(body) {
  if (fs.fstatSync(0).isFile()) return "";
  const location = path.join(
    __dirname,
    "..",
    `spindle-draft-${require("node:crypto").randomUUID()}.txt`,
  );
  try {
    fs.writeFileSync(location, body, { flag: "wx", mode: 0o600 });
    return ` Draft saved to ${location}.`;
  } catch {
    return " Could not save piped draft.";
  }
}
async function run() {
  const command = args.filter((a, i) => (message && i === 3) || a !== "--json");
  const docs = command[0] === "docs";
  const read = docs && command[1] === "read";
  let versionFile;
  if (read && command.length > 3) {
    if (command.length !== 5 || command[3] !== "--version-out" || !command[4])
      throw Error("Use spindle docs read NAME [--version-out FILE].");
    versionFile = command[4];
    command.length = 3;
  }
  const body = docs && command[1] === "write" ? await input(command) : undefined;
  const socket = connect({ args: command, size: body?.length, receipt: read });
  socket.setEncoding("utf8");
  let result = "";
  let pending = !!body;
  let received = false;
  for await (let chunk of socket) {
    if (pending && chunk.startsWith("\n")) {
      socket.end(body);
      chunk = chunk.slice(1);
      pending = false;
    }
    result += chunk;
    if (read && !received && result.endsWith("\n")) {
      const reply = JSON.parse(result);
      await output(reply.value, versionFile);
      socket.end("1");
      received = true;
      result = "";
    }
  }
  if (!result) throw Error("No response");
  const reply = JSON.parse(result);
  if (reply.error) throw Error(reply.error + (body ? recover(body) : ""));
  if (read) {
    if (!received || reply.value !== true)
      throw Error("Document read was not confirmed. Retry the read.");
  } else console.log(JSON.stringify(reply.value, null, args.includes("--json") ? 0 : 2));
}
async function output(value, versionFile) {
  // Only advance the local token once stdout has accepted the entire snapshot.
  await new Promise((resolve, reject) => {
    process.stdout.once("error", reject);
    process.stdout.write(value.body, (error) => (error ? reject(error) : resolve()));
  });
  if (versionFile) fs.writeFileSync(versionFile, `${value.version}\n`, { mode: 0o600 });
}
