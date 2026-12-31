type Edit = { start: number; end: number; body: string; patch: string };

// Use twice the base line number. Odd positions are insertion gaps, including before line one.
function edits(patch: string) {
  const lines = patch.split("\n");
  const result: Edit[] = [];
  let old = 0,
    next = 0;
  for (let i = 0; i < lines.length; ) {
    const header = lines[i].match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (header) {
      next = Number(header[3]) + (header[4] === "0" ? 1 : 0);
      old = Number(header[1]) + (header[2] === "0" ? 1 : 0);
      i++;
      continue;
    }
    if (!old || !/^[-+]/.test(lines[i])) {
      if (old && lines[i].startsWith(" ")) {
        old++;
        next++;
      }
      i++;
      continue;
    }
    const begin = i,
      first = old,
      added = next;
    while (i < lines.length && /^[-+\\]/.test(lines[i])) {
      if (lines[i].startsWith("-")) old++;
      if (lines[i].startsWith("+")) next++;
      i++;
    }
    const gap = old === first;
    const start = gap ? first * 2 - 1 : first * 2;
    const before = lines[begin - 1]?.startsWith(" ") ? 1 : 0;
    const after = lines[i]?.startsWith(" ") ? 1 : 0;
    result.push({
      start,
      end: gap ? start : old * 2 - 2,
      body: lines.slice(begin, i).join("\n"),
      patch: [
        `@@ -${first - before},${old - first + before + after} +${added - before},${next - added + before + after} @@`,
        ...lines.slice(begin - before, i + after),
      ].join("\n"),
    });
  }
  return result;
}

export function overlaps(left: string, right: string) {
  const a = edits(left),
    b = edits(right);
  const matches = [];
  let i = 0,
    j = 0;
  while (i < a.length && j < b.length) {
    const l = a[i],
      r = b[j];
    const start = Math.max(l.start, r.start);
    if (start <= Math.min(l.end, r.end) && !(l.start === r.start && l.body === r.body)) {
      matches.push({ line: Math.ceil(start / 2), left: l.patch, right: r.patch });
    }
    if (l.end <= r.end) i++;
    if (l.end >= r.end) j++;
  }
  return matches;
}
