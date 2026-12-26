import { Button } from "@spindle/ui-primitives";
import { FileText, Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { authorization } from "./client";
import "./attachments.css";

type FileInfo = { name: string; size: number };
type Item = { key: string; file: File; id?: string; error?: string; request: AbortController };
const image = /\.(png|jpe?g|webp|gif)$/i;
function Preview({ file, src }: { file: FileInfo; src?: string }) {
  const [url, set] = useState("");
  useEffect(() => {
    if (!image.test(file.name)) return;
    const controller = new AbortController();
    let object = "";
    async function load() {
      let blob: Blob;
      if (src) {
        const response = await fetch(src, { headers: authorization(), signal: controller.signal });
        if (!response.ok) return;
        blob = await response.blob();
      } else if (file instanceof File) blob = file;
      else return;
      if (!controller.signal.aborted) {
        object = URL.createObjectURL(blob);
        set(object);
      }
    }
    void load().catch(() => set(""));
    return () => {
      controller.abort();
      if (object) URL.revokeObjectURL(object);
    };
  }, [file, src]);
  return url ? <img alt="" src={url} onError={() => set("")} /> : <FileText />;
}
function Details({ file, status }: { file: FileInfo; status?: string }) {
  return (
    <span title={file.name}>
      <bdi>{file.name}</bdi>
      <small>
        {Math.ceil(file.size / 1024)} KB{status && ` · ${status}`}
      </small>
    </span>
  );
}
export function SentAttachments({
  files,
  thread,
}: {
  files: (FileInfo & { id: string })[];
  thread: string;
}) {
  return (
    <div className="attachments">
      {files.map((file) => (
        <div className="attachment" key={file.id}>
          <Preview file={file} src={`/api/attachments/${thread}/${file.id}`} />
          <Details file={file} />
        </div>
      ))}
    </div>
  );
}
export function useAttachments(thread?: string) {
  const base = `/api/uploads/${thread ?? "new"}`;
  const [items, set] = useState<Item[]>([]);
  const [warning, warn] = useState("");
  const firstRetry = useRef<HTMLButtonElement>(null);
  const failed = items.filter((item) => item.error);
  const picker = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const requests = useRef(new Set<AbortController>());
  useEffect(() => {
    const active = requests.current;
    return () => {
      for (const request of active) request.abort();
    };
  }, []);
  function release(item: Item) {
    item.request.abort();
    requests.current.delete(item.request);
  }
  function clear() {
    items.forEach(release);
    set([]);
    warn("");
  }
  async function upload(item: Item) {
    const { file, request } = item;
    requests.current.add(request);
    function update(change: Partial<Item>) {
      set((all) => all.map((f) => (f.request === request ? { ...f, ...change } : f)));
    }
    try {
      const result = await fetch(`${base}?name=${encodeURIComponent(file.name)}`, {
        method: "POST",
        body: file,
        headers: { ...authorization(), "Content-Type": "application/octet-stream" },
        signal: request.signal,
      });
      if (!result.ok) {
        update({ error: result.status === 400 ? "Invalid file" : "Upload failed" });
        return;
      }
      const { id } = await result.json();
      function discard() {
        void fetch(`${base}/${id}`, { method: "DELETE", headers: authorization() }).catch(() => {});
      }
      if (request.signal.aborted) {
        discard();
        return;
      }
      const timer = setTimeout(() => update({ id: undefined, error: "Expired" }), 29 * 60_000);
      request.signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          discard();
        },
        { once: true },
      );
      update({ id });
    } catch {
      if (!request.signal.aborted) update({ error: "Connection lost" });
    }
  }
  function select(files: File[]) {
    if (items.length + files.length > 8) {
      warn("Choose up to 8 files per message.");
      return;
    }
    if (files.some((f) => !f.size || f.size > 8 * 1024 ** 2)) {
      warn("Choose nonempty files up to 8 MB each.");
      return;
    }
    warn("");
    const added = files.map((file) => ({
      key: crypto.randomUUID(),
      file,
      request: new AbortController(),
    }));
    set((current) => current.concat(added));
    for (const item of added) void upload(item);
  }
  function retry(item: Item) {
    release(item);
    const next = { key: item.key, file: item.file, request: new AbortController() };
    set((all) => all.map((f) => (f === item ? next : f)));
    void upload(next);
    trigger.current?.focus();
  }
  return {
    clear,
    blocked: items.some((f) => !f.id),
    ids: items.map((f) => f.id ?? ""),
    expire() {
      set((all) => all.map((f) => ({ ...f, id: undefined, error: "Unavailable" })));
    },
    button: (busy: boolean) => (
      <>
        <input
          hidden
          multiple
          type="file"
          ref={picker}
          onChange={(e) => {
            select(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <Button
          variant="ghost"
          disabled={busy}
          aria-label="Attach"
          ref={trigger}
          onClick={() => picker.current?.click()}
        >
          <Paperclip />
          <span className="attach-label">Attach</span>
        </Button>
      </>
    ),
    tray: (busy: boolean) => (
      <div aria-live="polite">
        {warning && <p>{warning}</p>}
        {failed.length > 0 && (
          <p>
            {failed.length} {failed.length === 1 ? "upload" : "uploads"} failed.{" "}
            <button className="underline" type="button" onClick={() => firstRetry.current?.focus()}>
              Show failed upload
            </button>
          </p>
        )}
        {items.length > 0 && (
          <div className="attachments">
            {items.map((item) => (
              <div className="attachment" key={item.key} data-error={!!item.error}>
                <Preview file={item.file} />
                <Details
                  file={item.file}
                  status={item.error ?? (item.id ? "Ready" : "Uploading…")}
                />
                {item.error && (
                  <Button
                    ref={failed[0] === item ? firstRetry : undefined}
                    aria-label={`Retry ${item.file.name}`}
                    disabled={busy}
                    variant="ghost"
                    onClick={() => retry(item)}
                  >
                    Retry
                  </Button>
                )}
                <Button
                  disabled={busy}
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove ${item.file.name}`}
                  onClick={() => {
                    release(item);
                    set((all) => all.filter((f) => f !== item));
                    warn("");
                    trigger.current?.focus();
                  }}
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    ),
  };
}
