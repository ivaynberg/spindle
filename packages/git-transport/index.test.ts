import type { Socket } from "node:net";
import { expect, test } from "vitest";
import { transport } from "./index";

test("the transport only accepts Git pack services", async () => {
  await expect(transport({} as Socket, ".", "task", "git-config")).rejects.toThrow(
    "Invalid Git service",
  );
});
