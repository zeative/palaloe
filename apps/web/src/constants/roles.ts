import type { TRole } from "@palaloe/contracts";

/** What each role is called and drawn as. */
export const ROLE_META: Record<
  TRole,
  { label: string; icon: string; can: string }
> = {
  OWNER: {
    label: "Owner",
    icon: "lucide:crown",
    can: "Everything, including who is on the team",
  },
  ADMIN: {
    label: "Admin",
    icon: "lucide:shield",
    can: "The inbox, campaigns, AI and settings",
  },
};
