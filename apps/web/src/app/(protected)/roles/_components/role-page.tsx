"use client";

import {
  EVERYWHERE,
  LEVELS,
  OWNER,
  type TAccess,
  type TFeature,
  type TLevel,
  type TRolePlaces,
  type TTeamRole,
  type TTeamRoleInUse,
  VIEW_ONLY,
  accessOf,
} from "@palaloe/contracts";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ChannelPicker } from "@/components/channel-picker";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ErrorState } from "@/components/error-state";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { RowMenu } from "@/components/list";
import { Page, Section } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FEATURE_GROUPS,
  FEATURE_META,
  LEVEL_LABEL,
  roleName,
} from "@/constants/features";
import { inWords, t, tn } from "@/i18n";
import { useChannels } from "@/services/channels";
import { useRoleActions, useRoles } from "@/services/roles";
import { CanEditProvider, useAuth } from "@/stores/auth";
import { ChatPlaces } from "./chat-places";
import { DiscordPlaces } from "./discord-places";

const BACK = inWords(() => ({ href: "/roles", label: t("Roles") }));
/** What a new one begins as: someone who answers customers. */
const START = "AGENT";

/** One role: its name, and how much of each part it opens. */
export function RolePage({ id, from }: { id: string | null; from?: string }) {
  const { user } = useAuth();
  const { data: roles, isError, refetch } = useRoles();
  const find = (wanted: string | undefined) =>
    roles?.find((role) => role.id === wanted);
  const role = id ? find(id) : null;

  if (!roles || role === undefined)
    return (
      <Page title={id ? t("Role") : t("New role")} back={BACK()} narrow>
        {isError || roles ? (
          <ErrorState
            title={roles ? t("This role is gone") : t("Couldn't load the role")}
            onRetry={() => void refetch()}
          />
        ) : (
          <div className="flex flex-col gap-3 px-(--gutter) pt-6" aria-busy>
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        )}
      </Page>
    );
  const copied = id ? undefined : find(from);
  const start = copied ?? find(START);
  return (
    // The team may be someone else's to run. What a role is, is the owner's.
    <CanEditProvider value={user.role === OWNER && id !== OWNER}>
      <RoleForm
        key={id ?? `new ${from}`}
        role={role}
        start={{
          name: copied ? `${copied.name} 2` : "",
          access: start?.access ?? accessOf("", null),
          channels: copied?.channels ?? EVERYWHERE.channels,
          closed: copied?.closed ?? EVERYWHERE.closed,
        }}
        savedAs={id ?? copied?.id}
        isOwner={user.role === OWNER}
      />
    </CanEditProvider>
  );
}

const isSame = (a: TAccess, b: TAccess) =>
  JSON.stringify(accessOf("", a)) === JSON.stringify(accessOf("", b));

const isSamePlace = (a: TRolePlaces, b: TRolePlaces) => {
  const all = ({ channels, closed }: TRolePlaces) =>
    JSON.stringify([channels?.toSorted() ?? null, closed.toSorted()]);
  return all(a) === all(b);
};

/** Which accounts someone with it works in, and what in those is not theirs. */
function Places({
  value,
  savedAs,
  onChange,
  disabled,
}: {
  value: TRolePlaces;
  /** The role that has them like this, or had when it was copied. */
  savedAs: string | undefined;
  onChange: (value: TRolePlaces) => void;
  disabled: boolean;
}) {
  const { data: accounts = [] } = useChannels();
  const { channels, closed } = value;
  const open = accounts.filter(
    ({ id, sample }) => !sample && (channels?.includes(id) ?? true),
  );
  const places = {
    closed: new Set(closed),
    disabled,
    onTurn: (id: string) =>
      onChange({
        ...value,
        closed: closed.includes(id)
          ? closed.filter((one) => one !== id)
          : [...closed, id],
      }),
  };
  return (
    <Section title={t("Channels")}>
      <div className="flex flex-col gap-3">
        <ChannelPicker
          value={channels}
          onChange={(next) => onChange({ ...value, channels: next })}
          disabled={disabled}
        />
        {open.map((account) =>
          account.type === "DISCORD" ? (
            <DiscordPlaces key={account.id} account={account} {...places} />
          ) : (
            <ChatPlaces
              key={account.id}
              account={account}
              role={savedAs}
              {...places}
            />
          ),
        )}
      </div>
    </Section>
  );
}

