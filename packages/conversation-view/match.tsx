import { type ReactNode, useLayoutEffect, useRef } from "react";

export type Match = { position: number; match: string };

// Preserve Markdown rendering and event handlers. A phrase can span multiple
// text nodes, or contain markup that isn't visible in the rendered reply.
export function Matched({ match, children }: { match?: Match; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !match) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center" });
    if (!CSS.highlights) return;
    const body =
      el.querySelector(".reply,.sibling-body,.assignment-notice p,.user > span:last-child") ?? el;
    const start = body.textContent.indexOf(match.match);
    if (start < 0) return;
    const nodes = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const range = new Range();
    let offset = 0;
    for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
      const end = offset + (node.textContent?.length ?? 0);
      if (offset <= start && start < end) range.setStart(node, start - offset);
      if (start + match.match.length <= end) {
        range.setEnd(node, start + match.match.length - offset);
        CSS.highlights.set("history", new Highlight(range));
        const rect = range.getBoundingClientRect();
        const article = el.closest(".work-list") ?? el.closest("article");
        if (article)
          article.scrollTop +=
            rect.top - article.getBoundingClientRect().top - article.clientHeight / 2;
        break;
      }
      offset = end;
    }
    return () => {
      CSS.highlights.delete("history");
    };
  }, [match]);
  return match ? (
    <div className="history-match" tabIndex={-1} ref={ref}>
      {children}
    </div>
  ) : (
    children
  );
}
