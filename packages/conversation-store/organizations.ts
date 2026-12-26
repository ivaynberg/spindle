import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { organization } from "@spindle/settings";

export function trustStore(db: DatabaseSync, transaction: <T>(fn: () => T) => T, legacy: string) {
  const version = db.prepare("SELECT revision FROM organization_revision WHERE id=1");
  const insert = db.prepare("INSERT INTO trusted_github_organizations(login) VALUES(?)");
  if (!version.get())
    transaction(() => {
      const names = new Set<string>();
      for (const raw of legacy.split(",")) {
        if (!raw.trim()) continue;
        const login = organization(raw);
        if (login) names.add(login);
        else console.warn("Skipped invalid organization in SPINDLE_ORGS");
      }
      for (const name of names) insert.run(name);
      db.prepare("INSERT INTO organization_revision VALUES(1,?)").run(randomUUID());
    });
  function trust() {
    return {
      revision: String(version.get()?.revision),
      orgs: db
        .prepare("SELECT login FROM trusted_github_organizations ORDER BY login")
        .all()
        .map((row) => String(row.login)),
    };
  }
  function replaceTrust(revision: string, orgs: string[]) {
    return transaction(() => {
      if (version.get()?.revision !== revision)
        throw Error("Trusted organizations changed. Reload the list and try again.");
      db.exec("DELETE FROM trusted_github_organizations");
      for (const raw of orgs) {
        const login = organization(raw);
        if (!login) throw Error("Invalid organization name");
        insert.run(login);
      }
      db.prepare("UPDATE organization_revision SET revision=? WHERE id=1").run(randomUUID());
      return trust();
    });
  }
  return { trust, replaceTrust };
}
