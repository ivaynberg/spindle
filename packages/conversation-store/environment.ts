import type { DatabaseSync } from "node:sqlite";
import { parseEnvironment } from "@spindle/settings";

export function environmentStore(db: DatabaseSync) {
  const read = db.prepare("SELECT patterns,revision FROM agent_environment WHERE id=1");
  function environment() {
    const row = read.get();
    const patterns = parseEnvironment(String(row?.patterns ?? ""));
    if (!row || !patterns) throw Error("Cannot read agent environment rules.");
    return { patterns, revision: Number(row.revision) };
  }
  function updateEnvironment({
    text,
    revision,
    confirmAll,
  }: {
    text: string;
    revision: number;
    confirmAll: boolean;
  }) {
    const patterns = parseEnvironment(text);
    if (!patterns || (patterns.includes("*") && !confirmAll))
      throw Error("Review agent environment rules before saving.");
    if (
      !db
        .prepare(
          "UPDATE agent_environment SET patterns=?, revision=revision+1 WHERE id=1 AND revision=?",
        )
        .run(patterns.join(","), revision).changes
    )
      throw Error("Agent environment changed elsewhere. Reload the rules and retry.");
    return environment();
  }
  return { environment, updateEnvironment };
}
