// Adapted from shadcn/ui's New York Button. See LICENSE.md.
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-[filter] disabled:opacity-50 disabled:cursor-default",
  {
    variants: {
      variant: {
        default: "bg-[var(--action)] text-white enabled:hover:brightness-110",
        ghost: "enabled:hover:bg-[var(--hover)]",
        outline:
          "border border-solid border-[var(--line)] bg-[var(--bg)] enabled:hover:bg-[var(--hover)]",
      },
      size: { default: "h-9 px-3", icon: "size-8" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return (
    <button
      type={type}
      data-slot="button"
      className={buttonVariants({ className, variant, size })}
      {...props}
    />
  );
}
