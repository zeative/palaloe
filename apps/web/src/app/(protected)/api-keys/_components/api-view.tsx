"use client";

import {
  API_FEATURES,
  LEVELS,
  OPEN_BASE,
  type TApiAccess,
  type TApiFeature,
  type TApiKey,
  type TNewApiKey,
} from "@palaloe/contracts";
import { useState, useSyncExternalStore } from "react";
import { AddButton } from "@/components/add-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyValue } from "@/components/copy";
import { ErrorState } from "@/components/error-state";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { OutLink } from "@/components/out-link";
import { Page, Section } from "@/components/page";
import { DOCS } from "@/components/service";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { FEATURE_META, LEVEL_LABEL } from "@/constants/features";
import { t, tx } from "@/i18n";
import { useApiKeyActions, useApiKeys } from "@/services/developers";
import { useMay } from "@/stores/auth";
import { cn } from "@/utils/classname";

const never = () => () => undefined;
/** Where this install is opened now, when it does not know its own address. */
const useOrigin = () =>
  useSyncExternalStore(
    never,
    () => window.location.origin,
    () => "",
  );

/** Keys for the company's own systems, and where they knock. */
export function ApiView() {
  const { data, isError, refetch } = useApiKeys();
  const { remove } = useApiKeyActions();
  const [isAdding, setIsAdding] = useState(false);
  const [removing, setRemoving] = useState<TApiKey | null>(null);
  const here = useOrigin();
  const origin = data?.address ?? here;
  const keys = data?.keys;
  return (
    <Page
      narrow
      actions={
        keys?.length ? (
          <AddButton onClick={() => setIsAdding(true)}>
            {t("New key")}
          </AddButton>
        ) : null
      }
    >
      <Section
        id="address"
        title={t("Address")}
        action={<OutLink href={`${DOCS}/api.md`}>{t("Guide")}</OutLink>}
        bodyClassName="gap-3"
      >
        <CopyValue label="API" value={`${origin}${OPEN_BASE}`} />
        <CopyValue
          label={t("OpenAPI file")}
          value={`${origin}${OPEN_BASE}/openapi.json`}
        />
      </Section>
      <Section id="keys" title={t("Keys")}>
        {isError && !data ? (
          <ErrorState
            title={t("Couldn't load them")}
            onRetry={() => void refetch()}
          />
        ) : !keys ? (
          <Skeleton className="h-12 w-full" />
        ) : keys.length === 0 ? (
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => setIsAdding(true)}
          >
            <Icon icon="solar:add-linear" aria-hidden />
            {t("New key")}
          </Button>
        ) : (
          <ul className="-my-1.5 flex flex-col">
            {keys.map((one) => (
              <Row
                key={one.id}
                apiKey={one}
                onRemove={() => setRemoving(one)}
              />
            ))}
          </ul>
        )}
      </Section>
      {isAdding ? <NewKey onClose={() => setIsAdding(false)} /> : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("Delete the key {name}?", { name: removing?.name })}
        description={t("Whatever uses it is shut out at once.")}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, { onSettled: () => setRemoving(null) });
        }}
      />
    </Page>
  );
}

function Row({ apiKey, onRemove }: { apiKey: TApiKey; onRemove: () => void }) {
  const { name, hint, access, usedAt } = apiKey;
  return (
    <li className="group/row flex min-h-14 items-center gap-3 py-1.5">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{name}</span>
        <span className="text-subtle-foreground flex gap-2 text-xs">
          <span className="font-mono">••••{hint}</span>
          {usedAt ? (
            <span>{tx("Used {time}", { time: <Time value={usedAt} /> })}</span>
          ) : (
            <span>{t("Never used")}</span>
          )}
        </span>
      </span>
      <Access access={access} />
      <RowMenu label={t("More for {name}", { name })}>
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onSelect={onRemove}
        >
          <Icon
            icon="solar:trash-bin-minimalistic-linear"
            className="size-4"
            aria-hidden
          />
          {t("Delete")}
        </DropdownMenuItem>
      </RowMenu>
    </li>
  );
}

/** Dark is to change, light is to look at, as with a role. */
const Access = ({ access }: { access: TApiAccess }) => (
  <ul className="flex shrink-0 gap-1">
    {API_FEATURES.map((feature) => {
      const { label, icon } = FEATURE_META()[feature];
      const level = access[feature];
      const text = `${label}: ${LEVEL_LABEL()[level]}`;
      return (
        <li
          key={feature}
          title={text}
          className={cn(
            "grid size-5.5 place-items-center rounded-md",
            level === "edit"
              ? "bg-foreground text-background"
              : level === "view"
                ? "bg-muted text-muted-foreground"
                : "text-subtle-foreground/35",
          )}
        >
          <Icon icon={icon} className="size-3.5" aria-hidden />
          <span className="sr-only">{text}</span>
        </li>
      );
    })}
  </ul>
);

function NewKey({ onClose }: { onClose: () => void }) {
  const may = useMay();
  const { add } = useApiKeyActions();
  const [name, setName] = useState("");
  const [access, setAccess] = useState<TApiAccess>({
    contacts: may("contacts") ? "view" : "none",
    deals: "none",
    tasks: "none",
    inbox: "none",
  });
  const [made, setMade] = useState<TNewApiKey | null>(null);
  // Nobody gives a key more than they have.
  const levelsOf = (feature: TApiFeature) =>
    LEVELS.filter((level) => level === "none" || may(feature, level)).map(
      (value) => ({ value, label: LEVEL_LABEL()[value] }),
    );
  return (
    <Dialog open onOpenChange={(open) => !open && !add.isPending && onClose()}>
      <DialogContent
        className="max-w-md"
        aria-describedby={undefined}
        // It is seen once: a slip outside must not lose it.
        onInteractOutside={(event) => made && event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{made ? made.name : t("New key")}</DialogTitle>
        </DialogHeader>
        {made ? (
          <div className="flex min-w-0 flex-col gap-4">
            <CopyValue label={t("Shown only now")} value={made.key} />
            <DialogFooter>
              <Button size="sm" onClick={onClose}>
                {t("Done")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              add.mutate({ name: name.trim(), access }, { onSuccess: setMade });
            }}
          >
            <Field id="key-name" label={t("Name")}>
              <Input
                id="key-name"
                value={name}
                maxLength={60}
                autoComplete="off"
                autoFocus
                placeholder={t("Webshop")}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <ul className="flex flex-col gap-2">
              {API_FEATURES.map((feature) => (
                <li
                  key={feature}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      icon={FEATURE_META()[feature].icon}
                      className="text-muted-foreground size-4"
                      aria-hidden
                    />
                    {FEATURE_META()[feature].label}
                  </span>
                  <Segmented
                    label={FEATURE_META()[feature].label}
                    options={levelsOf(feature)}
                    value={access[feature]}
                    onChange={(level) =>
                      setAccess((now) => ({ ...now, [feature]: level }))
                    }
                  />
                </li>
              ))}
            </ul>
            {add.error ? (
              <p role="alert" className="text-destructive text-xs">
                {add.error.message}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="submit"
                size="sm"
                isLoading={add.isPending}
                disabled={
                  !name.trim() ||
                  API_FEATURES.every((feature) => access[feature] === "none")
                }
              >
                {t("Make the key")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
