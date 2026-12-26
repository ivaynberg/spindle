// The turn loop remains the only reader, including when completion overtakes the reply.
export function steering(send: (frame: unknown) => void) {
  let sequence = 0;
  let target: { threadId: string; expectedTurnId: string } | undefined;
  let pending:
    | {
        id: string;
        turnId: string;
        resolve: (accepted: boolean) => void;
        reject: (error: Error) => void;
      }
    | undefined;
  function close() {
    target = undefined;
    if (!pending) return;
    pending.reject(Error("Steering delivery unknown. Check the conversation before resending."));
    pending = undefined;
  }
  return {
    open(threadId: string, expectedTurnId: string) {
      target = { threadId, expectedTurnId };
    },
    get ready() {
      return Boolean(target && !pending);
    },
    get waiting() {
      return Boolean(pending);
    },
    finish() {
      target = undefined;
    },
    close,
    request(text: string) {
      const current = target;
      if (!current || pending) throw Error("No active turn");
      const id = `steer-${++sequence}`;
      return new Promise<boolean>((resolve, reject) => {
        pending = {
          id,
          turnId: current.expectedTurnId,
          resolve,
          reject,
        };
        send({
          id,
          method: "turn/steer",
          params: { ...current, input: [{ type: "text", text, text_elements: [] }] },
        });
      });
    },
    reply(frame: { id?: number | string; method?: string; result?: unknown; error?: unknown }) {
      if (!pending || frame.method || frame.id !== pending.id) return;
      if (
        !frame.error &&
        (frame.result as { turnId?: string } | undefined)?.turnId !== pending.turnId
      )
        return close();
      pending.resolve(!frame.error);
      pending = undefined;
    },
  };
}
