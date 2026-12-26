import { expect, test } from "vitest";
import { WebSocket } from "ws";
import { serve } from "./index";

test("websocket requires both trusted origin and authenticated session", async () => {
  const ready = Promise.withResolvers<string>();
  const stop = serve(":memory:", process.cwd(), 14322, ready.resolve);
  try {
    const url = new URL(await ready.promise);
    const login = await fetch(`${url.origin}/login`, {
      method: "POST",
      headers: { Origin: url.origin, Authorization: `Bearer ${url.hash.slice(1)}` },
    });
    expect(login.status).toBe(200);
    expect(login.headers.has("set-cookie")).toBe(false);
    const { bearer } = await login.json();
    const ticket = await fetch(`${url.origin}/ticket`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bearer}` },
    });
    const protocol = (await ticket.json()).ticket;
    function accepts(origin: string, value: string) {
      return new Promise<boolean>((resolve) => {
        const socket = new WebSocket(`ws://${url.host}/events`, value ? [value] : [], {
          origin,
        });
        socket.once("error", () => resolve(false));
        socket.once("open", () => {
          socket.close();
          resolve(true);
        });
      });
    }
    expect(await accepts("https://example.org", protocol)).toBe(false);
    expect(await accepts(url.origin, "")).toBe(false);
    expect(await accepts(url.origin, protocol)).toBe(true);
    expect(await accepts(url.origin, protocol)).toBe(false);
  } finally {
    stop();
  }
});
test("a blocked workspace fails its own turn without stopping startup", async () => {
  const { openStore } = await import("@spindle/conversation-store");
  const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = await import("node:fs");
  const home = mkdtempSync("/tmp/spindle-blocked-");
  const path = `${home}/db`;
  const store = openStore(path);
  const id = store.begin("Blocked");
  store.begin("Healthy");
  store.close();
  const dir = `${home}/w/${id.replaceAll("-", "").slice(0, 20)}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/.s`, "occupied");
  const ready = Promise.withResolvers<string>();
  const stop = serve(path, home, 14323, ready.resolve);
  try {
    const url = new URL(await ready.promise);
    const { bearer } = await (
      await fetch(`${url.origin}/login`, {
        method: "POST",
        headers: { Origin: url.origin, Authorization: `Bearer ${url.hash.slice(1)}` },
      })
    ).json();
    const result = await (
      await fetch(`${url.origin}/api/list`, { headers: { Authorization: `Bearer ${bearer}` } })
    ).json();
    expect(result.result.data).toMatchObject([
      { title: "Healthy" },
      { title: "Blocked", working: false },
    ]);
  } finally {
    stop();
    rmSync(home, { recursive: true, force: true });
  }
});
