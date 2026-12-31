import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";

const home = process.argv[2];
const store = openStore(join(home, "spindle.sqlite"));
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=Demo", "-c", "user.email=test@example.org", ...args], {
    cwd,
    encoding: "utf8",
    env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  }).trim();
const seed = join(home, "seed");
git(home, "init", "-qb", "main", seed);
mkdirSync(join(seed, "src"));
const page = (component: string) => `<Panel>\n  <${component} />\n</Panel>\n`;
const path = "src/Settings.tsx";
writeFileSync(join(seed, path), page("Preferences"));
git(seed, "add", ".");
git(seed, "commit", "-qm", "base");
const bare = join(home, "repositories/acme/web.git");
git(seed, "clone", "-q", "--bare", ".", bare);
const base = git(seed, "rev-parse", "HEAD");
const first = store.begin(
  "Add theme selector",
  undefined,
  "fixture",
  "local",
  undefined,
  "Settings refresh",
);
const second = store.begin("Reorganize Settings", undefined, "fixture", "local", first);
for (const id of [first, second]) {
  store.append(id, { kind: "done", summary: "Updated Settings." });
  store.register(id, "acme/web", "main", base);
  const cwd = join(home, "w", id.replaceAll("-", "").slice(0, 20), "acme--web");
  git(home, "clone", "-q", bare, cwd);
  writeFileSync(join(cwd, path), page(id === first ? "ThemePicker" : "GeneralSettings"));
  if (id === first) git(cwd, "commit", "-qam", "theme");
}
store.experimental.update({ ...store.experimental.settings(), conflictPrediction: true });
store.close();
console.log(JSON.stringify({ first, second }));
