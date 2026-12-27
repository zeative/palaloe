"use client";

import Link from "next/link";
import { Icon } from "@/components/icon";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useCanEdit } from "@/stores/auth";

/** Makes another one of what the page lists. On a phone a round plus. */
export function AddButton({
  children,
  href,
  ...props
}: Omit<ButtonProps, "asChild" | "size" | "className" | "children"> & {
  /** Read out where it is only a plus. */
  children: string;
  href?: string;
}) {
  const canEdit = useCanEdit();
  if (!canEdit) return null;
  const inside = (
    <>
      <Icon icon="solar:add-linear" className="max-md:size-6" aria-hidden />
      <span className="max-md:sr-only">{children}</span>
    </>
  );
  return (
    <Button
      size="sm"
      className="max-md:size-10 max-md:p-0"
      asChild={!!href}
      {...props}
    >
      {href ? <Link href={href}>{inside}</Link> : inside}
    </Button>
  );
}
