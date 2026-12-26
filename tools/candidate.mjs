import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const digest = createHash("sha256");
const paths = execFileSync(
  "git",
  [
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
    "apps",
    "packages",
    "tools",
    "e2e",
    "package.json",
    "yarn.lock",
    "tsconfig.json",
    "playwright.config.ts",
    "biome.json",
    ".yarnrc.yml",
  ],
  { encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean)
  .sort();
for (const path of paths) digest.update(path).update("\0").update(readFileSync(path)).update("\0");
console.log(digest.digest("hex"));
