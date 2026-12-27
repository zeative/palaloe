import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";

/** What went wrong with the whole form, above its fields. */
export function FormAlert({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      className="bg-destructive-soft text-destructive flex items-start gap-2 rounded-lg px-3 py-2 text-sm"
    >
      <Icon
        icon="solar:danger-circle-linear"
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
    <Button type="submit" className="mt-1 w-full" isLoading={busy}>
      {children}
    </Button>
  );
}
