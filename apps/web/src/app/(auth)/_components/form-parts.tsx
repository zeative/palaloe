import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";

/** What went wrong with the whole form, above its fields. */
export function FormAlert({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      className="bg-destructive-soft text-destructive flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm"
    >
      <Icon
        icon="lucide:circle-alert"
        className="mt-0.5 size-4 shrink-0"
        aria-hidden
      />
      <span>{children}</span>
    </div>
  );
}

export function SubmitButton({
  busy,
  children,
}: {
  busy: boolean;
  children: React.ReactNode;
}) {
  return (
    <Button type="submit" size="lg" className="w-full" disabled={busy}>
      {busy ? (
        <Icon
          icon="lucide:loader-2"
          className="size-4 animate-spin"
          aria-hidden
        />
      ) : null}
      {children}
    </Button>
  );
}
