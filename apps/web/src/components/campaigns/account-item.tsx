import { AccountTag } from "@/components/account-tag";
import { Icon } from "@/components/icon";
import { SelectItem } from "@/components/ui/select";
import { logoOf } from "@/constants/platforms";
import { besideLogo } from "@/utils/account-tags";

/** An account to send from: a number through Meta looks unlike one by QR code. */
export const AccountItem = ({
  account,
}: {
  account: {
    id: string;
    name: string;
    type: string;
    externalChannelId: string;
  };
}) => (
  <SelectItem value={account.id}>
    <span className="flex min-w-0 items-center gap-2">
      <Icon icon={logoOf(account)} className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{besideLogo(account.name)}</span>
      <AccountTag accountId={account.id} />
    </span>
  </SelectItem>
);
