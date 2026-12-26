import type { Thread } from "@spindle/api-contracts";

export function TaskBadge({ value }: { value?: string }) {
  const [color, label] = value?.split(":") ?? [];
  const valid = label && /^(teal|violet|blue|berry|ochre|green|brick|slate)$/.test(color);
  return (
    <b
      aria-hidden="true"
      className="task-badge"
      data-color={valid ? color : "slate"}
      data-label={valid ? label : "…"}
    />
  );
}
export function threadIdentity(t: Thread) {
  const description = [t.taskTitle, t.taskBadge?.split(":").reverse().join(", ")]
    .filter(Boolean)
    .join(" · ");
  return {
    "aria-label": t.title,
    "aria-description": description,
    title: t.title === t.taskTitle ? description : `${t.title} · ${description}`,
    className: "identified-thread",
  };
}
