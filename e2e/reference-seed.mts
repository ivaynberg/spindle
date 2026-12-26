import { execFileSync } from "node:child_process";

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { openStore } from "@spindle/conversation-store";
import { bridge } from "@spindle/workspace-bridge";

const home = process.argv[2];
const git = (...args: string[]) => execFileSync("git", args, { cwd: home, stdio: "ignore" });
git("init", "-b", "main", "seed");
git(
  "-C",
  "seed",
  "-c",
  "user.name=Test",
  "-c",
  "user.email=test@example.test",
  "commit",
  "--allow-empty",
  "-m",
  "Initial",
);
const store = openStore(join(home, "spindle.sqlite"));
const work = bridge(home, store, () => {});
const id = store.begin("Compare checkout retries");
const sibling = store.begin("Audit retries", undefined, "fixture", "local", id);
store.documents.write(store.thread(id).task, "Checkout plan", "Use stable keys");
store.append(sibling, { kind: "delta", text: "Reuse the same key." });
for (const t of [id, sibling]) store.append(t, { kind: "done", summary: "OK" });
for (const name of ["payments", "storefront"]) {
  git("clone", "--bare", "seed", `repositories/acme/${name}.git`);
  await work.prepare(id, `acme/${name}`);
  writeFileSync(join(work.checkout(id, `acme/${name}`), "retry.ts"), "// Retry");
}
const file = join(work.checkout(id, "acme/storefront"), "retry.ts");
work.close();
store.close();
console.log(JSON.stringify({ id, file }));
