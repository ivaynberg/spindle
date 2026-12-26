import { lstatSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Reference, Suggestion } from "@spindle/api-contracts";
import type { openStore } from "@spindle/conversation-store";

function allowed(part: string) {
  return (
    !!part &&
    ![".", "..", ".git", ".spindle", "node_modules"].includes(part.toLowerCase()) &&
    !/[\p{Cc}]/u.test(part)
  );
}
function directoryPath(root: string, dir: string) {
  let path = root;
  for (const part of dir.split("/")) {
    path = join(path, part);
    if (!lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) return false;
  }
  return true;
}
function regular(root: string, path: string) {
  const parts = path.split("/");
  if (!parts.every(allowed)) return false;
  const leaf = parts.pop();
  return (
    !!leaf &&
    (!parts.length || directoryPath(root, parts.join("/"))) &&
    !!lstatSync(join(root, path), { throwIfNoEntry: false })?.isFile()
  );
}
async function files(root: string, repo: string, q: string) {
  const found: Suggestion[] = [];
  const dirs = [""];
  while (dirs.length && found.length < 30) {
    const dir = dirs.pop() ?? "";
    if (dir && !directoryPath(root, dir)) continue;
    const entries = await readdir(join(root, dir), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!allowed(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) dirs.push(path);
      const label = `${repo}/${path}`;
      if (entry.isFile() && label.toLowerCase().includes(q)) {
        found.push({ label, reference: { kind: "file", repo, path } });
        if (found.length === 30) break;
      }
    }
  }
  return found;
}
function threadLabel(title: string, id: string) {
  return `${title} · ${id.slice(0, 8)}`;
}
export function referenceService(
  store: ReturnType<typeof openStore>,
  checkout: (id: string, repo: string) => string,
) {
  async function search(id: string, query: string) {
    const { task, repos } = store.thread(id);
    const q = query.trim().toLowerCase();
    const result: Suggestion[] = [];
    for (const p of store.pulls.list(task)) {
      const label = `${p.repo}#${p.number} · ${p.title}`;
      if (label.toLowerCase().includes(q))
        result.push({ label, reference: { kind: "pull", repo: p.repo, number: p.number } });
    }
    for (const doc of store.documents.list(task)) {
      const name = String(doc.name);
      if (`${name} document`.toLowerCase().includes(q))
        result.push({ label: `${name} · v${doc.version}`, reference: { kind: "document", name } });
    }
    for (const sibling of store.taskThreads(task)) {
      const label = threadLabel(sibling.title, sibling.id);
      if (sibling.id !== id && label.toLowerCase().includes(q))
        result.push({ label, reference: { kind: "thread", id: sibling.id } });
    }
    const groups = await Promise.all(
      repos.map(async ({ repo }) => {
        try {
          return await files(checkout(id, repo), repo, q);
        } catch {
          return [];
        }
      }),
    );
    for (let i = 0; i < 30; i++) for (const group of groups) if (group[i]) result.push(group[i]);
    return result;
  }
  function resolve(id: string, refs: Reference[]) {
    if (new Set(refs.map((r) => JSON.stringify(r))).size !== refs.length)
      throw Error("Duplicate reference.");
    return refs.map((ref) => {
      if (ref.kind === "pull") {
        const p = store.pulls
          .list(store.thread(id).task)
          .find((p) => p.repo === ref.repo && p.number === ref.number);
        if (!p) throw Error("Pull request unavailable in this task.");
        return {
          label: `${p.repo}#${p.number} · ${p.title}`,
          detail:
            p.state +
            " · " +
            p.branch +
            " → " +
            p.target +
            " at " +
            p.head +
            " https://github.com/" +
            p.repo +
            "/pull/" +
            p.number,
        };
      }
      if (ref.kind === "thread") {
        const { title, status, request, reply } = store.siblingDetails(id, ref.id);
        return {
          label: threadLabel(title, ref.id),
          thread: ref.id,
          detail: `Sibling summary (${status}). Request: ${request.slice(0, 240)}. Latest response: ${reply.slice(-480) || "None yet"}. Details: spindle thread read ${ref.id}`,
        };
      }
      if (ref.kind === "document") {
        const { version, body } = store.documents.read(store.thread(id).task, ref.name);
        return {
          label: `${ref.name} · v${version}`,
          detail: `Shared document. Read with spindle docs read "${ref.name}". Excerpt: ${body.slice(0, 2000)}`,
        };
      }
      const label = `${ref.repo}/${ref.path}`;
      try {
        const root = checkout(id, ref.repo);
        if (regular(root, ref.path))
          return { label, detail: `Workspace file: ${join(basename(root), ref.path)}` };
      } catch {
        /* A checkout may have disappeared since selection. */
      }
      throw Error(`${label} is unavailable. Remove the reference and send again.`);
    });
  }
  return { search, resolve };
}
