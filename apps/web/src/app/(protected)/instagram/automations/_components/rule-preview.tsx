"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import type { DmPreview } from "../_lib/ig-preview";

type Props = {
  /** COMMENT rules show the public thread too; DM triggers only show the inbox. */
  isComment: boolean;
  accountName: string;
  accountAvatar?: string;
  accountVerified?: boolean;
  /** The commenter/DM sender shown in the preview — a real IG account, not the connected one. */
  viewerName: string;
  viewerAvatar?: string;
  /** What the person sends: the comment text, or the inbound DM that trips the keyword. */
  incoming: string;
  publicReply: string;
  dm: DmPreview | null;
  /** Moderation replaces the DM entirely. */
  moderation?: "hide" | "delete" | null;
  tag?: string;
};

function Avatar({
  label,
  src,
  className = "size-8",
}: {
  label: string;
  src?: string;
  className?: string;
}) {
  // Remembers which src failed so a new src gets a fresh attempt.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && failedSrc !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- preview of a remote IG CDN URL
      <img
        src={src}
        alt=""
        aria-hidden="true"
        onError={() => setFailedSrc(src)}
        className={`${className} bg-muted shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <div
      className={`${className} bg-muted text-muted-foreground grid shrink-0 place-items-center rounded-full text-[10px] font-semibold`}
      aria-hidden="true"
    >
      {label.slice(0, 2).toLowerCase()}
    </div>
  );
}

function AttachedImage({ src }: { src: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) {
    return (
      <div className="text-muted-foreground flex h-24 w-40 flex-col items-center justify-center gap-1 rounded-2xl rounded-br-md border border-dashed">
        <Icon icon="lucide:image-off" className="size-4" aria-hidden />
        <span className="text-[11px]">Image couldn&apos;t load</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- preview of an arbitrary remote URL
    <img
      src={src}
      alt="Attached to the automated DM"
      onError={() => setFailedSrc(src)}
      className="bg-muted h-40 w-40 rounded-2xl rounded-br-md border object-cover"
    />
  );
}

function Verified() {
  return (
    <Icon
      icon="mdi:check-decagram"
      className="text-info size-3 shrink-0"
      aria-label="Verified"
    />
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
      <Icon
        icon="lucide:info"
        className="mt-0.5 size-3 shrink-0"
        aria-hidden="true"
      />
      <span className="text-pretty">{children}</span>
    </p>
  );
}

function Placeholder({ children }: { children: React.ReactNode }) {
  return <span className="text-muted-foreground/70 italic">{children}</span>;
}

export function RulePreview({
  isComment,
  accountName,
  accountAvatar,
  accountVerified,
  viewerName,
  viewerAvatar,
  incoming,
  publicReply,
  dm,
  moderation,
  tag,
}: Props) {
  const account = accountName || "your account";
  const viewer = viewerName || "your customer";

  return (
    <div className="flex flex-col gap-5">
      {isComment ? (
        <section className="flex flex-col gap-2.5">
          <SceneTitle icon="lucide:message-square" label="On the post" />

          {/* Instagram's own comment list has no card chrome — the border here just frames
              the "device" for our dialog; everything inside mirrors the real component. */}
          <div className="bg-card flex flex-col gap-3 rounded-xl border p-3.5">
            <div className="flex items-start gap-3">
              <Avatar label={viewer} src={viewerAvatar} className="size-8" />
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug break-words">
                  <span className="mr-1 font-semibold">{viewer}</span>
                  {incoming || <Placeholder>their comment</Placeholder>}
                </p>
                <div className="text-muted-foreground mt-1 flex items-center gap-3 text-xs">
                  <span>2h</span>
                  <span className="font-semibold">Reply</span>
                </div>
              </div>
              <Icon
                icon="lucide:heart"
                className="text-muted-foreground mt-0.5 size-3.5 shrink-0"
                aria-hidden="true"
              />
            </div>

            {/* Indented under the parent's text, like a real reply-to-comment. */}
            <div className="flex items-start gap-2.5 pl-11">
              <Avatar label={account} src={accountAvatar} className="size-6" />
              <div className="min-w-0 flex-1">
                {publicReply ? (
                  <p className="text-sm leading-snug break-words">
                    <span className="mr-1 inline-flex items-center gap-1 font-semibold">
                      {account}
                      {accountVerified && <Verified />}
                    </span>
                    {publicReply}
                  </p>
                ) : (
                  <p className="text-sm">
                    <Placeholder>
                      no public reply — the bot stays silent here
                    </Placeholder>
                  </p>
                )}
                {publicReply && (
                  <div className="text-muted-foreground mt-1 flex items-center gap-3 text-xs">
                    <span>Just now</span>
                    <span className="font-semibold">Reply</span>
                  </div>
                )}
              </div>
              {publicReply && (
                <Icon
                  icon="lucide:heart"
                  className="text-muted-foreground mt-0.5 size-3.5 shrink-0"
                  aria-hidden="true"
                />
              )}
            </div>
          </div>

          {publicReply && (
            <Note>
              Posted only after the DM is delivered, so it never promises a DM
              that failed.
            </Note>
          )}
        </section>
      ) : null}

      {moderation ? (
        <section className="flex flex-col gap-2.5">
          <SceneTitle icon="lucide:shield" label="Moderation" />
          <div className="rounded-xl border border-dashed p-3.5">
            <p className="text-sm">
              The comment is{" "}
              {moderation === "hide" ? "hidden from other viewers" : "deleted"}.
            </p>
            <p className="text-muted-foreground mt-1 text-xs">
              No DM is sent for this rule.
            </p>
          </div>
        </section>
      ) : dm ? (
        <section className="flex flex-col gap-2.5">
          <SceneTitle
            icon="lucide:send"
            label={isComment ? "Then, in their inbox" : "In their inbox"}
          />

          <div className="bg-card flex flex-col overflow-hidden rounded-xl border">
            {/* Decorative chrome only — a back arrow and call icons that don't do anything
                here would be a fake affordance, so the whole bar is presentational. */}
            <div
              className="flex items-center gap-2 border-b px-3 py-2.5"
              aria-hidden="true"
            >
              <Icon
                icon="lucide:chevron-left"
                className="text-foreground/80 size-4"
              />
              <Avatar label={account} src={accountAvatar} className="size-7" />
              <p className="flex min-w-0 flex-1 items-center gap-1 text-xs font-semibold">
                <span className="truncate">{account}</span>
                {accountVerified && <Verified />}
              </p>
              <div className="text-foreground/60 flex items-center gap-3">
                <Icon icon="lucide:phone" className="size-4" />
                <Icon icon="lucide:video" className="size-4" />
                <Icon icon="lucide:info" className="size-4" />
              </div>
            </div>

            <div className="flex flex-col gap-1.5 p-3">
              <p className="text-muted-foreground pb-1 text-center text-[11px]">
                Just now
              </p>

              {!isComment && (
                <Bubble side="in">
                  {incoming || <Placeholder>their message</Placeholder>}
                </Bubble>
              )}

              <Bubble side="out">
                {dm.text || <Placeholder>your reply</Placeholder>}
              </Bubble>

              {dm.imageUrl ? (
                <div className="flex justify-end">
                  <AttachedImage src={dm.imageUrl} />
                </div>
              ) : null}
            </div>

            {/* Also decorative — no compose action exists in a preview panel. */}
            <div
              className="text-foreground/60 flex items-center gap-2.5 border-t px-3 py-2"
              aria-hidden="true"
            >
              <Icon icon="lucide:camera" className="size-5" />
              <span className="text-muted-foreground flex-1 rounded-full border px-3 py-1.5 text-xs">
                Message...
              </span>
              <Icon icon="lucide:mic" className="size-4" />
              <Icon icon="lucide:image" className="size-4" />
              <Icon icon="lucide:heart" className="size-4" />
            </div>
          </div>

          {dm.notes.map((n) => (
            <Note key={n}>{n}</Note>
          ))}
        </section>
      ) : null}

      {tag && (
        <section className="flex flex-col gap-2.5">
          <SceneTitle icon="lucide:tag" label="In your CRM" />
          <div className="rounded-xl border p-3.5 text-sm">
            The contact is tagged{" "}
            <span className="bg-muted rounded px-1.5 py-0.5 text-xs font-medium">
              {tag}
            </span>
          </div>
        </section>
      )}
    </div>
  );
}

function SceneTitle({ icon, label }: { icon: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <Icon
        icon={icon}
        className="text-muted-foreground size-3.5"
        aria-hidden="true"
      />
      <h3 className="text-muted-foreground text-xs font-medium">{label}</h3>
    </div>
  );
}

function Bubble({
  side,
  children,
}: {
  side: "in" | "out";
  children: React.ReactNode;
}) {
  const out = side === "out";
  return (
    <div className={out ? "flex justify-end" : "flex justify-start"}>
      <p
        className={
          out
            ? "bg-info max-w-[85%] rounded-2xl rounded-br-md px-3 py-2 text-sm break-words whitespace-pre-wrap text-white"
            : "bg-muted text-foreground max-w-[85%] rounded-2xl rounded-bl-md px-3 py-2 text-sm break-words whitespace-pre-wrap"
        }
      >
        {children}
      </p>
    </div>
  );
}
