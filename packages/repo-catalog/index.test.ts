import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { catalog, name } from "./index";

test("prefer local repositories and ask when remote discovery is ambiguous", async () => {
  const root = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    mkdirSync(join(root, "a", "app.git"), { recursive: true });
    const lookup = vi.fn(async (org: string) => [`${org}/web`, "outside/secret"]);
    const repos = catalog(root, ["a", "b"], lookup);
    expect(await repos.resolve("app")).toBe("a/app");
    expect(lookup).not.toHaveBeenCalled();
    await expect(repos.resolve("web")).rejects.toThrow("Matches include");
    await expect(repos.resolve("outside/secret")).rejects.toThrow();
    expect(await repos.resolve("B/Web")).toBe("b/web");
    expect(() => name("../escape")).toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("deny unconfigured owners only when the requested repository is absent locally", async () => {
  const root = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    mkdirSync(join(root, "outside", "known.git"), { recursive: true });
    const lookup = vi.fn(async () => []);
    for (const orgs of [[], ["allowed"]]) {
      const repos = catalog(root, orgs, lookup);
      expect(await repos.resolve("outside/known")).toBe("outside/known");
      await expect(repos.resolve("Outside/new")).rejects.toThrow(
        "Owner 'outside' is not configured in Spindle. Repository access denied.",
      );
    }
    expect(lookup).not.toHaveBeenCalled();
    await expect(catalog(root, ["allowed"], lookup).resolve("allowed/new")).rejects.toThrow(
      "No match",
    );
    await expect(catalog(root, [], lookup).resolve("new")).rejects.toThrow("No local match");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("discover personal and organization repositories through the paginated owner query", async () => {
  const root = mkdtempSync(join(tmpdir(), "catalog-"));
  try {
    writeFileSync(
      join(root, "gh"),
      `#!/bin/sh
case "$*" in
  *"api graphql"*"--paginate"*"repositoryOwner(login:"*'after: $endCursor'*"pageInfo"*) ;;
  *) exit 1 ;;
esac
case "$*" in
  *owner=person*) echo Person/private-project ;;
  *owner=team*) echo team/shared-project ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o700 },
    );
    vi.stubEnv("PATH", root);
    const repos = catalog(root, ["person", "team"]);
    expect(await repos.resolve("person/private-project")).toBe("person/private-project");
    expect(await repos.search("project")).toEqual([
      "person/private-project",
      "team/shared-project",
    ]);
  } finally {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});

test("picker includes trusted GitHub matches even with a local hit and checks access before downloads", async () => {
  const root = mkdtempSync(join(tmpdir(), "picker-"));
  try {
    mkdirSync(join(root, "a", "app.git"), { recursive: true });
    const lookup = vi.fn(async (owner: string) => [
      `${owner}/App`,
      `${owner}/app`,
      "outside/secret",
      `${owner}/../bad`,
    ]);
    const repos = catalog(root, ["a", "b"], lookup);
    expect(await repos.github()).toEqual(["a/app", "b/app"]);
    expect(lookup.mock.calls).toEqual([["a"], ["b"]]);
    writeFileSync(join(root, "gh"), "#!/bin/sh\necho B/App\n", { mode: 0o700 });
    vi.stubEnv("PATH", root);
    await expect(repos.checkAccess("outside/secret")).rejects.toThrow("trusted");
    await expect(repos.checkAccess("a/app")).rejects.toThrow("changed");
    await repos.checkAccess("b/app");
  } finally {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});

test("skip a queued owner removed while discovery is in progress", async () => {
  const trusted = new Set(["first", "second"]);
  const discover = vi.fn(async (owner: string) => {
    await Promise.resolve();
    trusted.delete("second");
    return [`${owner}/app`];
  });
  const repos = catalog("", [...trusted], discover, (owner) => trusted.has(owner));
  expect(await repos.github()).toEqual(["first/app"]);
  expect(discover.mock.calls).toEqual([["first"]]);
});