function RoleForm({
  role,
  start,
  savedAs,
  isOwner,
}: {
  role: TTeamRoleInUse | null;
  start: Pick<TTeamRole, "name" | "access"> & TRolePlaces;
  savedAs: string | undefined;
  isOwner: boolean;
}) {
  const router = useRouter();
  const { add, update, remove } = useRoleActions();
  const saved = role ?? start;
  const [name, setName] = useState(saved.name);
  const [access, setAccess] = useState(saved.access);
  const savedPlaces = { channels: saved.channels, closed: saved.closed };
  const [places, setPlaces] = useState<TRolePlaces>(savedPlaces);
  const [asking, setAsking] = useState(false);
  const isFixed = !isOwner || role?.id === OWNER;
  const isDirty =
    name.trim() !== saved.name ||
    !isSame(access, saved.access) ||
    !isSamePlace(places, savedPlaces);
  const failed = role ? update.error : add.error;
  const nameError = failed?.errors.find(({ field }) => field === "name");

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (places.channels?.length === 0) {
      toast.error(t("Choose at least one channel"));
      return;
    }
    const onError = (error: { message: string; errors: unknown[] }) => {
      if (error.errors.length === 0) toast.error(error.message);
    };
    if (role)
      update.mutate(
        { id: role.id, name: name.trim(), access, ...places },
        { onSuccess: () => toast.success(t("Saved")), onError },
      );
    else
      add.mutate(
        { name: name.trim(), access, ...places },
        { onSuccess: ({ id }) => router.replace(`/roles/${id}`), onError },
      );
  };

  return (
    <form onSubmit={save} noValidate className="contents">
      <Page
        narrow
        back={BACK()}
        title={role ? roleName(role.id, role.name) : t("New role")}
        meta={
          role && role.people > 0 ? (
            <span className="text-subtle-foreground shrink-0 text-sm">
              {tn(role.people, "{n} person", "{n} people")}
            </span>
          ) : null
        }
        actions={
          !isOwner ? null : role ? (
            <CanEditProvider value>
              <RowMenu label={t("More actions")}>
                <DropdownMenuItem
                  onSelect={() => router.push(`/roles/new?from=${role.id}`)}
                >
                  <Icon
                    icon="solar:copy-linear"
                    className="size-4"
                    aria-hidden
                  />
                  {t("Duplicate")}
                </DropdownMenuItem>
                {role.id === OWNER ? null : (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={role.people > 0}
                      className="text-destructive focus:text-destructive"
                      onSelect={() => setAsking(true)}
                    >
                      <Icon
                        icon="solar:trash-bin-minimalistic-linear"
                        className="size-4"
                        aria-hidden
                      />
                      {t("Delete")}
                    </DropdownMenuItem>
                  </>
                )}
              </RowMenu>
            </CanEditProvider>
          ) : (
            <Button type="submit" size="sm" isLoading={add.isPending}>
              {t("Create")}
            </Button>
          )
        }
      >
        {isFixed ? null : (
          <Section title={t("Name")}>
            <Field
              id="role-name"
              label={t("Name")}
              hideLabel
              error={nameError?.message}
            >
              <Input
                id="role-name"
                value={name}
                maxLength={40}
                autoComplete="off"
                autoFocus={!role}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
          </Section>
        )}
        {role?.id === OWNER ? null : (
          <Places
            value={places}
            savedAs={savedAs}
            onChange={setPlaces}
            disabled={isFixed}
          />
        )}
        {FEATURE_GROUPS().map((group) => (
          <Section key={group.name} title={group.name}>
            <ul className="-my-1.5 flex flex-col">
              {group.features.map((feature) => (
                <FeatureRow
                  key={feature}
                  feature={feature}
                  level={access[feature]}
                  disabled={isFixed}
                  onChange={(level) =>
                    setAccess((now) => ({ ...now, [feature]: level }))
                  }
                />
              ))}
            </ul>
          </Section>
        ))}
        {role ? (
          <SaveBar
            show={isDirty}
            saving={update.isPending}
            onDiscard={() => {
              setName(saved.name);
              setAccess(saved.access);
              setPlaces(savedPlaces);
              update.reset();
            }}
          />
        ) : null}
      </Page>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("Delete {name}?", { name: role?.name })}
        confirmLabel={t("Delete")}
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() => {
          if (!role) return;
          remove.mutate(role.id, {
            onSuccess: () => router.push("/roles"),
            onError: ({ message }) => toast.error(message),
          });
        }}
      />
    </form>
  );
}

const optionsFor = (feature: TFeature) =>
  LEVELS.filter(
    (level) => level !== "edit" || !VIEW_ONLY.includes(feature),
  ).map((value) => ({ value, label: LEVEL_LABEL()[value] }));

function FeatureRow({
  feature,
  level,
  disabled,
  onChange,
}: {
  feature: TFeature;
  level: TLevel;
  disabled: boolean;
  onChange: (level: TLevel) => void;
}) {
  const { label, icon } = FEATURE_META()[feature];
  return (
    <li className="flex min-h-12 items-center gap-3 py-1.5">
      <Icon
        icon={icon}
        className={
          level === "none"
            ? "text-subtle-foreground/50 size-[1.125rem] shrink-0"
            : "size-[1.125rem] shrink-0"
        }
        aria-hidden
      />
      <span
        className={
          level === "none"
            ? "text-muted-foreground min-w-0 flex-1 text-sm"
            : "min-w-0 flex-1 text-sm"
        }
      >
        {label}
      </span>
      {disabled ? (
        <span className="text-muted-foreground text-sm">
          {LEVEL_LABEL()[level]}
        </span>
      ) : (
        <Segmented
          label={label}
          options={optionsFor(feature)}
          value={level}
          onChange={onChange}
        />
      )}
    </li>
  );
}
