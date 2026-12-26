import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const oid = /^[a-f0-9]{40}$/;
export function gitStore(cwd: string, bare: string) {
  async function git(...args: string[]) {
    const { stdout } = await exec(
      "git",
      [
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "credential.helper=",
        "-c",
        "credential.helper=!gh auth git-credential",
        "-c",
        "http.followRedirects=false",
        "-c",
        "gc.auto=0",
        ...args,
      ],
      {
        cwd,
        timeout: 60000,
        maxBuffer: 8e6,
        env: {
          PATH: process.env.PATH,
          GIT_OBJECT_DIRECTORY: join(bare, "objects"),
          HOME: process.env.HOME,
          GH_CONFIG_DIR: process.env.GH_CONFIG_DIR,
          GH_TOKEN: process.env.GH_TOKEN,
          GITHUB_TOKEN: process.env.GITHUB_TOKEN,
          GIT_TERMINAL_PROMPT: "0",
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_NO_REPLACE_OBJECTS: "1",
          GIT_LITERAL_PATHSPECS: "1",
        },
      },
    );
    return stdout;
  }
  async function head(ref: string) {
    const value = oid.test(ref)
      ? ref
      : (await git("--git-dir", bare, "show-ref", "--verify", "--hash", ref)).trim();
    if (!oid.test(value) || (await git("cat-file", "-t", value)).trim() !== "commit") throw Error();
    return value;
  }
  async function remote(url: string, ref: string) {
    const raw = await git("ls-remote", "--refs", url, ref);
    if (!raw) return "";
    const [value, found] = raw.trim().split("\t");
    if (!oid.test(value) || found !== ref) throw Error();
    return value;
  }
  async function files(repo: string, base: string, tip: string) {
    const args = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--no-color"];
    const paths = (await git(...args, "--name-only", "-z", base, tip, "--"))
      .split("\0")
      .filter(Boolean);
    const result = [];
    let bytes = 0;
    for (const path of paths) {
      const patch = await git(...args, base, tip, "--", path);
      bytes += Buffer.byteLength(patch);
      if (bytes > 8e6) throw Error();
      result.push({ repo, path, patch });
    }
    return result;
  }
  return { git, head, remote, files };
}
export async function discover(repo: string) {
  const { stdout } = await exec("gh", ["api", "--hostname", "github.com", `repos/${repo}`], {
    timeout: 15000,
    env: { ...process.env, GH_PROMPT_DISABLED: "1" },
  });
  const info = JSON.parse(stdout);
  if (
    info.full_name.toLowerCase() !== repo ||
    !Number.isSafeInteger(info.id) ||
    !info.default_branch
  )
    throw Error();
  return {
    id: Number(info.id),
    target: String(info.default_branch),
    url: `https://github.com/${repo}.git`,
  };
}
