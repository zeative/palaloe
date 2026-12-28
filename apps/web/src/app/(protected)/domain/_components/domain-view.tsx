"use client";

import { OWNER, type TDomain, domainSchema } from "@palaloe/contracts";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy";
import { ErrorState } from "@/components/error-state";
import { Icon } from "@/components/icon";
import { useAddChannel } from "@/components/onboarding/add-channel";
import { OutLink } from "@/components/out-link";
import { Page } from "@/components/page";
import { StatusGlyph } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { CONNECTION_GUIDE } from "@/constants/connections";
import { useDomain, useDomainActions } from "@/services/domain";
import { CanEditProvider, useAuth, useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";

/** Every link in an email leads to it, so what it is is for the owner alone. */
export function DomainView() {
  const { user } = useAuth();
  return (
    <CanEditProvider value={user.role === OWNER}>
      <Address />
    </CanEditProvider>
  );
}

/** Where the whole install is opened, and how to give it another name. */
function Address() {
  const canEdit = useCanEdit();
  const { data: domain, isError, refetch } = useDomain();
  const [changing, setChanging] = useState(false);

  return (
    <Page>
      <div className="mx-auto w-full max-w-[36rem] px-(--gutter) pt-[8vh] pb-14">
        {isError && !domain ? (
          <ErrorState
            title="Couldn't load the domain"
            onRetry={() => void refetch()}
          />
        ) : !domain ? (
          <div className="flex flex-col items-center gap-5" aria-busy="true">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-14 w-full rounded-2xl" />
          </div>
        ) : domain.state === "none" && (!domain.canSet || !canEdit) ? (
          <Given domain={domain} />
        ) : domain.state === "none" || changing ? (
          <NameIt
            domain={domain}
            onDone={() => setChanging(false)}
            onCancel={changing ? () => setChanging(false) : undefined}
          />
        ) : (
          <Named domain={domain} onChange={() => setChanging(true)} />
        )}
      </div>
    </Page>
  );
}

function NameIt({
  domain,
  onDone,
  onCancel,
}: {
  domain: TDomain;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { set } = useDomainActions();
  const [host, setHost] = useState(domain.host ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const error = problem ?? set.error?.message;

  return (
    <form
      className="flex flex-col items-center gap-6 text-center"
      onSubmit={(event) => {
        event.preventDefault();
        const read = domainSchema.safeParse({ host });
        if (!read.success) return setProblem(read.error.issues[0].message);
        set.mutate(read.data.host, { onSuccess: onDone });
      }}
    >
      <h2 className="font-display text-2xl font-bold tracking-[-0.03em] text-balance">
        Open it at your own address
      </h2>
      <div className="flex w-full flex-col gap-2">
        <div className="shadow-float focus-within:shadow-float-on bg-card flex h-14 items-center gap-1 rounded-2xl pr-2 pl-4 transition-shadow">
          <span className="text-subtle-foreground text-base" aria-hidden>
            https://
          </span>
          <input
            autoFocus
            value={host}
            placeholder="inbox.example.com"
            aria-label="Domain"
            aria-invalid={!!error}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
            onChange={(event) => {
              setHost(event.target.value);
              setProblem(null);
              set.reset();
            }}
            className="placeholder:text-subtle-foreground/70 min-w-0 flex-1 bg-transparent text-base font-medium outline-none"
          />
          <Button
            type="submit"
            className="h-10 rounded-xl px-4"
            isLoading={set.isPending}
            disabled={!host.trim()}
          >
            Use it
          </Button>
        </div>
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </div>
      {onCancel ? (
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      ) : domain.address ? (
        <p className="text-muted-foreground text-sm">
          Now at{" "}
          <span className="text-foreground font-medium">
            {domain.address.replace(/^https?:\/\//, "")}
          </span>
        </p>
      ) : null}
    </form>
  );
}

const Works = () => (
  <p className="text-success flex items-center gap-1.5 text-sm font-medium">
    <Icon
      icon="solar:lock-keyhole-minimalistic-bold"
      className="size-4"
      aria-hidden
    />
    It works, and it&apos;s secure
  </p>
);

/** The address comes from wherever this runs: Dokploy, Coolify, a proxy. */
function Given({ domain }: { domain: TDomain }) {
  const { use } = useDomainActions();
  const { address, from, isReached } = domain;
  const here = typeof window === "undefined" ? null : window.location.origin;
  const another =
    from === "found" && here !== address && here?.startsWith("https:");

  return (
    <div className="flex flex-col items-center gap-8 text-center">
      <div className="flex max-w-full flex-col items-center gap-3">
        <Icon
          icon={isReached ? "solar:global-bold-duotone" : "solar:global-linear"}
          className={cn("size-10", isReached ? "" : "text-subtle-foreground")}
          aria-hidden
        />
        <h2 className="font-display max-w-full text-2xl font-bold tracking-[-0.03em] break-words">
          {address?.replace(/^https?:\/\//, "") ?? "No domain yet"}
        </h2>
        {isReached ? <Works /> : null}
        {another ? (
          <Button
            variant="outline"
            size="sm"
            isLoading={use.isPending}
            onClick={() => use.mutate()}
          >
            Use {here?.replace("https://", "")} instead
          </Button>
        ) : null}
      </div>
      {from === "found" && !isReached ? (
        <p className="text-muted-foreground max-w-md text-sm text-pretty">
          Messages can&apos;t get in at this address yet. Point it at the
          service <Code>proxy</Code>, port <Code>80</Code>, where you deployed
          this.
        </p>
      ) : (
        <p className="text-muted-foreground max-w-md text-sm text-pretty">
          {address ? "For another one, add" : "Add"} a domain where you deployed
          this, to the service <Code>proxy</Code>, port <Code>80</Code>. Open it
          there once, and it&apos;s known here.
        </p>
      )}
      {domain.paste.length > 0 ? <PasteAgain domain={domain} /> : null}
    </div>
  );
}

function Named({
  domain,
  onChange,
}: {
  domain: TDomain;
  onChange: () => void;
}) {
  const { remove } = useDomainActions();
  const [asking, setAsking] = useState(false);
  const isReady = domain.state === "ready";
  const isHere = isReady || domain.state === "certificate";
  const isElsewhere =
    typeof window !== "undefined" && window.location.hostname !== domain.host;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <Icon
          icon={isReady ? "solar:global-bold-duotone" : "solar:global-linear"}
          className={cn("size-10", isReady ? "" : "text-subtle-foreground")}
          aria-hidden
        />
        <h2 className="font-display max-w-full text-2xl font-bold tracking-[-0.03em] break-words">
          {domain.host}
        </h2>
        {isReady ? (
          isElsewhere ? (
            <>
              <Button asChild className="mt-1">
                <a href={`https://${domain.host}/login`}>
                  Open it
                  <Icon icon="solar:arrow-right-linear" aria-hidden />
                </a>
              </Button>
              <p className="text-muted-foreground text-xs">
                You sign in once more there.
              </p>
            </>
          ) : (
            <Works />
          )
        ) : null}
      </div>

      {isReady ? null : (
        <ol className="flex flex-col">
          <Step
            title="Point it here"
            state={isHere ? "done" : "now"}
            action={
              domain.provider && !isHere ? (
                <OutLink href={domain.provider.url}>
                  {domain.provider.name}
                </OutLink>
              ) : null
            }
          >
            {isHere ? null : <Record domain={domain} />}
          </Step>
          <Step
            title="Make it secure"
            state={domain.state === "certificate" ? "now" : "later"}
          >
            {domain.state === "certificate" ? (
              <Waiting>
                {domain.isSlow
                  ? "Still no certificate. Ports 80 and 443 have to be open on the server, and in its firewall."
                  : "Getting the certificate. About a minute."}
              </Waiting>
            ) : null}
          </Step>
        </ol>
      )}

      {domain.paste.length > 0 ? <PasteAgain domain={domain} /> : null}

      <div className="flex justify-center gap-2">
        <Button variant="outline" size="sm" onClick={onChange}>
          Change
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => setAsking(true)}
        >
          Remove
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Stop using ${domain.host}?`}
        description={
          isReady
            ? "Channels stop delivering here until they are told the new address."
            : "You can add it again at any time."
        }
        confirmLabel="Remove"
        confirmVariant="destructive"
        isConfirming={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, { onSettled: () => setAsking(false) })
        }
      />
    </div>
  );
}

function Step({
  title,
  state,
  action,
  children,
}: {
  title: string;
  state: "done" | "now" | "later";
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 pb-6 last:pb-0">
      <StatusGlyph
        shape={
          state === "done" ? "done" : state === "now" ? "waiting" : "draft"
        }
        className="mt-0.5"
      />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3
            className={cn(
              "text-sm font-semibold",
              state === "later" && "text-subtle-foreground",
            )}
          >
            {title}
          </h3>
          {action}
        </div>
        {children ? (
          <div className="flex flex-col gap-3 text-sm">{children}</div>
        ) : null}
      </div>
    </li>
  );
}

/** The record as the form of a DNS provider has it: three fields. */
function Record({ domain }: { domain: TDomain }) {
  const { record, leadsTo, isUnknown, provider, host } = domain;
  if (!record) return null;
  if (isUnknown)
    return (
      <Waiting>
        Nobody owns this domain yet, or it was bought just now. Check the
        spelling.
      </Waiting>
    );
  return (
    <>
      <dl className="grid grid-cols-[4rem_minmax(0,1fr)_minmax(0,1.3fr)] overflow-hidden rounded-2xl border">
        {[
          ["Type", "A"],
          ["Name", record.name],
          ["Points to", record.value],
        ].map(([label, value], i) => (
          <div
            key={label}
            className={cn(
              "flex min-w-0 flex-col gap-0.5 py-2.5 pl-3.5",
              i > 0 && "border-l",
            )}
          >
            <dt className="text-subtle-foreground text-xs">{label}</dt>
            <dd className="flex h-7 min-w-0 items-center justify-between gap-1 pr-1 font-medium tabular-nums">
              <span className="truncate">
                {value ?? "Your server's IP address"}
              </span>
              {value && i > 0 ? (
                <CopyButton
                  value={value}
                  label={`the ${label?.toLowerCase()}`}
                />
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {provider?.name === "Cloudflare" ? (
        <p className="text-muted-foreground text-xs">
          Either proxy setting works, orange or grey.
        </p>
      ) : null}
      <Waiting>
        {leadsTo?.includes(":")
          ? `Take out its AAAA record, ${leadsTo}: it leads somewhere else`
          : leadsTo
            ? `${host} still leads to ${leadsTo}`
            : "Waiting for the record. Minutes, usually."}
      </Waiting>
    </>
  );
}

/** Services that were given the address before, by hand. */
function PasteAgain({ domain }: { domain: TDomain }) {
  const setUp = useAddChannel((state) => state.setUp);
  return (
    <div className="flex w-full flex-col gap-2 rounded-2xl border px-4 py-3.5 text-left">
      <p className="text-sm font-medium">Give these the new address too</p>
      <ul className="flex flex-col">
        {domain.paste.map((service) => (
          <li key={service} className="flex items-center gap-3 py-1.5 text-sm">
            <Icon
              icon={CONNECTION_GUIDE[service].logo}
              className="size-5"
              aria-hidden
            />
            <span className="flex-1">{CONNECTION_GUIDE[service].label}</span>
            <Button variant="outline" size="xs" onClick={() => setUp(service)}>
              Show it
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const Waiting = ({ children }: { children: React.ReactNode }) => (
  <p
    role="status"
    className="text-muted-foreground flex items-center gap-2 text-sm"
  >
    <Spinner className="size-3.5 shrink-0" />
    <span>{children}</span>
  </p>
);

const Code = ({ children }: { children: string }) => (
  <code className="bg-muted rounded px-1 py-0.5 font-mono text-xs">
    {children}
  </code>
);
