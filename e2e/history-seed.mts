import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";

const store = openStore(join(process.argv[2], "spindle.sqlite"));
const a = store.begin(
  "Keep the retry budget under ten seconds.",
  undefined,
  "fixture",
  "local",
  undefined,
  "Checkout reliability",
);
store.append(a, { kind: "delta", text: "Checking the retry limit.\n\n".repeat(40) });
store.append(a, { kind: "done", summary: "OK" });
const b = store.begin(
  "Invoice exports",
  undefined,
  "fixture",
  "local",
  undefined,
  "Billing migration",
);
store.append(b, { kind: "delta", text: "The **retry " });
store.append(b, { kind: "delta", text: "budget** is three attempts." });
store.append(b, { kind: "tool", name: "check", result: "ok" });
store.append(b, { kind: "delta", text: "The failed exports are ready for review." });
store.append(b, { kind: "done", summary: "OK" });
store.mark(b, true);
store.historySearch("retry budget");
store.close();
console.log(JSON.stringify({ a, b }));
