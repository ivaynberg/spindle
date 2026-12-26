import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";

const store = openStore(join(process.argv[2], "spindle.sqlite"));
const id = store.begin(
  "Check for duplicate payments",
  undefined,
  "fixture",
  "local",
  undefined,
  "Checkout reliability",
);
for (const text of [
  "Check for duplicate payments",
  "Show me the smallest fix",
  "Guard the Pay button",
  "Test double clicks",
  "Check the decline path",
  "Test Enter twice",
  "Run checkout tests",
  "Summarize the patch",
].entries()) {
  const [i, prompt] = text;
  if (i) store.append(id, { kind: "user", text: prompt, atMs: Date.now() - (8 - i) * 60000 });
  store.append(id, {
    kind: "delta",
    text: [
      "A second click can submit the same order while the first payment is pending.",
      "Check the pending flag before awaiting the request. Clear it after a decline so the customer can retry.",
      "Pay is now disabled until the request finishes.",
      "The test holds the response open and verifies that only one request was sent.",
      "A declined card leaves the billing details intact.",
      "Pressing Enter twice now submits once.",
      "All 38 tests passed.",
      "Checkout now ignores repeat submissions while payment is pending.",
    ][i],
  });
  store.append(id, { kind: "done", summary: "OK" });
}
store.close();
console.log(id);
