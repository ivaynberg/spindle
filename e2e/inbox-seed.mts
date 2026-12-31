import { join } from "node:path";
import { openStore } from "@spindle/conversation-store";

const store = openStore(join(process.argv[2], "spindle.sqlite"));
store.experimental.update({ ...store.experimental.settings(), decisionInbox: true });
for (const [title, key, question, context, options] of [
  [
    "Export orders as CSV",
    "scope",
    "Which orders should the CSV include?",
    "The table shows 25 rows per page. The API can stream all 1,248 matching orders.",
    ["All matching orders", "Current page"],
  ],
  [
    "Check CSV compatibility",
    "timestamps",
    "How should we format timestamps?",
    "The reconciliation script expects UTC.",
    ["ISO 8601 in UTC", "Store local time"],
  ],
] as const) {
  const id = store.begin(title);
  store.scheduling.claim(new Set([id]));
  store.decisions.ask(id, JSON.stringify({ key, question, context, options, recommended: 0 }));
  store.append(id, { kind: "done", summary: "Waiting for your decision." });
}
store.close();
