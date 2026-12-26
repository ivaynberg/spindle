import type { DatabaseSync } from "node:sqlite";

const eligible = `json_extract(body,'$.kind') IN ('tool','toolEnd')
 AND json_type(body,'$.result')='text' AND json_extract(body,'$.atMs') <= ?`;

export function resultRetention(db: DatabaseSync, transaction: <T>(fn: () => T) => T) {
  const count = db.prepare(`SELECT count(*) n FROM events WHERE ${eligible}`);
  const remove = db.prepare(
    `UPDATE events SET body=json_set(json_remove(body,'$.result'),'$.expired',json('true')) WHERE ${eligible}`,
  );
  function settings() {
    const row = db.prepare("SELECT days,revision FROM result_retention").get();
    return { days: Number(row?.days), revision: Number(row?.revision) };
  }
  function cutoff(days: number) {
    if (!Number.isSafeInteger(days) || days < 1)
      throw Error("Enter a positive whole number of days.");
    return Date.now() - days * 86400000;
  }
  function preview(days: number) {
    return Number(count.get(cutoff(days))?.n);
  }
  function save(input: { days: number; revision: number; affected?: number }) {
    return transaction(() => {
      const current = settings();
      const until = cutoff(input.days);
      if (current.revision !== input.revision)
        throw Error("Retention changed elsewhere. Reload history settings.");
      if (input.days < current.days && Number(count.get(until)?.n) !== input.affected)
        throw Error("Review the updated number of affected results.");
      db.prepare("UPDATE result_retention SET days=?,revision=revision+1").run(input.days);
      return { settings: settings(), expired: Number(remove.run(until).changes) };
    });
  }
  return {
    settings,
    preview,
    save,
    expire: () => Number(remove.run(cutoff(settings().days)).changes),
  };
}
