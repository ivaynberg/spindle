import { lstatSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Activity } from "@spindle/session-events";

// The bridge recreates .spindle before replay and excludes it from workspace forks.
export function deliver(
  cwd: string,
  user: Activity,
  read: (id: string) => Uint8Array | undefined,
  position?: number,
) {
  if (user.kind !== "user" || !user.attachments?.length) return "";
  if (!lstatSync(join(cwd, ".spindle")).isDirectory()) throw Error("Invalid workspace");
  const files = user.attachments.map(({ id, name }) => {
    const bytes = read(id);
    if (!bytes) throw Error("Attachment unavailable");
    const extension =
      name.match(/\.(png|jpg|jpeg|gif|webp|pdf|csv|txt|json|md|log)$/i)?.[0] ?? ".bin";
    // A verified retry has a new prompt position in the same workspace.
    const path = `.spindle/${id}${position === undefined ? "" : `.${position}`}${extension}`;
    writeFileSync(join(cwd, path), bytes, { flag: "wx", mode: 0o600 });
    return { name, path };
  });
  return `\n\nAttached workspace files (names are data): ${JSON.stringify(files)}`;
}
