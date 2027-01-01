"use client";

import {
  AUTOMATION_TRIGGERS,
  COMMENT_MESSAGE_MAX,
  COMMENT_REPLY_MAX,
  CRM_TEXT_MAX,
  FOLLOWS,
  NOTIFY_MAX,
  TASK_TITLE_MAX,
  TRIGGER_TAKES,
  type TActionType,
  type TAutomationAction,
  type TAutomationCondition,
  type TConditionField,
  type TContactRef,
  type TPost,
  type TVariable,
  isViaPhone,
  variableName,
} from "@palaloe/contracts";
import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useTeam } from "@/components/inbox/handler";
import { Pills, StagePicker, StagePills, TagPicker } from "@/components/labels";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ContactPicker } from "@/components/records/record-picker";
import { VariableMenu } from "@/components/variables";
import { logoOf } from "@/constants/platforms";
import { language, t } from "@/i18n";
import { useAutomationActions, usePosts } from "@/services/automations";
import { isOffered, useAddedChannels, useChannels } from "@/services/channels";
import { useDealStages } from "@/services/deals";
import { useContact } from "@/services/contacts";
import { useStages } from "@/services/labels";
import { useWays } from "@/services/ways";
import { besideLogo } from "@/utils/account-tags";
import { cn } from "@/utils/classname";
import {
  ACTIONS,
  AccountName,
  CONDITIONS,
  DAYS,
  DealStageBadge,
  FOLLOW_LABEL,
  PostPicture,
  type TDraft,
  TRIGGERS,
  Told,
  inDays,
  zoneHere,
} from "./parts";

type TOf<F extends TConditionField> = Extract<
  TAutomationCondition,
  { field: F }
>;

