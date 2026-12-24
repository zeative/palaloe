import { Icon } from "@iconify/react";
import { Badge } from "@/components/ui/badge";

export type ContactLabel =
  | "NEW_LEAD"
  | "IN_CONTACT"
  | "CALL_BOOKED"
  | "CALL_FINISHED"
  | "CALL_CANCELED"
  | "WON"
  | "LOST";

const LABELS: Record<
  ContactLabel,
  {
    label: string;
    icon: string;
    variant: React.ComponentProps<typeof Badge>["variant"];
  }
> = {
  NEW_LEAD: { label: "New lead", icon: "lucide:user-plus", variant: "info" },
  IN_CONTACT: {
    label: "In contact",
    icon: "lucide:message-square",
    variant: "warning",
  },
  CALL_BOOKED: {
    label: "Call booked",
    icon: "lucide:calendar",
    variant: "info",
  },
  CALL_FINISHED: {
    label: "Call finished",
    icon: "lucide:phone",
    variant: "success",
  },
  CALL_CANCELED: {
    label: "Call canceled",
    icon: "lucide:phone-off",
    variant: "secondary",
  },
  WON: { label: "Won", icon: "lucide:trophy", variant: "success" },
  LOST: { label: "Lost", icon: "lucide:user-minus", variant: "danger" },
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
  const known = isKnown(label) ? LABELS[label] : null;
  return (
    <Badge variant={known?.variant ?? "secondary"} className={className}>
      <Icon icon={known?.icon ?? "lucide:tag"} aria-hidden />
      {contactLabelName(label)}
    </Badge>
  );
}
