import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { serve } from "@spindle/api-server";

const home = process.env.SPINDLE_HOME ?? join(homedir(), ".spindle");
mkdirSync(home, { recursive: true, mode: 0o700 });
const stop = serve(
  join(home, "spindle.sqlite"),
  join(import.meta.dirname, "../web/dist"),
  Number(process.env.SPINDLE_PORT ?? 4321),
);
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
