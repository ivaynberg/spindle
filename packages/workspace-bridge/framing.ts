import type { Readable } from "node:stream";
import { StringDecoder } from "node:string_decoder";

// One JSON request per connection. Git waits for acknowledgement before sending binary data.
export function readRequest(socket: Readable, dispatch: (line: string) => void) {
  const decoder = new StringDecoder("utf8");
  let line = "";
  function incomplete() {
    // The bridge allows half-open sockets so completed requests can still reply.
    socket.destroy();
  }
  function read(chunk: Buffer) {
    line += decoder.write(chunk);
    if (line.length > 8192) return socket.destroy();
    if (!chunk.includes("\n")) return;
    socket.off("data", read);
    socket.off("end", incomplete);
    socket.pause();
    dispatch(line + decoder.end());
  }
  socket.once("end", incomplete);
  socket.on("data", read);
}
