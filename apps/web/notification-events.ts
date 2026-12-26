import type { Thread } from "@spindle/api-contracts";
import type { Preferences } from "@spindle/settings";

export type AlertEvent = { id: string; type: "input" | "ci" | "comment"; text: string };
export function inputs(threads: Thread[]) {
  const events = new Map<string, AlertEvent>();
  for (const t of threads) {
    if (t.planStatus === "question") {
      const id = JSON.stringify(["delivery", t.task, t.planVersion]);
      events.set(id, { id, type: "input", text: `${t.taskTitle} · Delivery needs input` });
    }
    const e = t.execution;
    if (!t.settled && (e?.state === "approval" || e?.state === "review")) {
      const id = JSON.stringify([t.id, e.ticket, e.state, e.approval]);
      events.set(id, {
        id,
        type: "input",
        text: t.title + (e.state === "approval" ? " · Approval requested" : " · Review requested"),
      });
    }
  }
  return events.values();
}

export function channels(type: AlertEvent["type"], prefs: Preferences, allowed: boolean) {
  return { app: prefs[`${type}App`] === "on", system: allowed && prefs[`${type}Mac`] === "on" };
}

// A unique key claims both channels across tabs, including suppressed deliveries.
// Store only event identities, never notification text or a retryable lease token.
export async function claim(id: string) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("spindle-notifications", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("seen");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return new Promise<boolean>((resolve, reject) => {
    const transaction = db.transaction("seen", "readwrite");
    transaction.objectStore("seen").add(true, id);
    transaction.oncomplete = () => resolve(true);
    transaction.onabort = () => {
      if (transaction.error?.name === "ConstraintError") resolve(false);
      else reject(transaction.error);
    };
    db.close();
  });
}
