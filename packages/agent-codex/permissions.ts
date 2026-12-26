import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";

// One app-server per thread. The managed proxy enforces the empty domain allowlist
// and applies the Unix socket rule. Never enable network without this proxy.
export function macProfile(cwd: string, executable: string) {
  const node = realpathSync(process.execPath);
  const socket = join(realpathSync(cwd), ".s");
  const tools = "/Library/Developer/CommandLineTools";
  const profile = `permissions.spindle={filesystem={":minimal"="read",":workspace_roots"={"."="write"},${JSON.stringify(node)}="read",${JSON.stringify(executable)}="read","/System/Library/OpenSSL"="read","${tools}"="read"},network={enabled=true,domains={},unix_sockets={${JSON.stringify(socket)}="allow"}}}`;
  return {
    args: ["--enable", "network_proxy", "-c", profile, "-c", "default_permissions=spindle"],
    paths: [dirname(node), join(tools, "usr/bin")],
  };
}
