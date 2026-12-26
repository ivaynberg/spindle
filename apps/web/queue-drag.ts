import type { PointerEvent } from "react";

// Keep the DOM order stable until drop so pointer capture survives scrolling.
export function dragFollowup(event: PointerEvent, index: number, drop: (to: number) => void) {
  if (!event.isPrimary || event.button !== 0) return;
  const grip = event.currentTarget as HTMLElement;
  const list = grip.closest("ol");
  if (!list) return;
  event.preventDefault();
  grip.setPointerCapture(event.pointerId);
  const rows = Array.from(list.children);
  const source = rows[index];
  source.classList.add("dragging");
  let y = event.clientY,
    frame = 0,
    target = index;
  function mark() {
    if (!list || !grip.isConnected) {
      stop();
      return;
    }
    const bounds = list.getBoundingClientRect();
    if (y < bounds.top + 22) list.scrollTop -= 5;
    if (y > bounds.bottom - 22) list.scrollTop += 5;
    target = rows.filter((row) => {
      const box = row.getBoundingClientRect();
      return row !== source && y > box.top + box.height / 2;
    }).length;
    rows.forEach((row, i) => {
      row.classList.toggle("before", i === target && target < index);
      row.classList.toggle("after", i === target && target > index);
    });
    frame = requestAnimationFrame(mark);
  }
  function stop() {
    cancelAnimationFrame(frame);
    for (const row of rows) row.classList.remove("dragging", "before", "after");
    grip.onpointerup = grip.onlostpointercapture = grip.onpointermove = null;
    document.removeEventListener("keydown", cancelDrag);
  }
  function cancelDrag(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      stop();
    }
  }
  document.addEventListener("keydown", cancelDrag);
  grip.onpointermove = (e) => {
    y = e.clientY;
  };
  grip.onlostpointercapture = stop;
  grip.onpointerup = (e) => {
    y = e.clientY;
    cancelAnimationFrame(frame);
    mark();
    stop();
    if (target !== index) drop(target);
  };
  mark();
}
