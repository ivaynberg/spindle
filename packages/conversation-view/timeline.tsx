import { ChevronDown, ChevronUp } from "lucide-react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PromptPicker } from "./prompt-picker";
import { markIndex, type Prompt } from "./prompts";

type Article = RefObject<HTMLElement | null>;
function useVisibleTurns(article: Article) {
  const [range, setRange] = useState({ first: 0, last: 0, capacity: 2, end: true });
  useEffect(() => {
    const el = article.current;
    if (!el) return;
    const nodes = el.getElementsByClassName("user");
    function at(y: number) {
      let lo = 0,
        hi = nodes.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (nodes[mid].getBoundingClientRect().top <= y) lo = mid + 1;
        else hi = mid;
      }
      return Math.max(0, lo - 1);
    }
    function measure() {
      if (!el?.clientHeight) return;
      const { top, bottom } = el.getBoundingClientRect();
      const first = at(top + 25),
        last = at(bottom - 1);
      const end = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      const capacity = Math.floor(Math.max(64, el.clientHeight - 236) / 5) + 1;
      setRange((old) =>
        old.first === first && old.last === last && old.capacity === capacity && old.end === end
          ? old
          : { first, last, end, capacity },
      );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    el.addEventListener("scroll", measure);
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [article]);
  return range;
}

export function Timeline({ article, prompts }: { article: Article; prompts: Prompt[] }) {
  const [active, preview] = useState<number | null>(null);
  const [failed, fail] = useState<number>();
  const retry = useRef<HTMLButtonElement>(null);
  const count = prompts.length;
  const { first, last, end, capacity } = useVisibleTurns(article);
  // Near the bottom multiple jumps can share the same clamped scroll position.
  const [anchor, setAnchor] = useState<{ index: number; top: number }>();
  useLayoutEffect(() => {
    const el = article.current;
    if (!el || !anchor) return;
    function clear() {
      if (el?.scrollTop !== anchor?.top) setAnchor(undefined);
    }
    el.addEventListener("scroll", clear);
    return () => el.removeEventListener("scroll", clear);
  }, [article, anchor]);
  const current = Math.min(count - 1, anchor?.index ?? (end ? count - 1 : first));
  const marks = Math.min(count, capacity);
  const mark = (i: number) => markIndex(i, count, marks);
  const item = active === null ? undefined : prompts[active];
  useLayoutEffect(() => {
    if (failed !== undefined) retry.current?.focus();
  }, [failed]);
  function jump(id: number) {
    preview(null);
    const el = article.current;
    const target = el?.querySelector<HTMLElement>(`[data-prompt="${id}"]`);
    if (!el || !target) {
      fail(id);
      retry.current?.focus();
      return;
    }
    fail(undefined);
    target.focus({ preventScroll: true });
    el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - 24;
    setAnchor({ index: prompts.findIndex((p) => p.id === id), top: el.scrollTop });
  }
  function pointer(e: React.MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.min(
      count - 1,
      Math.max(0, Math.round(((e.clientY - rect.top - 4) * (count - 1)) / (rect.height - 8))),
    );
  }
  return (
    <>
      <PromptPicker prompts={prompts} jump={jump} />
      <div
        className="prompt-rail"
        style={{ height: Math.min(8 * (count - 1), 5 * (capacity - 1)) }}
      >
        <button
          type="button"
          className="previous"
          aria-label="Previous turn"
          title="Previous turn"
          disabled={!current}
          onClick={() => jump(prompts[current - 1].id)}
        >
          <ChevronUp />
        </button>
        <button
          type="button"
          className="prompt-strip"
          aria-label={`Jump to message: ${(item ?? prompts[current])?.text}`}
          onMouseMove={(e) => {
            if (!e.buttons) preview(pointer(e));
          }}
          onMouseLeave={() => preview(null)}
          onMouseDown={(e) => e.preventDefault()}
          onBlur={() => preview(null)}
          onFocus={() => preview(current)}
          onClick={(e) => jump((e.detail ? prompts[pointer(e)] : (item ?? prompts[current])).id)}
          onKeyDown={(e) => {
            const base = active ?? current;
            const next: Record<string, number> = {
              ArrowDown: base + 1,
              ArrowUp: base - 1,
              Home: 0,
              End: count - 1,
            };
            if (e.key === "Escape" && item) {
              e.preventDefault();
              preview(null);
            }
            if (Object.hasOwn(next, e.key)) {
              e.preventDefault();
              preview(Math.max(0, Math.min(count - 1, next[e.key])));
            }
          }}
        >
          {Array.from({ length: marks }, (_, i) => {
            const distance = active === null ? Infinity : Math.abs(mark(active) - i);
            const top = (i * 100) / (marks - 1);
            return (
              <span
                key={top}
                data-visible={i >= mark(first) && i <= mark(last)}
                data-active={distance === 0}
                style={{
                  top: `calc(4px + (100% - 8px) * ${top / 100})`,
                  transform: `scaleX(${[1, 0.667, 0.417][distance] ?? 0.333})`,
                }}
              />
            );
          })}
        </button>
        <button
          type="button"
          className="next"
          aria-label="Next turn"
          title="Next turn"
          disabled={current >= count - 1}
          onClick={() => jump(prompts[current + 1].id)}
        >
          <ChevronDown />
        </button>
        {item && active !== null && (
          <div className="prompt-preview" style={{ top: `${(active * 100) / (count - 1)}%` }}>
            <b>{item.text}</b>
            {item.reply && <div>{item.reply}</div>}
          </div>
        )}
      </div>
      {failed !== undefined && (
        <div role="alert" className="prompt-error">
          Couldn’t locate that prompt.{" "}
          <button type="button" ref={retry} onClick={() => jump(failed)}>
            Retry
          </button>
          <button
            type="button"
            onClick={() => {
              fail(undefined);
              article.current?.focus();
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </>
  );
}
