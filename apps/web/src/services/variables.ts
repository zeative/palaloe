import {
  type TDealPage,
  type TFieldValue,
  type TOwnVariable,
  type TOwnVariablesRequest,
  type TVariableValues,
  apiUrl,
  fillIn,
  firstName,
  formatWhatsappNumber,
  mentions,
  momentValues,
  variableKey,
} from "@palaloe/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTeam } from "@/components/inbox/handler";
import { language, t } from "@/i18n";
import type { TChat } from "@/services/inbox";
import { useAuth, useMay } from "@/stores/auth";
import { useSite } from "@/stores/site";
import { request } from "@/utils/api";
import { money } from "@/utils/format";
import { useChannels } from "./channels";
import { useAllFields } from "./fields";
import { useDealStages } from "./deals";
import { useStage } from "./labels";

const { crm } = apiUrl;
const KEY = ["variables"];

/** What the shop wrote down itself: its bank account, its address. */
export const useOwnVariables = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => request<TOwnVariable[]>("get", crm.variables),
    staleTime: 60_000,
  });

export function useSaveVariables() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: TOwnVariablesRequest) =>
      request<TOwnVariable[]>("put", crm.variables, data),
    onSuccess: (saved) => client.setQueryData(KEY, saved),
  });
}

const said = (value: TFieldValue | undefined) =>
  value === undefined
    ? ""
    : typeof value === "boolean"
      ? value
        ? t("Yes")
        : t("No")
      : String(value);

/** A text with what is known of this chat in it, for whoever writes there to send. */
export function useFill({ contact, channelId }: TChat) {
  const { user } = useAuth();
  const { name: shop } = useSite();
  const may = useMay();
  const team = useTeam();
  const stage = useStage(contact?.stageId);
  const dealStages = useDealStages();
  const { data: accounts = [] } = useChannels();
  const { data: fields = [] } = useAllFields();
  const { data: own = [] } = useOwnVariables();

  return async (text: string): Promise<string> => {
    if (!text.includes("{")) return text;
    // Only asked for where it is named, by a word of ours or a field of the deals.
    const ofDeals = fields.filter(({ subject }) => subject === "deal");
    const asksDeal =
      contact &&
      may("deals") &&
      (mentions(text, ["deal", "deal_amount", "deal_stage"]) ||
        ofDeals.some(({ name }) =>
          text.toLowerCase().includes(name.toLowerCase()),
        ));
    const deals = asksDeal
      ? await request<TDealPage>(
          "get",
          `${crm.deals}?contactId=${contact.id}&status=open`,
        ).catch(() => null)
      : null;
    const deal = deals?.entries[0];
    const currency = deal
      ? await request<{ currency: string }>("get", crm.dealSettings).catch(
          () => null,
        )
      : null;
    const nameOf = (id: string | null | undefined) =>
      team.find((one) => one.id === id)?.fullName;

    const known: TVariableValues = {
      name: firstName(contact?.name),
      full_name: contact?.name,
      phone: contact?.noWhatsapp
        ? formatWhatsappNumber(contact.noWhatsapp)
        : "",
      email: contact?.email,
      username:
        contact?.instagramUsername ??
        contact?.tiktokUsername ??
        contact?.discordUsername ??
        contact?.threadsUsername,
      company: contact?.company?.name,
      stage: stage?.name,
      owner: nameOf(deal?.ownerId ?? contact?.ownerId),
      deal: deal?.name,
      deal_amount:
        deal?.amount != null && currency
          ? money(deal.amount, currency.currency).replace(/\s/g, " ")
          : "",
      deal_stage: dealStages.find(({ id }) => id === deal?.stageId)?.name,
      ...momentValues(
        new Date(),
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        language(),
      ),
      me: firstName(user.fullName),
      shop,
      account: accounts.find(({ id }) => id === channelId)?.name,
    };
    for (const { id, subject, name } of fields) {
      const values =
        subject === "contact"
          ? contact?.fields
          : subject === "deal"
            ? (deal?.fields ?? {})
            : undefined;
      const key = variableKey(name);
      if (values && !Object.hasOwn(known, key)) known[key] = said(values[id]);
    }
    const base = { ...known };
    for (const { name, text: words } of own) {
      known[variableKey(name)] = fillIn(words, base);
    }
    return fillIn(text, known);
  };
}
