import type { DatabaseSync } from "node:sqlite";

const colors = ["teal", "violet", "blue", "berry", "ochre", "green", "brick", "slate"];
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
function letters(word: string) {
  return Array.from(graphemes.segment(word), (s) => s.segment);
}

export function monogram(title: string) {
  const words = title.normalize("NFKC").match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu);
  if (!words) return "TS";
  const first = letters(words[0]);
  const last =
    first.slice(1).find((c) => /\p{N}/u.test(c)) ??
    (words.length > 1 ? letters(words[words.length - 1])[0] : first.length > 1 ? first.at(-1) : "");
  return letters((first[0] + last).toUpperCase())
    .slice(0, 2)
    .join("");
}

// Called under the store's write transaction. A finalized badge never follows title edits.
export function assignBadge(db: DatabaseSync, id: string) {
  const task = db.prepare("SELECT title FROM tasks WHERE id=? AND badge IS NULL").get(id);
  if (!task) return;
  const label = monogram(String(task.title));
  let start = 0;
  for (const c of id) start = (start * 31 + c.charCodeAt(0)) % colors.length;
  const taken = db.prepare("SELECT 1 FROM tasks WHERE badge=?");
  for (let i = 0; ; i++) {
    const edition = Math.floor(i / colors.length) + 1;
    const key = `${colors[(start + i) % colors.length]}:${label}${edition === 1 ? "" : `·${edition}`}`;
    if (taken.get(key)) continue;
    db.prepare("UPDATE tasks SET badge=? WHERE id=?").run(key, id);
    return;
  }
}
