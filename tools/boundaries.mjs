import { globSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { resolve, sep } from "node:path";
import ts from "typescript";

const read = (file) => readFileSync(file, "utf8");
const workspaces = new Map();
for (const dir of globSync("{apps,packages}/*")) {
  const manifest = JSON.parse(read(`${dir}/package.json`));
  workspaces.set(manifest.name, { ...manifest, dir, edges: [], lines: 0, branches: 0 });
}
const allowed = {
  domain: ["domain"],
  contract: ["domain"],
  adapter: ["adapter", "contract", "domain"],
  ui: ["domain", "ui"],
  browser: ["domain", "contract", "ui"],
  app: ["adapter", "contract", "domain"],
};
function checkImport(owner, name, typeOnly, test) {
  const fail = () => {
    throw Error(`${owner.name} cannot import ${name}`);
  };
  if (name.startsWith(".")) {
    if (!resolve(owner.dir, name).startsWith(resolve(owner.dir) + sep)) fail();
    return;
  }
  const portable = ["domain", "browser", "ui"].includes(owner.layer);
  if (isBuiltin(name)) {
    if (portable) fail();
    return;
  }
  const dep = name
    .split("/")
    .slice(0, name.startsWith("@") ? 2 : 1)
    .join("/");
  if (test && dep === "vitest") return;
  if (!Object.hasOwn(owner.dependencies ?? {}, dep)) fail();
  if (dep.startsWith("@spindle/")) {
    const target = workspaces.get(dep);
    if (!target?.exports || name !== dep || !allowed[owner.layer].includes(target.layer)) fail();
    if (owner.layer === "browser" && target.layer === "contract" && !typeOnly) fail();
  } else if (portable && ["express", "ws", "drizzle-orm", "@trpc/server", "tsx"].includes(dep))
    fail();
}
function inspect(owner, path) {
  const source = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest);
  const test = /\.test\.tsx?$/.test(path);
  if (!test) owner.lines += source.text.trim().split("\n").length;
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier)
        checkImport(
          owner,
          node.moduleSpecifier.text,
          node.isTypeOnly || node.importClause?.isTypeOnly,
          test,
        );
    }
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(source) === "require")
    ) {
      if (!ts.isStringLiteral(node.arguments[0])) throw Error(`Nonliteral import in ${path}`);
      checkImport(owner, node.arguments[0].text, false, test);
    }
    if (
      !test &&
      (ts.isIfStatement(node) ||
        ts.isConditionalExpression(node) ||
        ts.isCaseClause(node) ||
        ts.isIterationStatement(node, false) ||
        ts.isCatchClause(node))
    )
      owner.branches++;
    ts.forEachChild(node, visit);
  }
  visit(source);
}
function walk(name, path = []) {
  if (path.includes(name)) throw Error(`Cycle: ${[...path, name].join(" -> ")}`);
  for (const dep of workspaces.get(name).edges) walk(dep, [...path, name]);
}
for (const owner of workspaces.values()) {
  for (const dep of Object.keys(owner.dependencies ?? {})) {
    if (!dep.startsWith("@spindle/")) continue;
    checkImport(owner, dep, true, false);
    owner.edges.push(dep);
  }
  for (const file of globSync(`${owner.dir}/**/*.{ts,tsx}`, {
    exclude: ["**/node_modules/**", "**/dist/**"],
  }))
    inspect(owner, file);
}
console.log(
  "Workspace | Implementation lines | Branches | Dependencies (including types)\n---|---:|---:|---",
);
for (const name of [...workspaces.keys()].sort()) {
  walk(name);
  const owner = workspaces.get(name);
  console.log([name, owner.lines, owner.branches, owner.edges.join(", ") || "—"].join(" | "));
}
