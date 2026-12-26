import { useLayoutEffect, useRef } from "react";
export function usePopup(expanded: boolean) {
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = popup.current;
    const field = list?.parentElement;
    if (!expanded || !field || !list) return;
    const fit = () => {
      list.style.setProperty(
        "--available",
        `${Math.max(0, field.getBoundingClientRect().top - 14)}px`,
      );
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(field);
    for (let next = field.nextElementSibling; next; next = next.nextElementSibling)
      observer.observe(next);
    window.addEventListener("resize", fit);
    window.addEventListener("scroll", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
      window.removeEventListener("scroll", fit);
    };
  }, [expanded]);
  return popup;
}
