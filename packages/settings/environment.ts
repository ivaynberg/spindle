export type EnvironmentRules = { patterns: string[]; revision: number };

export function parseEnvironment(text: string) {
  if (text.length > 4096) return;
  const names = text.split(",").map((part) => part.trim());
  if (!text.trim()) return [];
  if (names.some((name) => !/^[A-Za-z_*][A-Za-z0-9_*]*$/.test(name))) return;
  const patterns = new Set(names.map((name) => name.replace(/\*+/g, "*")));
  return patterns.has("*") ? ["*"] : [...patterns];
}

// Match literal runs in order. Never evaluate user input as a regular expression.
export function matchesEnvironment(name: string, pattern: string) {
  const [prefix, ...parts] = pattern.split("*");
  if (!parts.length) return name === prefix;
  const suffix = parts.pop() ?? "";
  if (!name.startsWith(prefix) || !name.endsWith(suffix)) return false;
  let at = prefix.length;
  for (const part of parts) {
    const found = name.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return at <= name.length - suffix.length;
}
