import { project } from "@spindle/conversation";
import { TranscriptView } from "@spindle/conversation-view";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

function render(text: string, done = true) {
  const events: Parameters<typeof project>[0] = [
    { position: 1, activity: { kind: "user", text: "**literal**" } },
    { position: 2, activity: { kind: "delta", text } },
  ];
  if (done) events.push({ position: 3, activity: { kind: "done", summary: "ok" } });
  return renderToStaticMarkup(
    <TranscriptView {...project(events)} online agent="Agent" canRestore restore={() => {}} />,
  );
}

test("render Markdown in streaming and completed replies while keeping prompts literal", () => {
  for (const done of [false, true]) {
    const html = render(
      "## Result\n\n- **ready**\n\n```ts\nconst x = '<tag>';\n```\n\n| A |\n|---|\n| 1 |",
      done,
    );
    expect(html).toContain("**literal**");
    expect(html).toContain("<h2>Result</h2>");
    expect(html).toContain("<li><strong>ready</strong></li>");
    expect(html).toContain("<pre><code");
    expect(html).toContain("&lt;tag&gt;");
    expect(html).toContain("<table>");
  }
});

test("keep agent HTML inert and prevent automatic external loads", () => {
  const html = render(
    "<script>alert(1)</script>\n\n![pixel](https://example.org/image) [bad](javascript:alert) [docs](https://example.org)",
  );
  expect(html).not.toMatch(/<script|<img|javascript:|href=""/);
  expect(html).toContain('href="https://example.org"');
});

test("question alerts suppress completion and automatic turns retain the sibling announcement", () => {
  const events: Parameters<typeof project>[0] = [
    {
      position: 1,
      activity: {
        kind: "sibling",
        label: "Reply",
        messageId: "m",
        sender: "a",
        recipient: "b",
        senderTitle: "API",
        text: "Use orderId",
        atMs: 100,
      },
    },
    { position: 2, activity: { kind: "user", questionTurn: true, text: "Internal continuation" } },
    { position: 3, activity: { kind: "done", summary: "done" } },
  ];
  const html = renderToStaticMarkup(
    <TranscriptView
      {...project(events)}
      online
      agent="Agent"
      canRestore
      restore={() => {}}
      questionAlert="Circular wait blocked"
    />,
  );
  expect(html).toContain("Reply from API. Use orderId");
  expect(html).toContain("Circular wait blocked");
  expect(html).not.toContain("Reply complete");
  expect(html).not.toContain("Internal continuation");
});
