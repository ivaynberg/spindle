import type { Socket } from "node:net";

export type Documents = {
  list(task: string): unknown;
  read(task: string, name: string): { body: string; version: number };
  subscribe(thread: string, task: string, name: string, version: number): void;
  write(task: string, name: string, body: string, expected?: number, writer?: string): unknown;
};

async function receive(socket: Socket, size: unknown, ack: string) {
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0 || size > 1048576)
    throw Error("Expected a document of at most 1 MiB.");

  socket.write(ack);
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of socket.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > size) throw Error("Invalid document length.");
    chunks.push(chunk);
  }
  if (length !== size) throw Error("Incomplete document.");
  const bytes = Buffer.concat(chunks);
  const body = bytes.toString("utf8");
  if (body.includes("\0") || !Buffer.from(body).equals(bytes))
    throw Error("Expected UTF-8 text without NUL bytes.");
  return body;
}

export async function documentCommand(
  documents: Documents,
  { task, id: thread }: { task: string; id: string },
  { args, size, receipt }: { args: string[]; size?: unknown; receipt?: unknown },
  socket: Socket,
) {
  const [, verb, name, mode, version] = args;
  if (verb === "list" && args.length === 2) return documents.list(task);
  if (!name || !/^[\p{L}\p{N}][\p{L}\p{N}._ -]{0,127}$/u.test(name) || name.endsWith(" "))
    throw Error(
      "Use a document name starting with a letter or digit, up to 128 characters without paths.",
    );
  if (verb === "read" && args.length === 3) {
    const value = documents.read(task, name);
    if (receipt !== true) throw Error("Retry with the current workspace CLI.");
    // Wait for the CLI to finish both local outputs before following this snapshot.
    if ((await receive(socket, 1, `${JSON.stringify({ value })}\n`)) !== "1")
      throw Error("Document read incomplete.");
    documents.subscribe(thread, task, name, value.version);
    return true;
  }
  if (verb !== "write") throw Error("Run spindle docs --help for usage.");
  const create = mode === "--create" && args.length === 4;
  const update =
    mode === "--if-version" &&
    args.length === 5 &&
    /^[1-9]\d*$/.test(version) &&
    Number.isSafeInteger(Number(version));
  if (!(create || update)) throw Error("Specify --create or --if-version VERSION.");
  const body = await receive(socket, size, "\n");
  return documents.write(task, name, body, create ? undefined : Number(version), thread);
}
