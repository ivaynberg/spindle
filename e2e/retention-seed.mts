import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";

const store = openStore(join(process.argv[2], "spindle.sqlite"));
const now = Date.now();
Date.now = () => now - 4 * 86400000;
const id = store.begin(
  "Verify checkout before release",
  undefined,
  "fixture",
  "local",
  undefined,
  "Verify checkout build",
);
store.append(id, {
  kind: "toolStart",
  name: "build",
  target: "yarn build",
  callId: "a",
  category: "command",
});
store.append(id, {
  kind: "toolEnd",
  name: "build",
  callId: "a",
  outcome: "succeeded",
  result: "PRIVATE_SAMPLE_17",
});
store.append(id, { kind: "delta", text: "The checkout build passed." });
store.append(id, { kind: "done", summary: "Checked release" });
store.close();
console.log(id);
