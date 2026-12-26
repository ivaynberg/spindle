import { randomUUID } from "node:crypto";
import type { Express } from "express";
export function authorize(app: Express, host: string) {
  const origin = `http://${host}`;
  const bearer = randomUUID();
  let key: string | undefined = randomUUID();
  const tickets = new Map<string, number>();
  app.use((req, res, next) => {
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin))
      return res.sendStatus(403);
    res.set(
      "Content-Security-Policy",
      `default-src 'self'; img-src 'self' blob:; connect-src 'self' ws://${host}; frame-ancestors 'none'`,
    );
    res.set("Cache-Control", "no-store");
    next();
  });
  app.post("/login", (req, res) => {
    if (!key || req.headers.origin !== origin || req.headers.authorization !== `Bearer ${key}`)
      return res.sendStatus(403);
    key = undefined;
    res.json({ bearer });
  });
  app.use(["/api", "/ticket"], (req, res, next) => {
    if (req.headers.authorization !== `Bearer ${bearer}`) return res.sendStatus(403);
    next();
  });
  app.post("/ticket", (_, res) => {
    const ticket = randomUUID();
    for (const [id, expiry] of tickets) if (expiry <= Date.now()) tickets.delete(id);
    tickets.set(ticket, Date.now() + 10000);
    res.json({ ticket });
  });
  return {
    link: `${origin}/#${key}`,
    accept(headers: import("node:http").IncomingHttpHeaders) {
      const ticket = headers["sec-websocket-protocol"] ?? "";
      if (headers.host !== host || headers.origin !== origin) return false;
      const expiry = tickets.get(ticket);
      tickets.delete(ticket);
      return Boolean(expiry && expiry > Date.now());
    },
  };
}
