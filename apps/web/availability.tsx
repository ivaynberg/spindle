import { Button } from "@spindle/ui-primitives";
import { useIsMutating } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { type Connection, exchange, queryClient } from "./client";
import "./availability.css";

function assets(doc: Document) {
  return [...doc.querySelectorAll('script[type="module"][src],link[rel="stylesheet"]')]
    .map((node) => node.getAttribute("src") ?? node.getAttribute("href"))
    .filter((path): path is string => Boolean(path?.startsWith("/assets/")));
}

// Compare the content-hashed entry points, including CSS-only rebuilds.
async function changed(lifetime: AbortSignal) {
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(5000)]);
  const response = await fetch("/index.html", { cache: "no-store", signal });
  if (!response.ok) return false;
  const next = assets(new DOMParser().parseFromString(await response.text(), "text/html"));
  if (!next.length || next.join() === assets(document).join()) return false;
  // A build may still be publishing files. Don't offer a partial update.
  const checks = await Promise.all(
    next.map((path) => fetch(path, { method: "HEAD", cache: "no-store", signal })),
  );
  return checks.every((check) => check.ok);
}

function Update() {
  const [ready, setReady] = useState(false);
  const [later, defer] = useState(false);
  const [warning, warn] = useState("");
  const [checking, setChecking] = useState(false);
  const pending = useRef<AbortController>(undefined);
  const busy = useIsMutating() > 0;
  useEffect(() => {
    let current: AbortController | undefined;
    async function check() {
      if (document.hidden || current) return;
      current = new AbortController();
      try {
        setReady(await changed(current.signal));
      } catch {
        /* A disconnected server is handled by the connection notice. */
      } finally {
        current = undefined;
      }
    }
    void check();
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      current?.abort();
      pending.current?.abort();
    };
  }, []);
  if (!ready) return null;
  async function reload() {
    if (checking || busy) return;
    const route = location.href;
    const controller = new AbortController();
    pending.current = controller;
    setChecking(true);
    const available = await changed(controller.signal).catch(() => false);
    if (controller.signal.aborted) return;
    setChecking(false);
    if (location.href !== route || document.hidden || document.querySelector("dialog[open]"))
      return;
    if (!available) {
      warn("Update unavailable. Try again in a moment.");
      return;
    }
    if (queryClient.isMutating()) return;
    // Text in the main composer is already saved per thread in sessionStorage.
    if (
      document.querySelector("[data-block-reload]") ||
      Array.from(
        document.querySelectorAll<HTMLTextAreaElement>("textarea:not([data-saved-draft])"),
      ).some((field) => field.value)
    ) {
      warn("Finish other edits or remove unsent attachments before reloading.");
      return;
    }
    location.reload();
  }
  return (
    <div className="availability">
      {!later && (
        <span role="status">
          {warning || "Spindle update ready. Your message draft will stay here."}
        </span>
      )}
      <Button
        variant="ghost"
        disabled={checking}
        onClick={() => {
          defer(!later);
          warn("");
          if (!later) document.querySelector<HTMLTextAreaElement>("[data-saved-draft]")?.focus();
        }}
      >
        {later ? "Update available" : "Later"}
      </Button>
      {!later && (
        <Button disabled={busy} aria-disabled={checking} onClick={reload}>
          {checking ? "Checking…" : "Reload"}
        </Button>
      )}
    </div>
  );
}

function SignIn({ retry }: { retry: () => void }) {
  const [error, fail] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="availability">
      <span role="alert">
        Open the new terminal link in another tab of this browser, or paste it here.
      </span>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const field = event.currentTarget.elements.namedItem("launch") as HTMLInputElement;
          const value = field.value.trim();
          field.value = "";
          setBusy(true);
          try {
            const url = new URL(value);
            if (url.origin !== location.origin || url.pathname !== "/" || !url.hash) throw Error();
            await exchange(url.hash.slice(1));
            retry();
          } catch {
            fail(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          name="launch"
          type="password"
          autoComplete="off"
          required
          aria-label="Launch link"
          placeholder="Launch link"
        />
        <Button disabled={busy} type="submit">
          Sign in
        </Button>
      </form>
      {error && <span role="alert">Check the link and use it only once.</span>}
    </div>
  );
}

export function Availability({ connection, retry }: { connection: Connection; retry: () => void }) {
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (connection !== "offline") {
      setDelayed(false);
      return;
    }
    const timer = setTimeout(() => setDelayed(true), 1500);
    return () => clearTimeout(timer);
  }, [connection]);
  if (connection === "expired") return <SignIn retry={retry} />;
  if (connection === "online") return <Update />;
  return delayed ? (
    <div className="availability">
      <span role="status">
        Can’t connect. Run <code>spindle serve</code> in Terminal on this Mac.
      </span>
      <Button onClick={retry}>Retry</Button>
    </div>
  ) : null;
}
