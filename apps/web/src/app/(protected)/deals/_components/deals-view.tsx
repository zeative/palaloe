"use client";

import type { TDeal, TDealStatus } from "@palaloe/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AddButton } from "@/components/add-button";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import {
  FilterMenu,
  Filters,
  FilterTabs,
  SearchField,
} from "@/components/filters";
import { Icon } from "@/components/icon";
import { ContactAvatar } from "@/components/inbox/contact-avatar";
import { useTeam } from "@/components/inbox/handler";
import { OpenRow, SkeletonRows } from "@/components/list";
import { Page } from "@/components/page";
import { AddDealDialog, Amount, LostDialog } from "@/components/records/deals";
import { Person } from "@/components/records/person-picker";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSettled } from "@/hooks/use-settled";
import { inWords, t } from "@/i18n";
import { useDealActions, useDealBoard, useDeals } from "@/services/deals";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { nf } from "@/utils/format";
import { Board } from "./board";

const STATES = inWords((): { value: TDealStatus; label: string }[] => [
  { value: "open", label: t("Open|a deal, not won or lost yet") },
  { value: "won", label: t("Won") },
  { value: "lost", label: t("Lost") },
]);

/** What is for sale: open ones on a board, the ones that are over in a list. */
export function DealsView() {
  const router = useRouter();
  const params = useSearchParams();
  const may = useMay();
  const team = useTeam();
  const status =
    STATES().find(({ value }) => value === params.get("show"))?.value ?? "open";
  const [text, setText] = useState("");
  const [who, setWho] = useState("");
  const [adding, setAdding] = useState<{ stageId?: string } | null>(null);
  const [losing, setLosing] = useState<TDeal | null>(null);
  const { change } = useDealActions();
  const search = useSettled(text.trim());
  const query = { ...(search ? { search } : {}), ...(who ? { who } : {}) };
  const board = useDealBoard(query, status === "open");
  const isFiltered = search !== "" || who !== "";
  const { data } = board;
  const isEmpty =
    status === "open" &&
    !isFiltered &&
    data?.columns.every(({ count }) => count === 0);

  return (
    <Page
      busy={board.isFetching && !board.isLoading}
      className="min-h-0"
      actions={
        <>
          {may("labels", "edit") ? (
            <Button
              asChild
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              title={t("Stages and currency")}
            >
              <Link href="/deal-stages" aria-label={t("Stages and currency")}>
                <Icon icon="solar:settings-linear" aria-hidden />
              </Link>
            </Button>
          ) : null}
          <AddButton onClick={() => setAdding({})}>{t("New deal")}</AddButton>
        </>
      }
      toolbar={
        <>
          <SearchField
            value={text}
            onChange={setText}
            placeholder={t("Search deals")}
            label={t("Search deals")}
          />
          <Filters>
            {team.length > 1 ? (
              <FilterMenu
                label={t("Owner")}
                value={who}
                onChange={setWho}
                options={team.map(({ id, fullName }) => ({
                  value: id,
                  label: fullName,
                }))}
              />
            ) : null}
            <FilterTabs
              label={t("Which")}
              value={status}
              onChange={(next) =>
                router.replace(
                  next === "open" ? "/deals" : `/deals?show=${next}`,
                )
              }
              options={STATES()}
            />
          </Filters>
        </>
      }
    >
      {status !== "open" ? (
        <Over key={status} status={status} {...query} />
      ) : board.isError && !data ? (
        <ErrorState
          title={t("Couldn't load the deals")}
          onRetry={() => void board.refetch()}
        />
      ) : isEmpty ? (
        <EmptyState
          icon={<Icon icon="solar:hand-money-bold-duotone" aria-hidden />}
          title={t("No open deals")}
          action={{ label: t("New deal"), onClick: () => setAdding({}) }}
        />
      ) : (
        <Board
          board={data}
          query={query}
          onAdd={(stageId) => setAdding({ stageId })}
          onLost={setLosing}
        />
      )}
      <AddDealDialog initial={adding} onClose={() => setAdding(null)} />
      <LostDialog
        deal={losing}
        onClose={() => setLosing(null)}
        onLost={(changes) => change.mutate(changes)}
      />
    </Page>
  );
}

