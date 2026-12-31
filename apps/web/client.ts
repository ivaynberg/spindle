import type { Router } from "@spindle/api-contracts";
import { QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpLink } from "@trpc/client";
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { networkMode: "always", retry: false } },
});
export function authorization() {
  return { Authorization: `Bearer ${localStorage.spindleSession}` };
}
export const api = createTRPCClient<Router>({
  links: [httpLink({ url: "/api", headers: authorization })],
});
export async function login() {
  const key = location.hash.slice(1);
  if (!key) return;
  history.replaceState(null, "", location.pathname);
  await exchange(key);
}
export async function exchange(key: string) {
  const result = await fetch("/login", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!result.ok) throw Error("Invalid launch link");
  localStorage.spindleSession = (await result.json()).bearer;
}
export type Connection = "online" | "offline" | "expired";
export function connect(change: (state: Connection) => void) {
  let disposed = false;
  let socket: WebSocket | undefined;
  let timer: number;
  function refresh() {
    // Streaming activity must not restart paginated GitHub discovery.
    void queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] !== "githubRepositories" && q.queryKey[0] !== "conflicts",
    });
  }
  function retry(state: Connection = "offline") {
    if (disposed) return;
    change(state);
    timer = window.setTimeout(open, state === "expired" ? 2000 : 800);
  }
  async function open() {
    try {
      const response = await fetch("/ticket", { method: "POST", headers: authorization() });
      if (!response.ok) return retry(response.status === 403 ? "expired" : "offline");
      const { ticket } = await response.json();
      if (disposed) return;
      socket = new WebSocket(`ws://${location.host}/events`, ticket);
      const current = socket;
      socket.onopen = async () => {
        await queryClient.resetQueries({ queryKey: ["history"] });
        if (disposed || current !== socket || current.readyState !== WebSocket.OPEN) return;
        change("online");
        void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "history" });
      };
      socket.onmessage = (event) => {
        if (event.data === "pins") void queryClient.invalidateQueries({ queryKey: ["pins"] });
        else if (event.data === "pulls") {
          for (const key of ["pulls", "threads", "delivery", "historySearch"])
            void queryClient.invalidateQueries({ queryKey: [key] });
          window.dispatchEvent(new Event("spindle-pulls"));
        } else if (event.data === "expired") {
          void queryClient.resetQueries({ queryKey: ["history"] });
          void queryClient.invalidateQueries({ queryKey: ["settings"] });
        } else refresh();
      };
      socket.onclose = () => retry();
    } catch {
      retry();
    }
  }
  void open();
  return () => {
    disposed = true;
    clearTimeout(timer);
    socket?.close();
  };
}
