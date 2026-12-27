import type { project } from "@spindle/conversation";
import { promptsFor } from "./prompts";

function excerpt(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 180 ? `${clean.slice(0, 179).replace(/\s+\S*$/, "")}…` : clean;
}

export function summarize(rows: ReturnType<typeof project>["rows"]) {
  const prompt = promptsFor(rows).at(-1);
  if (!prompt) return;
  const header = rows.findLast((row) => row.role === "header");
  let failure: string | undefined;
  for (const row of rows) {
    if (row.id <= prompt.id) continue;
    if (row.role === "user" || row.role === "steer") break;
    if (row.role === "failure" || row.role === "stopped") failure = row.text;
  }
  const reply = failure === undefined ? (prompt.reply ?? "") : "";
  const next = /(?:^|(?<=[.!?])\s+|\n)[ \t]*(?:\*\*)?next(?: steps?)?:(?:\*\*)?\s*([^\n]+)/i.exec(
    reply,
  );
  const result = failure ?? reply.slice(0, next?.index);
  return {
    turn: prompt.id,
    ended: header?.role === "header" ? header.end : undefined,
    goal: excerpt(prompt.text),
    latest: excerpt(result) || (reply ? "Reply received." : "No reply yet."),
    next: next ? excerpt(next[1]) : "No next step stated.",
  };
}