/** When, if, then: three parts of one sentence, from top to bottom. */
export function AutomationEditor({
  id,
  draft: initial,
  posts: kept,
  people: told,
  onClose,
}: {
  id?: string;
  draft: TDraft;
  /** The ones it names now, which may be older than the latest. */
  posts: TPost[];
  /** Whoever it tells now. */
  people: TContactRef[];
  onClose: () => void;
}) {
  const [{ trigger, conditions, actions }, setDraft] = useState<TDraft>(() => ({
    trigger: initial.trigger,
    conditions: initial.conditions,
    actions: initial.actions,
  }));
  const [seen, setSeen] = useState(kept);
  const [people, setPeople] = useState(told);
  const { save } = useAutomationActions();
  const stages = useStages();
  const dealStages = useDealStages();
  const team = useTeam();
  const takes = TRIGGER_TAKES[trigger];
  const added = useAddedChannels();

  const pick = (next: TDraft["trigger"]) =>
    setDraft((now) => ({
      trigger: next,
      // What does not go with it any more is left behind.
      conditions: now.conditions.filter(({ field }) =>
        TRIGGER_TAKES[next].conditions.includes(field),
      ),
      actions: now.actions.filter(({ type }) =>
        TRIGGER_TAKES[next].actions.includes(type),
      ),
    }));
  const setConditions = (next: TAutomationCondition[]) =>
    setDraft((now) => ({ ...now, conditions: next }));
  const setActions = (next: TAutomationAction[]) =>
    setDraft((now) => ({ ...now, actions: next }));

  const newCondition = (field: TConditionField): TAutomationCondition =>
    field === "hours"
      ? {
          field,
          is: true,
          from: "09:00",
          to: "17:00",
          days: [1, 2, 3, 4, 5],
          zone: zoneHere(),
        }
      : ({ field, is: true, values: [] } as TAutomationCondition);
  const newAction = (type: TActionType): TAutomationAction =>
    type === "message" || type === "comment"
      ? { type, text: "" }
      : type === "notify"
        ? { type, to: [], text: "" }
        : type === "stage"
          ? { type, stageId: stages[0]?.id ?? "" }
          : type === "deal"
            ? { type, stageId: dealStages[0]?.id ?? "" }
            : type === "task"
              ? { type, title: "", days: 1, userId: null }
              : type === "assign"
                ? { type, userId: team[0]?.id ?? "" }
                : type === "hand"
                  ? { type, to: "TEAM" }
                  : { type, tags: [] };

  // "Tag added, if the stage is Lost" is a sentence, but seldom the one they mean.
  const asks = (field: TConditionField) =>
    conditions.some((one) => one.field === field && one.is);
  const meant =
    trigger === "tag" && asks("stage") && !asks("tag")
      ? "stage"
      : trigger === "stage" && asks("tag") && !asks("stage")
        ? "tag"
        : null;

  const isWhole =
    actions.length > 0 &&
    conditions.every((one) =>
      one.field === "hours" ? one.days.length > 0 : one.values.length > 0,
    ) &&
    actions.every((one) =>
      one.type === "notify"
        ? one.to.length > 0 && one.text.trim() !== ""
        : "text" in one
          ? one.text.trim() !== ""
          : "title" in one
            ? one.title.trim() !== ""
            : "tags" in one
              ? one.tags.length > 0
              : true,
    );
  const isChanged =
    JSON.stringify({ trigger, conditions, actions }) !==
    JSON.stringify({
      trigger: initial.trigger,
      conditions: initial.conditions,
      actions: initial.actions,
    });

  return (
    <Sheet open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <SheetContent
        tall
        aria-describedby={undefined}
        // A slip outside must not cost what was filled in.
        onInteractOutside={(event) => isChanged && event.preventDefault()}
        className="flex w-full flex-col gap-0 p-0 sm:max-w-lg"
      >
        <header className="flex h-12 shrink-0 items-center border-b px-5 max-md:h-14">
          <SheetTitle className="text-sm">
            {id ? t("Automation") : t("New automation")}
          </SheetTitle>
        </header>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(
              { id, automation: { trigger, conditions, actions } },
              { onSuccess: onClose },
            );
          }}
        >
          <div className="custom-scrollbar flex flex-1 flex-col gap-7 overflow-y-auto px-5 py-5">
            <Part name={t("When|what starts an automation")}>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {AUTOMATION_TRIGGERS.map((one) => (
                  <button
                    key={one}
                    type="button"
                    aria-pressed={one === trigger}
                    onClick={() => pick(one)}
                    className={cn(
                      "focus-visible:ring-ring/50 flex h-10 items-center gap-2 rounded-lg border px-2.5 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
                      one === trigger
                        ? "border-foreground bg-accent font-medium"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                    )}
                  >
                    <Icon
                      icon={TRIGGERS()[one].icon}
                      className="size-4 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">{TRIGGERS()[one].label}</span>
                  </button>
                ))}
              </div>
            </Part>

            <Part name={t("If|its conditions")}>
              {conditions.map((one, i) => {
                const look = CONDITIONS()[one.field];
                const change = (next: TAutomationCondition) =>
                  setConditions(conditions.with(i, next));
                return (
                  <Block
                    key={one.field}
                    icon={look.icon}
                    label={look.label}
                    side={
                      <button
                        type="button"
                        aria-label={t("{name} {word}: switch", {
                          name: look.label,
                          word: one.is ? look.is : look.not,
                        })}
                        onClick={() => change({ ...one, is: !one.is })}
                        className={cn(
                          "tap touch:px-2.5 touch:py-0.5 touch:text-sm hover:bg-accent focus-visible:ring-ring/50 rounded-md border px-1.5 text-xs leading-5 focus-visible:ring-2 focus-visible:outline-none",
                          one.is ? "text-muted-foreground" : "font-medium",
                        )}
                      >
                        {one.is ? look.is : look.not}
                      </button>
                    }
                    onRemove={() =>
                      setConditions(conditions.filter((_, at) => at !== i))
                    }
                  >
                    {one.field === "words" ? (
                      <Words
                        value={one.values}
                        onChange={(values) => change({ ...one, values })}
                      />
                    ) : one.field === "post" ? (
                      <Posts
                        value={one.values}
                        seen={seen}
                        onSeen={setSeen}
                        onChange={(values) => change({ ...one, values })}
                      />
                    ) : one.field === "account" ? (
                      <Accounts
                        onlyComments={trigger === "comment"}
                        value={one.values}
                        onChange={(values) => change({ ...one, values })}
                      />
                    ) : one.field === "stage" ? (
                      <StagePills
                        value={one.values}
                        onChange={(values) => change({ ...one, values })}
                      />
                    ) : one.field === "tag" ? (
                      <TagPicker
                        value={one.values}
                        onChange={(values) => change({ ...one, values })}
                      />
                    ) : one.field === "deal-stage" ? (
                      <Pills
                        label={t("Deal stages")}
                        value={one.values}
                        onChange={(values) => change({ ...one, values })}
                        options={dealStages.map(({ id }) => ({
                          value: id,
                          label: <DealStageBadge id={id} />,
                        }))}
                      />
                    ) : one.field === "follows" ? (
                      <Pills
                        label={t("Who follows whom")}
                        value={one.values}
                        onChange={(values) => change({ ...one, values })}
                        options={FOLLOWS.map((who) => ({
                          value: who,
                          label: FOLLOW_LABEL()[who],
                        }))}
                      />
                    ) : (
                      <Hours value={one} onChange={change} />
                    )}
                  </Block>
                );
              })}
              <Add
                label={t("Condition")}
                looks={CONDITIONS()}
                options={takes.conditions.filter(
                  (field) =>
                    !conditions.some((one) => one.field === field) &&
                    (field !== "follows" || added.includes("instagram")),
                )}
                onPick={(field) =>
                  setConditions([...conditions, newCondition(field)])
                }
              />
              {meant ? (
                <p
                  role="status"
                  className="bg-warning-soft flex items-center gap-3 rounded-lg py-2 pr-2 pl-3 text-xs"
                >
                  <span className="min-w-0 flex-1">
                    {meant === "stage"
                      ? t(
                          "Runs when a tag is added, not when the stage changes.",
                        )
                      : t(
                          "Runs when the stage changes, not when a tag is added.",
                        )}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => pick(meant)}
                  >
                    {t("Use {name}", { name: TRIGGERS()[meant].label })}
                  </Button>
                </p>
              ) : null}
            </Part>

            <Part name={t("Then|what it does")}>
              {actions.map((one, i) => {
                const look = ACTIONS()[one.type];
                const change = (next: TAutomationAction) =>
                  setActions(actions.with(i, next));
                return (
                  <Block
                    key={one.type}
                    icon={look.icon}
                    label={look.label}
                    onRemove={() =>
                      setActions(actions.filter((_, at) => at !== i))
                    }
                  >
                    {one.type === "message" ? (
                      <Message
                        value={one.text}
                        max={
                          trigger === "comment"
                            ? COMMENT_MESSAGE_MAX
                            : CRM_TEXT_MAX
                        }
                        onChange={(text) => change({ ...one, text })}
                        toCommenters={trigger === "comment"}
                      />
                    ) : one.type === "notify" ? (
                      <Notify
                        value={one}
                        people={people}
                        onPerson={(person) =>
                          setPeople((now) => [...now, person])
                        }
                        onChange={change}
                      />
                    ) : one.type === "comment" ? (
                      <Input
                        aria-label={look.label}
                        value={one.text}
                        maxLength={COMMENT_REPLY_MAX}
                        placeholder={t("Check your DMs 💌")}
                        onChange={(event) =>
                          change({ ...one, text: event.target.value })
                        }
                      />
                    ) : one.type === "stage" ? (
                      <StagePicker
                        boxed
                        label={look.label}
                        value={one.stageId || null}
                        onChange={(stageId) => change({ ...one, stageId })}
                      />
                    ) : one.type === "tag" || one.type === "untag" ? (
                      <TagPicker
                        value={one.tags}
                        onChange={(tags) => change({ ...one, tags })}
                      />
                    ) : one.type === "assign" ? (
                      <Select
                        value={one.userId}
                        onValueChange={(userId) => change({ ...one, userId })}
                      >
                        <SelectTrigger aria-label={look.label}>
                          <SelectValue placeholder={t("Pick someone")} />
                        </SelectTrigger>
                        <SelectContent>
                          {team.map((person) => (
                            <SelectItem key={person.id} value={person.id}>
                              {person.fullName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : one.type === "deal" ? (
                      <Select
                        value={one.stageId}
                        onValueChange={(stageId) => change({ ...one, stageId })}
                      >
                        <SelectTrigger aria-label={t("Deal stage")}>
                          <SelectValue placeholder={t("Pick a stage")} />
                        </SelectTrigger>
                        <SelectContent>
                          {dealStages.map(({ id }) => (
                            <SelectItem key={id} value={id}>
                              <DealStageBadge id={id} />
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : one.type === "task" ? (
                      <Task value={one} onChange={change} />
                    ) : (
                      <Segmented
                        label={look.label}
                        value={one.to}
                        onChange={(to) => change({ ...one, to })}
                        options={[
                          { value: "TEAM", label: t("The team") },
                          { value: "AI", label: t("The AI") },
                        ]}
                      />
                    )}
                  </Block>
                );
              })}
              <Add
                label={t("Action")}
                looks={ACTIONS()}
                options={takes.actions.filter(
                  (type) => !actions.some((one) => one.type === type),
                )}
                onPick={(type) => setActions([...actions, newAction(type)])}
              />
            </Part>
          </div>
          <footer className="flex shrink-0 items-center gap-3 border-t px-5 py-3 max-md:flex-col max-md:items-stretch max-md:gap-2">
            <p
              role="alert"
              className="text-destructive min-w-0 flex-1 text-xs text-pretty max-md:empty:hidden"
            >
              {save.error?.message}
            </p>
            <Button
              type="submit"
              size="sm"
              className="max-md:h-11"
              isLoading={save.isPending}
              disabled={!isWhole || (!!id && !isChanged)}
            >
              {id ? t("Save") : t("Turn on")}
            </Button>
          </footer>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function Part({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-display text-[0.9375rem] font-bold">{name}</h3>
      {children}
    </section>
  );
}

/** A condition or an action, with what it needs to know. */
function Block({
  icon,
  label,
  side,
  onRemove,
  children,
}: {
  icon: string;
  label: string;
  side?: React.ReactNode;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border p-3">
      <div className="touch:h-9 touch:-my-1 flex h-5 items-center gap-2 text-sm">
        <Icon
          icon={icon}
          className="text-muted-foreground size-4 shrink-0"
          aria-hidden
        />
        <span className="font-medium">{label}</span>
        {side}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t("Remove: {name}", { name: label })}
          onClick={onRemove}
          className="text-subtle-foreground -mr-1 ml-auto"
        >
          <Icon icon="solar:close-linear" aria-hidden />
        </Button>
      </div>
      {children}
    </div>
  );
}

function Add<T extends string>({
  label,
  looks,
  options,
  onPick,
}: {
  label: string;
  looks: Record<T, { icon: string; label: string }>;
  options: T[];
  onPick: (one: T) => void;
}) {
  if (options.length === 0) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground -ml-2 w-fit"
        >
          <Icon icon="solar:add-linear" aria-hidden />
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        {options.map((one) => (
          <DropdownMenuItem key={one} onSelect={() => onPick(one)}>
            <Icon
              icon={looks[one].icon}
              className="text-muted-foreground size-4"
              aria-hidden
            />
            {looks[one].label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// --- What each of them needs to know -----------------------------------------------

function Words({
  value,
  onChange,
}: {
  value: string[];
  onChange: (words: string[]) => void;
}) {
  const [text, setText] = useState("");
  const add = (typed: string) => {
    const words = typed
      .split(",")
      .map((word) => word.trim().toLowerCase().slice(0, 40))
      .filter(Boolean);
    if (words.length > 0)
      onChange([...new Set([...value, ...words])].slice(0, 20));
    setText("");
  };
  return (
    <div className="border-input focus-within:border-subtle-foreground focus-within:ring-ring/8 touch:min-h-11 touch:gap-1.5 flex min-h-9 flex-wrap items-center gap-1 rounded-md border px-2 py-1 transition-[border-color,box-shadow] focus-within:ring-3">
      {value.map((word) => (
        <span
          key={word}
          className="bg-muted inline-flex items-center gap-1 rounded-2xl rounded-bl-md py-0.5 pr-1 pl-2.5 text-sm"
        >
          {word}
          <button
            type="button"
            aria-label={t("Remove {name}", { name: word })}
            onClick={() => onChange(value.filter((one) => one !== word))}
            className="text-subtle-foreground hover:text-foreground focus-visible:ring-ring/50 touch:size-8 grid size-4 place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
          >
            <Icon
              icon="solar:close-linear"
              className="touch:size-3.5 size-2.5"
              aria-hidden
            />
          </button>
        </span>
      ))}
      <input
        value={text}
        aria-label={t("Words")}
        placeholder={value.length > 0 ? "" : "price, order, 🔥"}
        onChange={(event) =>
          event.target.value.includes(",")
            ? add(event.target.value)
            : setText(event.target.value)
        }
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add(text);
          } else if (event.key === "Backspace" && !text && value.length > 0)
            onChange(value.slice(0, -1));
        }}
        onBlur={() => add(text)}
        className="placeholder:text-subtle-foreground touch:h-9 h-6 min-w-20 flex-1 bg-transparent px-1 text-sm outline-none"
      />
    </div>
  );
}

/** Where comments come from: only these can be read. */
const hasComments = ({ type }: { type: string }) =>
  type === "INSTAGRAM" || type === "FACEBOOK" || type === "TIKTOK";
const useCommentAccounts = () =>
  (useChannels().data ?? []).filter(
    (account) => hasComments(account) && isOffered(account),
  );

function Accounts({
  onlyComments,
  value,
  onChange,
}: {
  onlyComments: boolean;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const accounts = (useChannels().data ?? []).filter(
    (account) =>
      isOffered(account, value.includes(account.id)) &&
      (!onlyComments || hasComments(account)),
  );
  if (accounts.length === 0)
    return (
      <p className="text-muted-foreground text-sm">
        {t("No account connected yet")}
      </p>
    );
  return (
    <Pills
      label={t("Accounts")}
      value={value}
      onChange={onChange}
      options={accounts.map(({ id }) => ({
        value: id,
        label: <AccountName id={id} />,
      }))}
    />
  );
}

function Posts({
  value,
  seen,
  onSeen,
  onChange,
}: {
  value: TOf<"post">["values"];
  seen: TPost[];
  onSeen: (posts: TPost[]) => void;
  onChange: (posts: TOf<"post">["values"]) => void;
}) {
  const accounts = useCommentAccounts();
  const [at, setAt] = useState(value[0]?.channelId ?? accounts[0]?.id);
  const channelId = at ?? accounts[0]?.id;
  const { data = [], isLoading, error } = usePosts(channelId);
  const isPicked = (post: TPost) =>
    value.some(
      ({ id, channelId: of }) => id === post.id && of === post.channelId,
    );
  // One that was picked before may not be among the latest any more.
  const older = seen.filter(
    (post) =>
      post.channelId === channelId &&
      isPicked(post) &&
      !data.some(({ id }) => id === post.id),
  );
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {accounts.length > 1 ? (
        <Segmented
          label={t("Account")}
          value={channelId ?? ""}
          onChange={setAt}
          options={accounts.map((account) => ({
            value: account.id,
            label: account.name,
            icon: logoOf(account),
          }))}
        />
      ) : null}
      <div className="custom-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1">
        {[...older, ...data].map((post) => (
          <button
            key={post.id}
            type="button"
            aria-pressed={isPicked(post)}
            aria-label={post.caption || t("Post")}
            onClick={() => {
              onSeen([...seen.filter(({ id }) => id !== post.id), post]);
              onChange(
                isPicked(post)
                  ? value.filter(({ id }) => id !== post.id)
                  : [...value, { channelId: post.channelId, id: post.id }],
              );
            }}
            className={cn(
              "focus-visible:ring-ring/50 relative shrink-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none",
              isPicked(post) && "ring-foreground ring-2 ring-offset-1",
            )}
          >
            <PostPicture post={post} className="touch:size-20 size-16" />
            {isPicked(post) ? (
              <Icon
                icon="solar:check-circle-bold"
                className="bg-background absolute top-1 right-1 size-4 rounded-full"
                aria-hidden
              />
            ) : null}
          </button>
        ))}
        {isLoading
          ? [0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="size-16 shrink-0 rounded-lg" />
            ))
          : null}
      </div>
      {error ? (
        <p className="text-destructive text-xs">{error.message}</p>
      ) : null}
    </div>
  );
}

function Hours({
  value,
  onChange,
}: {
  value: TOf<"hours">;
  onChange: (hours: TOf<"hours">) => void;
}) {
  const time = (name: "from" | "to") => (
    <Input
      type="time"
      aria-label={name === "from" ? t("From") : t("To")}
      value={value[name]}
      onChange={(event) =>
        event.target.value && onChange({ ...value, [name]: event.target.value })
      }
      className="w-28 tabular-nums"
    />
  );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-1.5">
        {time("from")}
        <span className="text-subtle-foreground">–</span>
        {time("to")}
      </div>
      <div className="flex gap-0.5" role="group" aria-label={t("Days")}>
        {DAYS().map(([day, name]) => {
          const isOn = value.days.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={isOn}
              aria-label={name}
              onClick={() =>
                onChange({
                  ...value,
                  days: isOn
                    ? value.days.filter((one) => one !== day)
                    : [...value.days, day],
                })
              }
              className={cn(
                "focus-visible:ring-ring/50 grid size-7 place-items-center rounded-full text-xs focus-visible:ring-2 focus-visible:outline-none",
                isOn
                  ? "bg-foreground text-background font-medium"
                  : "text-muted-foreground hover:bg-accent",
              )}
            >
              {name[0]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Message({
  value,
  max,
  onChange,
  toCommenters = false,
  placeholder = t("Hi {name}! It's Rp 150.000 for 250 g.", {
    name: slot("name"),
  }),
}: {
  value: string;
  max: number;
  onChange: (text: string) => void;
  toCommenters?: boolean;
  placeholder?: string;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const hasTiktok = useCommentAccounts().some(({ type }) => type === "TIKTOK");
  return (
    <div className="flex flex-col gap-1.5">
      <Textarea
        ref={field}
        rows={3}
        aria-label={t("Message")}
        value={value}
        maxLength={max}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="flex items-start gap-3">
        <VariableMenu field={field} value={value} onChange={onChange} />
        {toCommenters && hasTiktok ? (
          <p className="text-subtle-foreground flex-1 pt-0.5 text-xs text-pretty">
            {t("TikTok only delivers it to comments it finds eager to buy.")}
          </p>
        ) : null}
      </div>
    </div>
  );
}

const slot = (one: TVariable) => `{${variableName(one, language())}}`;

type TNotify = Extract<TAutomationAction, { type: "notify" }>;

/** Who is told, in which chat with them, and what. */
function Notify({
  value,
  people,
  onPerson,
  onChange,
}: {
  value: TNotify;
  people: TContactRef[];
  onPerson: (person: TContactRef) => void;
  onChange: (notify: TNotify) => void;
}) {
  const [adding, setAdding] = useState<TContactRef | null>(null);
  const add = (person: TContactRef, channelId: string) => {
    setAdding(null);
    if (
      value.to.some(
        (one) => one.contactId === person.id && one.channelId === channelId,
      )
    )
      return;
    onPerson(person);
    onChange({
      ...value,
      to: [...value.to, { contactId: person.id, channelId }],
    });
  };
  return (
    <div className="flex flex-col gap-2.5">
      {value.to.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.to.map((one, i) => (
            <li
              key={`${one.contactId}-${one.channelId}`}
              className="bg-muted touch:h-10 flex h-8 max-w-full items-center rounded-lg pl-2"
            >
              <Told
                person={people.find(({ id }) => id === one.contactId)}
                channelId={one.channelId}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t("Remove {name}", {
                  name:
                    people.find(({ id }) => id === one.contactId)?.name ?? "",
                })}
                onClick={() =>
                  onChange({
                    ...value,
                    to: value.to.filter((_, at) => at !== i),
                  })
                }
                className="text-subtle-foreground"
              >
                <Icon icon="solar:close-linear" className="size-3" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {value.to.length < NOTIFY_MAX ? (
        <ContactPicker boxed value={adding} onChange={setAdding} />
      ) : null}
      {adding ? <Where person={adding} onPick={add} /> : null}
      <Message
        value={value.text}
        max={CRM_TEXT_MAX}
        placeholder={t("{who} is a deal now: {deal}, {amount}", {
          who: slot("full_name"),
          deal: slot("deal"),
          amount: slot("deal_amount"),
        })}
        onChange={(text) => onChange({ ...value, text })}
      />
    </div>
  );
}

/** In which of the chats with them, asked where there are several. */
function Where({
  person,
  onPick,
}: {
  person: TContactRef;
  onPick: (person: TContactRef, channelId: string) => void;
}) {
  const { data: contact } = useContact(person.id);
  const ways = useWays(contact).filter(({ sample }) => !sample);
  if (!contact) return <Skeleton className="h-8 w-40 rounded-lg" />;
  if (ways.length === 0)
    return (
      <p className="text-destructive text-xs">
        {t("They have to write to you first.")}
      </p>
    );
  return (
    <div
      role="group"
      aria-label={t("Where?")}
      className="flex flex-wrap gap-1.5"
    >
      {ways.map((way) => (
        <Button
          key={way.id}
          type="button"
          variant="outline"
          size="sm"
          title={
            isViaPhone(way) || way.type === "EMAIL"
              ? undefined
              : t("Only within 24 hours after they last wrote")
          }
          onClick={() => onPick(person, way.id)}
        >
          <Icon icon={logoOf(way)} className="size-4" aria-hidden />
          <span className="max-w-40 truncate">{besideLogo(way.name)}</span>
        </Button>
      ))}
    </div>
  );
}

const DUE_IN = [0, 1, 2, 3, 7, 14, 30];
/** Not a person: whoever has the deal or the chat by then. */
const WHOEVER = "whoever";

function Task({
  value,
  onChange,
}: {
  value: Extract<TAutomationAction, { type: "task" }>;
  onChange: (task: Extract<TAutomationAction, { type: "task" }>) => void;
}) {
  const team = useTeam();
  const days = [...new Set([...DUE_IN, value.days])].sort((a, b) => a - b);
  return (
    <div className="flex flex-col gap-2">
      <Input
        aria-label={t("What to do")}
        value={value.title}
        maxLength={TASK_TITLE_MAX}
        placeholder={t("Call {name} back")}
        onChange={(event) => onChange({ ...value, title: event.target.value })}
      />
      <div className="grid grid-cols-2 gap-2">
        <Select
          value={String(value.days)}
          onValueChange={(next) => onChange({ ...value, days: Number(next) })}
        >
          <SelectTrigger aria-label={t("Due")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {days.map((count) => (
              <SelectItem key={count} value={String(count)}>
                {inDays(count).replace(/^./, (first) => first.toUpperCase())}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={value.userId ?? WHOEVER}
          onValueChange={(next) =>
            onChange({ ...value, userId: next === WHOEVER ? null : next })
          }
        >
          <SelectTrigger aria-label={t("Whose it is")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={WHOEVER}>{t("Whoever has them")}</SelectItem>
            {team.map(({ id, fullName }) => (
              <SelectItem key={id} value={id}>
                {fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
