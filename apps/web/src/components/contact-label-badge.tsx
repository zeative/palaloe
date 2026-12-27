import { cn } from "@/utils/classname";

export type ContactLabel =
  | "NEW_LEAD"
  | "IN_CONTACT"
  | "CALL_BOOKED"
  | "CALL_FINISHED"
  | "CALL_CANCELED"
  | "WON"
  | "LOST";

/** Blue is new, amber is under way, green went well, and red did not. */
const LABELS: Record<ContactLabel, { label: string; dot: string }> = {
  NEW_LEAD: { label: "New lead", dot: "bg-info" },
  IN_CONTACT: { label: "In contact", dot: "bg-warning" },
  CALL_BOOKED: { label: "Call booked", dot: "bg-warning" },
  CALL_FINISHED: { label: "Call finished", dot: "bg-warning" },
  CALL_CANCELED: { label: "Call canceled", dot: "bg-subtle-foreground" },
  WON: { label: "Won", dot: "bg-success" },
  LOST: { label: "Lost", dot: "bg-destructive" },
};

const isKnown = (label: string): label is ContactLabel => label in LABELS;

/** "CALL_BOOKED" → "Call booked"; a label this build does not know is shown as is. */
export const contactLabelName = (label: string) =>
  isKnown(label) ? LABELS[label].label : label;

/** Where a contact is in the sales cycle. */
export function ContactLabelBadge({
  label,
  className,
}: {
  label: ContactLabel | string;
  className?: string;
}) {
  return (
    <span className={cn("flex w-fit items-center gap-2 text-sm", className)}>
      <span
        aria-hidden
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          isKnown(label) ? LABELS[label].dot : "bg-subtle-foreground",
        )}
      />
      {contactLabelName(label)}
    </span>
  );
}
