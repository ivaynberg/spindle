// Only handle document navigations. All assets and data stay network-only.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.mode !== "navigate" ||
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !/^\/(?:index\.html|(?:thread|delivery|task)\/[^/]+)?$/.test(url.pathname)
  )
    return;
  event.respondWith(fetch(request).catch(disconnected));
});

function disconnected() {
  const nonce = crypto.randomUUID();
  const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Spindle · Disconnected</title>
<style>
:root{color-scheme:light dark;font:14px/1.55 system-ui;color:light-dark(#242534,#edf0f7);background:light-dark(#f6f6fa,#14151b)}
body{display:grid;place-items:center;margin:0;min-height:100dvh}
main{margin:16px;padding:28px;max-width:360px;border-radius:16px;background:light-dark(white,#191a20);box-shadow:0 8px 40px #15142914}
b{display:inline-grid;place-items:center;background:#c026d3;color:white;border-radius:10px;width:44px;height:44px;font-size:22px}
h1{font-size:19px;margin-bottom:6px}
p{margin:0 0 18px}
code{white-space:nowrap}
button{cursor:pointer;font:inherit;border:0;padding:7px 16px;border-radius:8px;background:#7043c1;color:white;font-weight:600;text-decoration:none}
button:hover{background:#59339f}
</style>
<main><b aria-hidden="true">S</b><h1>Can’t connect to Spindle</h1>
<p>Open Terminal on this Mac and run <code>spindle serve</code>. Keep the new launch link handy, then retry.</p>
<p role="status"></p><button>Retry</button></main>
<script nonce="${nonce}">
const retry = document.querySelector("button");
const statusLine = document.querySelector("[role=status]");
retry.onclick = async () => {
  retry.disabled = true;
  statusLine.textContent = "Connecting…";
  try {
    const response = await fetch("/index.html", {method:"HEAD",cache:"no-store",signal:AbortSignal.timeout(5000)});
    if (response.ok) return location.reload();
  } catch {}
  statusLine.textContent = "Still disconnected. Check that the server is running.";
  retry.disabled = false;
  retry.focus();
};
</script></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'none'; connect-src 'self'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'`,
    },
  });
}
