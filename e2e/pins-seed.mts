import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";

const s = openStore(join(process.argv[2], "spindle.sqlite"));
const first = s.begin(
  "Check for duplicate payments",
  undefined,
  "fixture",
  "local",
  undefined,
  "Checkout reliability",
);
const second = s.begin("Retry declined cards", undefined, "fixture", "local", first);
for (const id of [first, second]) s.append(id, { kind: "done", summary: "All checks passed." });
s.close();
