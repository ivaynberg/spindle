import type { project } from "@spindle/conversation";

export type Prompt = { id: number; text: string; reply?: string; time?: number };

export function promptsFor(rows: ReturnType<typeof project>["rows"]) {
  const prompts: Prompt[] = [];
  let turn: Prompt | undefined;
  for (const row of rows) {
    if (row.role === "user" || row.role === "steer") {
      turn = undefined;
      if (row.compact || row.assignment !== undefined || row.questionTurn) continue;
      turn = {
        id: row.id,
        text:
          row.text.trim() || row.attachments?.map((file) => file.name).join(", ") || "User message",
      };
      prompts.push(turn);
    } else if (turn && row.role === "header" && row.id === turn.id) {
      turn.time = row.start;
    } else if (turn && row.role === "assistant" && row.text.trim()) {
      turn.reply = row.text;
    }
  }
  return prompts;
}

export function markIndex(index: number, count: number, marks: number) {
  return Math.round((index * (marks - 1)) / (count - 1));
}