/** The ones that are won, or lost, the latest first. */
function Over({
  status,
  search,
  who,
}: {
  status: "won" | "lost";
  search?: string;
  who?: string;
}) {
  const router = useRouter();
  const { data, isLoading, isError, refetch, ...more } = useDeals({
    status,
    ...(search ? { search } : {}),
    ...(who ? { who } : {}),
  });
  const deals = data?.pages.flatMap(({ entries }) => entries) ?? [];
  const [first] = data?.pages ?? [];
  if (isError && !data)
    return (
      <ErrorState
        title={t("Couldn't load the deals")}
        onRetry={() => void refetch()}
      />
    );
  if (!isLoading && deals.length === 0)
    return (
      <EmptyState
        icon={
          <Icon
            icon={
              status === "won"
                ? "solar:cup-star-bold-duotone"
                : "solar:close-circle-bold-duotone"
            }
            aria-hidden
          />
        }
        title={
          search || who
            ? t("No deals match")
            : status === "won"
              ? t("Nothing won yet")
              : t("Nothing lost")
        }
      />
    );
  return (
    <>
      <Table flush>
        <TableHeader className="max-md:hidden">
          <TableRow className="hover:bg-transparent">
            <TableHead>{t("Deal")}</TableHead>
            <TableHead>{t("Contact")}</TableHead>
            <TableHead className="text-right">{t("Amount")}</TableHead>
            {status === "lost" ? <TableHead>{t("Why")}</TableHead> : null}
            <TableHead>{t("Owner")}</TableHead>
            <TableHead>{status === "won" ? t("Won") : t("Lost")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <SkeletonRows
              rows={8}
              widths={["w-44", "w-32", "w-20", "w-24", "w-14"]}
            />
          ) : (
            deals.map((deal) => (
              <OpenRow
                key={deal.id}
                label={t("Open {name}", { name: deal.name })}
                onOpen={() => router.push(`/deals/${deal.id}`)}
              >
                <TableCell className="max-w-72 max-md:w-full max-md:max-w-0 max-md:py-2.5">
                  <span className="block truncate font-medium max-md:text-base">
                    {deal.name}
                  </span>
                  <span className="text-muted-foreground truncate text-xs md:hidden">
                    {[deal.contact?.name, deal.lostReason]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </TableCell>
                <TableCell className="max-w-48 max-md:hidden">
                  {deal.contact ? (
                    <span className="flex min-w-0 items-center gap-2">
                      <ContactAvatar
                        name={deal.contact.name}
                        src={deal.contact.avatarUrl}
                        size={20}
                      />
                      <span className="truncate">{deal.contact.name}</span>
                    </span>
                  ) : (
                    <span className="text-subtle-foreground">
                      {deal.company?.name ?? "—"}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <Amount value={deal.amount} />
                </TableCell>
                {status === "lost" ? (
                  <TableCell className="text-muted-foreground max-w-56 truncate max-md:hidden">
                    {deal.lostReason ?? "—"}
                  </TableCell>
                ) : null}
                <TableCell className="max-md:hidden">
                  <Person id={deal.ownerId} />
                </TableCell>
                <TableCell className="text-muted-foreground max-md:hidden">
                  <Time value={deal.closedAt} />
                </TableCell>
              </OpenRow>
            ))
          )}
        </TableBody>
      </Table>
      <div
        className={cn(
          "text-muted-foreground flex items-center justify-between gap-3 px-(--gutter) py-2.5 text-xs tabular-nums",
          isLoading && "invisible",
        )}
      >
        <span>
          {nf.format(first?.count ?? 0)} ·{" "}
          <Amount
            value={first?.amount ?? 0}
            className="text-foreground font-medium"
          />
        </span>
        {more.hasNextPage ? (
          <Button
            variant="ghost"
            size="xs"
            isLoading={more.isFetchingNextPage}
            onClick={() => void more.fetchNextPage()}
          >
            {t("Show more")}
          </Button>
        ) : null}
      </div>
    </>
  );
}
