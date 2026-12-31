import { randomUUID } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  lstatSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";
import { transport } from "@spindle/git-transport";
import {
  barePath,
  checkoutPath,
  DownloadError,
  directory,
  furnish,
  serialize,
} from "@spindle/local-git";
import { catalog, name } from "@spindle/repo-catalog";
import { clientPath } from "@spindle/workspace-cli";

import { type Documents, documentCommand } from "./documents";
import { readRequest } from "./framing";

class AccessError extends Error {}
export function preparationFailure(error: unknown) {
  if (error instanceof AccessError) return "access";
  if (error instanceof DownloadError) return "download";
  return undefined;
}
type Repo = { repo: string; branch: string; base: string };
type Thread = { id: string; task: string; title: string; taskTitle: string; repos: Repo[] };
type Store = {
  assignment?: (id: string, args: string[]) => unknown;
  coordination?: {
    inbox: (thread: string) => unknown[];
    vote: (thread: string, id: string, claim: boolean) => unknown;
  };
  askUser?: (thread: string, json: string) => unknown;
  question?: (id: string, op: string, target: string, text: string) => unknown;
  messages?: {
    send(sender: string, recipient: string, text: string): unknown;
    inbox(id: string): unknown[];
  };
  readSibling?: (id: string, target: string) => unknown;
  documents?: Documents;
  trust?: () => { orgs: string[] };
  thread: (id: string) => Thread;
  taskThreads: (task: string) => Thread[];
  register: (id: string, repo: string, branch: string, base: string) => void;
};
function install(home: string, cwd: string, token: string) {
  const bin = join(cwd, ".spindle");
  const stage = mkdtempSync(join(home, ".bin-"));
  try {
    for (const tool of ["spindle", "git-remote-spindle"]) {
      const dest = join(stage, tool);
      copyFileSync(clientPath, dest);
      chmodSync(dest, 0o700);
    }
    writeFileSync(join(stage, "key"), token, { mode: 0o600 });
    if (lstatSync(bin, { throwIfNoEntry: false })) {
      const old = join(stage, "old");
      renameSync(bin, old);
      rmSync(old, { force: true, recursive: true });
    }
    renameSync(stage, bin);
  } finally {
    rmSync(stage, { force: true, recursive: true });
  }
}
export function bridge(home: string, store: Store, notify: () => void) {
  const root = directory(join(home, "repositories"), true);
  const work = directory(join(home, "w"), true);
  const organizations = () => store.trust?.().orgs ?? [];
  const repos = () => catalog(root, organizations());
  const locks = serialize();
  const active = new Map<string, number>();
  async function track<T>(id: string, fn: () => Promise<T>) {
    active.set(id, (active.get(id) ?? 0) + 1);
    try {
      return await fn();
    } finally {
      active.set(id, (active.get(id) ?? 1) - 1);
    }
  }
  const endpoints = new Map<string, Server>();
  const sockets = new Set<Socket>();
  function workspacePath(id: string) {
    if (!/^[a-z0-9-]+$/.test(id)) throw Error("Invalid workspace key");
    directory(work);
    const legacy = join(home, "threads", id);
    if (lstatSync(join(home, "threads"), { throwIfNoEntry: false }))
      directory(join(home, "threads"));
    return lstatSync(legacy, { throwIfNoEntry: false })
      ? legacy
      : join(work, id.replaceAll("-", "").slice(0, 20));
  }
  function workspace(id: string) {
    return directory(workspacePath(id), true);
  }
  function localRepositories() {
    return repos()
      .local()
      .filter((repo) => {
        try {
          return name(repo) === repo;
        } catch {
          return false;
        }
      })
      .sort();
  }
  async function execute(id: string, args: string[], source?: "local" | "github") {
    const row = store.thread(id);
    const [area, verb, input, branch] = args;
    if (area === "assignment" && store.assignment) return store.assignment(id, args.slice(1));
    switch (`${area} ${verb}`) {
      case "conflict claim":
      case "conflict yield": {
        if (!store.coordination || args.length !== 3)
          throw Error("Use spindle conflict claim ID or spindle conflict yield ID.");
        const notice = store.coordination.vote(id, input, verb === "claim");
        notify();
        return notice;
      }
      case "decision ask":
        if (!store.askUser || args.length !== 3) throw Error("Use spindle decision ask JSON");
        return store.askUser(id, input);
      case "task show":
        return { task: row.task, title: row.taskTitle, thread: id, workspace: row.repos };
      case "thread list":
        return store.taskThreads(row.task).map(({ id, title }) => ({ id, title }));
      case "thread read":
        if (!store.readSibling || args.length !== 3)
          throw Error("Use spindle thread read THREAD_ID.");
        return store.readSibling(id, input);
      case "thread ask":
      case "thread reply": {
        if (!store.question || args.length !== 4)
          throw Error(
            'Use spindle thread ask THREAD_ID "TEXT" or spindle thread reply QUESTION_ID "TEXT".',
          );
        return store.question(id, args[1], input, branch);
      }
      case "thread message": {
        if (!store.messages || args.length !== 4)
          throw Error('Use spindle thread message THREAD_ID "TEXT".');
        const receipt = store.messages.send(id, input, branch);
        notify();
        return receipt;
      }
      case "thread inbox":
        if (!store.messages || args.length !== 2) throw Error("Use spindle thread inbox.");
        return [...store.messages.inbox(id), ...(store.coordination?.inbox(id) ?? [])];
      case "task repos":
        return [...new Set(store.taskThreads(row.task).flatMap((t) => t.repos.map((r) => r.repo)))];
      case "repo status":
        return row.repos;
      case "repo list":
        return repos().local();
      case "repo search":
        return repos().search(input);
      case "repo furnish": {
        const repo = source ? name(input) : await repos().resolve(input);
        return locks(repo, async () => {
          const localOnly =
            source === "local" || (source === "github" && localRepositories().includes(repo));
          if (source === "github" && !localOnly) {
            try {
              await repos().checkAccess(repo);
            } catch {
              throw new AccessError();
            }
          }
          const cwd = workspace(id);
          const path = checkoutPath(cwd, repo);
          const prior = store.thread(id).repos.find((r) => r.repo === repo);
          if (prior && lstatSync(path, { throwIfNoEntry: false })) {
            if (branch && branch !== prior.branch)
              throw Error(
                "Already furnished. Use Git to switch branches in the existing checkout.",
              );
            directory(path);
            directory(join(path, ".git"));
            return { ...prior, path: repo.replace("/", "--") };
          }
          const result = await furnish(
            root,
            cwd,
            repo,
            row.task,
            (localBranch, base) => {
              if (!prior) store.register(id, repo, localBranch, base);
            },
            prior?.branch ?? branch,
            prior?.base,
            () => organizations().includes(repo.split("/")[0]),
            localOnly,
          );
          if (!source) notify();
          return { ...result, path: repo.replace("/", "--") };
        });
      }
      default:
        throw Error("Unknown command. Run spindle --help");
    }
  }
  async function start(id: string) {
    if (endpoints.has(id)) return;
    const cwd = workspace(id);
    const token = randomUUID();
    install(home, cwd, token);
    const path = join(cwd, ".s");
    if (Buffer.byteLength(path) > 103)
      throw Error("Socket path too long. Use a shorter SPINDLE_HOME.");
    const stale = lstatSync(path, { throwIfNoEntry: false });
    if (stale?.isSocket()) rmSync(path);
    else if (stale) throw Error("Workspace socket path occupied");
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
      socket.on("error", () => socket.destroy());
      socket.setTimeout(120000, () => socket.destroy());
      async function handle(line: string) {
        const request = JSON.parse(line);
        if (request.token !== token) throw Error("Unauthorized");
        if (request.service) {
          const repo = name(request.repo);
          const thread = store.thread(id);
          if (!thread.repos.some((r) => r.repo === repo)) throw Error("Unauthorized repository");
          await locks(repo, () =>
            transport(socket, directory(barePath(root, repo)), thread.task, request.service),
          );
        } else {
          if (
            !Array.isArray(request.args) ||
            !request.args.every((x: unknown) => typeof x === "string")
          )
            throw Error("Invalid request");
          const docs = request.args[0] === "docs" && store.documents;
          const value = docs
            ? await documentCommand(docs, store.thread(id), request, socket)
            : await execute(id, request.args);
          socket.end(JSON.stringify({ value }));
        }
      }
      readRequest(socket, (line) => {
        if (endpoints.get(id) !== server) return socket.destroy();
        track(id, () => handle(line)).catch((error) => {
          const message =
            error instanceof Error && error.constructor === Error && !("code" in error)
              ? error.message
              : "Repository unavailable. Check the name, permissions and gh sign-in.";
          socket.end(JSON.stringify({ error: message }));
        });
      });
    });
    server.on("error", () => {
      endpoints.delete(id);
      console.error("Workspace socket unavailable", id);
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(path, () => {
        server.off("error", reject);
        endpoints.set(id, server);
        resolve();
      });
    });
  }
  return {
    workspace,
    workspacePath,
    checkout(id: string, repo: string) {
      if (!store.thread(id).repos.some((r) => r.repo === repo))
        throw Error("Repository unavailable.");
      return directory(checkoutPath(workspacePath(id), repo));
    },
    localRepositories,
    async githubRepositories() {
      const owners = organizations();
      try {
        const rows = await catalog(root, owners, undefined, (owner) =>
          organizations().includes(owner),
        ).github();
        const trusted = new Set(organizations());
        return rows.filter((r) => trusted.has(r.split("/")[0])).sort();
      } catch {
        throw Error("GitHub discovery unavailable");
      }
    },
    planRepositories(choices: (string | { github: string })[]) {
      const local = new Set(choices.length ? localRepositories() : []);
      const repositories = new Set<string>();
      const github = new Set<string>();
      for (const choice of choices) {
        const repo = name(typeof choice === "string" ? choice : choice.github);
        repositories.add(repo);
        if (local.has(repo)) continue;
        if (typeof choice === "string")
          throw Error("Repository no longer available locally. Refresh your choices.");
        github.add(repo);
      }
      const paths = new Set([...repositories].map((repo) => repo.replace("/", "--")));
      if (paths.size !== repositories.size)
        throw Error("Repository checkout paths conflict. Choose different repositories.");
      return { repositories: [...repositories], github: [...github] };
    },
    occupied(id: string, repo: string) {
      const cwd = workspacePath(id);
      return (
        !!lstatSync(cwd, { throwIfNoEntry: false }) &&
        !!lstatSync(checkoutPath(cwd, repo), { throwIfNoEntry: false })
      );
    },
    missingCheckout(id: string) {
      return store.thread(id).repos.find(({ repo }) => {
        try {
          const path = directory(checkoutPath(workspacePath(id), repo));
          directory(join(path, ".git"));
          return false;
        } catch {
          return true;
        }
      })?.repo;
    },
    prepare: (id: string, repo: string, github = false) =>
      track(id, () => execute(id, ["repo", "furnish", repo], github ? "github" : "local")),
    withRepository: <T>(id: string, repo: string, fn: () => Promise<T>) =>
      track(id, () => locks(repo, fn)),
    lock: locks,
    start,
    command: (id: string, args: string[]) => track(id, () => execute(id, args)),
    stop(id: string) {
      if (active.get(id)) throw Error("Workspace busy. Retry after Git finishes.");
      endpoints.get(id)?.close();
      endpoints.delete(id);
    },
    close() {
      for (const s of sockets) s.destroy();
      for (const s of endpoints.values()) s.close();
    },
  };
}
