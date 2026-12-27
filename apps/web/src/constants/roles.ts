import type { TRole } from "@palaloe/contracts";

/** What each role is called and drawn as. */
export const ROLE_META: Record<
  TRole,
  { label: string; icon: string; can: string }
> = {
  OWNER: {
    label: "Owner",
    icon: "solar:crown-minimalistic-linear",
    can: "Everything, including who is on the team",
  },
  ADMIN: {
    label: "Admin",
    icon: "solar:shield-linear",
    can: "The inbox, campaigns, AI and settings",
  },
};
