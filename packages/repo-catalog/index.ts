import { execFile } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const part = /^[a-z0-9_][a-z0-9_.-]{0,99}$/;
export function name(input: string, short = false) {
  const value = input.toLowerCase();
  const parts = value.split("/");
  if (
    !(parts.length === 2 || (short && parts.length === 1)) ||
    parts.some((p) => !part.test(p) || p.endsWith(".git") || p.endsWith("."))
  )
    throw Error("Expected owner/repository");
  return value;
}
function directories(path: string) {
  return readdirSync(path, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
}
const repositories = `query($owner: String!, $endCursor: String) {
  repositoryOwner(login: $owner) {
    repositories(first: 100, after: $endCursor, ownerAffiliations: [OWNER]) {
      nodes { nameWithOwner }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;
async function lookup(owner: string) {
  const { stdout } = await run(
    "gh",
    [
      "api",
      "graphql",
      "--paginate",
      "-f",
      `owner=${owner}`,
      "-f",
      `query=${repositories}`,
      "--jq",
      ".data.repositoryOwner.repositories.nodes[].nameWithOwner",
    ],
    { maxBuffer: 8e6, timeout: 30000 },
  );
  return stdout.trim().split("\n").filter(Boolean);
}
export function catalog(
  root: string,
  owners: string[],
  discover = lookup,
  trusted: (owner: string) => boolean = () => true,
) {
  function local() {
    return directories(root).flatMap((owner) =>
      directories(join(root, owner))
        .filter((n) => n.endsWith(".git"))
        .map((n) => `${owner}/${n.slice(0, -4)}`),
    );
  }
  async function search(input: string, exact = false) {
    const q = name(input, true);
    const matches = (s: string) => (exact ? s === q || s.split("/")[1] === q : s.includes(q));
    const hits = local().filter(matches);
    if (hits.length) return hits;
    return github(matches, q);
  }
  async function github(matches: (s: string) => boolean = () => true, q = "") {
    const found = new Set<string>();
    for (const owner of owners) {
      if (!part.test(owner) || (q.includes("/") && !q.startsWith(`${owner}/`))) continue;
      if (!trusted(owner)) continue;
      for (const row of await discover(owner)) {
        const repo = row.toLowerCase();
        if (!repo.startsWith(`${owner}/`) || !matches(repo)) continue;
        try {
          found.add(name(repo));
        } catch {
          /* Skip names unsupported by the local store. */
        }
      }
    }
    return [...found];
  }
  async function resolve(input: string) {
    const hits = await search(input, true);
    if (!hits.length && input.includes("/")) {
      const owner = input.toLowerCase().split("/")[0];
      if (!owners.includes(owner))
        throw Error(`Owner '${owner}' is not configured in Spindle. Repository access denied.`);
    }
    if (hits.length !== 1)
      throw Error(
        hits.length
          ? `Enter owner/repository. Matches include ${hits.join(", ")}`
          : owners.length
            ? "No match. Enter owner/repository from a configured owner."
            : "No local match. Only registered repositories are available. Use Settings → GitHub to enable repository discovery.",
      );
    return hits[0];
  }
  async function checkAccess(repo: string) {
    if (!owners.includes(name(repo).split("/")[0])) throw Error("Owner no longer trusted");
    const { stdout } = await run("gh", ["api", `repos/${repo}`, "--jq", ".full_name"], {
      timeout: 15000,
    });
    if (stdout.trim().toLowerCase() !== repo) throw Error("Repository changed");
  }
  return { local, search, resolve, github, checkAccess };
}
