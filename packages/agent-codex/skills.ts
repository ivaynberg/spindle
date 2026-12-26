type Skill = { name: string; path: string; enabled: boolean };
type Response = { data?: { cwd: string; skills: Skill[]; errors?: unknown[] }[] };

// Negative request IDs keep background discovery separate from turn RPCs.
export function skills(cwd: string, send: (value: unknown) => void, notify: () => void) {
  let sequence = 0;
  let pending: Promise<void> | undefined;
  let release: (() => void) | undefined;
  let timer: NodeJS.Timeout | undefined;
  const available = new Map<string, string>();
  let failed = false;
  let closed = false;
  let refreshed = 0;
  let broadcast = false;
  function finish(result?: Response) {
    clearTimeout(timer);
    timer = undefined;
    release?.();
    pending = undefined;
    const entry = Array.isArray(result?.data)
      ? result.data.find((item) => item?.cwd === cwd)
      : undefined;
    failed = !Array.isArray(entry?.skills) || Boolean(entry?.errors?.length);
    available.clear();
    if (!failed && entry)
      for (const skill of entry.skills) {
        if (
          skill?.enabled === true &&
          typeof skill.name === "string" &&
          typeof skill.path === "string" &&
          skill.path &&
          /^[\w][\w.-]{0,127}$/.test(skill.name) &&
          !available.has(skill.name)
        )
          available.set(skill.name, skill.path);
      }
    refreshed = Date.now();
    if (broadcast) notify();
  }
  function refresh(announce = true) {
    if (closed) return;
    broadcast = announce;
    available.clear();
    pending ??= new Promise<void>((resolve) => {
      release = resolve;
    });
    failed = false;
    // Repeated notifications supersede replies, never the deadline for waiting callers.
    timer ??= setTimeout(() => finish(), 10000).unref();
    send({
      method: "skills/list",
      id: --sequence,
      params: { cwds: [cwd], forceReload: sequence < -1 },
    });
    if (broadcast) notify();
  }
  function snapshot() {
    return { names: [...available.keys()], loading: Boolean(timer), failed };
  }
  return {
    // A filesystem change can precede the new list or arrive without a notification.
    async read(retry = false) {
      if (!timer && (failed ? retry : Date.now() - refreshed >= 2000)) refresh(false);
      await pending;
      return snapshot();
    },
    refresh,
    observe(frame: unknown) {
      if (closed || !frame || typeof frame !== "object") return false;
      const message = frame as { method?: string; id?: number; result?: unknown };
      if (message.method === "skills/changed" && message.id === undefined) refresh();
      else if (timer && message.id === sequence && !message.method)
        finish(message.result as Response);
      return (
        (message.method === "skills/changed" && message.id === undefined) ||
        (!message.method && typeof message.id === "number" && message.id < 0)
      );
    },
    snapshot,
    async input(text: string, prompt: string) {
      const name = /^\/([\w.-]+)(?=\s|$)/.exec(prompt)?.[1];
      if (name) await this.read();
      const path = name && available.get(name);
      if (!path || !text.endsWith(prompt)) return [{ type: "text", text, text_elements: [] }];
      const mapped = `${text.slice(0, -prompt.length)}$${prompt.slice(1)}`;
      return [
        { type: "text", text: mapped, text_elements: [] },
        { type: "skill", name, path },
      ];
    },
    close() {
      closed = true;
      release?.();
      clearTimeout(timer);
    },
  };
}
