import type { DatabaseSync } from "node:sqlite";

export function experimentalStore(db: DatabaseSync) {
  function settings() {
    const row = db
      .prepare(
        "SELECT coordination,decision_inbox, conflict_prediction, revision FROM experimental",
      )
      .get();
    if (!row) throw Error("Missing experimental settings.");
    return {
      coordination: Boolean(row.coordination),
      decisionInbox: Boolean(row.decision_inbox),
      conflictPrediction: Boolean(row.conflict_prediction),
      revision: Number(row.revision),
    };
  }
  function update({
    coordination,
    decisionInbox,
    conflictPrediction,
    revision,
  }: ReturnType<typeof settings>) {
    const result = db
      .prepare(
        "UPDATE experimental SET coordination=?,decision_inbox=?, conflict_prediction=?, revision=revision+1 WHERE revision=?",
      )
      .run(
        Number(coordination && conflictPrediction),
        Number(decisionInbox),
        Number(conflictPrediction),
        revision,
      );
    if (!result.changes) throw Error("Experimental settings changed elsewhere. Reload and retry.");
    return settings();
  }
  return { settings, update };
}
