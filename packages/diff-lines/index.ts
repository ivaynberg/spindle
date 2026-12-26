export type Line = { side: "old" | "new"; line: number; text: string; key: number };
export type Row = { old?: Line; new?: Line; key: number };
export function lines(patch: string, split = false) {
  const rows: Row[] = [];
  let old = 0,
    next = 0,
    started = false;
  const pending: Row[] = [];
  for (const [key, text] of patch.split("\n").entries()) {
    const m = text.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (m) {
      old = Number(m[1]);
      next = Number(m[2]);
      started = true;
    }
    if (!started || !/^[ +-]/.test(text)) {
      pending.length = 0;
      rows.push({ key, new: { key, text, side: "new", line: 0 } });
    } else if (text.startsWith("-")) {
      const row: Row = { key, old: { key, text, side: "old", line: old++ } };
      rows.push(row);
      if (split) pending.push(row);
    } else if (text.startsWith("+")) {
      const addition: Line = { key, text, side: "new", line: next++ };
      const row = pending.shift();
      if (row) row.new = addition;
      else rows.push({ key, new: addition });
    } else {
      pending.length = 0;
      rows.push({
        key,
        old: { key, text, side: "old", line: old++ },
        new: { key, text, side: "new", line: next++ },
      });
    }
  }
  return rows;
}
