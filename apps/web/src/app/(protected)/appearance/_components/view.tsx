"use client";

import {
  APPEARANCE_CORNERS,
  APPEARANCE_THEMES,
  APPEARANCE_TONES,
  DEFAULT_ACCENT,
  type TAppearance,
  type TAppearanceCorners,
  type TAppearanceTheme,
  type TAppearanceTone,
} from "@palaloe/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppMark } from "@/components/app-mark";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { Page, Section } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { APP_NAME } from "@/constants/brand";
import { removeLogo, saveAppearance, saveLogo } from "@/services/appearance";
import { useMay } from "@/stores/auth";
import { useSite } from "@/stores/site";
import type { TApiError } from "@/utils/api";
import { cn } from "@/utils/classname";
import { logoPng } from "@/utils/logo-file";
import { toneSwatch } from "@/utils/palette";

/** Chosen to sit well beside ink and every mood; any other can be typed. */
const ACCENTS = [
  { value: DEFAULT_ACCENT, name: "Saffron" },
  { value: "#ff7a45", name: "Tangerine" },
  { value: "#ef5a6f", name: "Watermelon" },
  { value: "#e667b1", name: "Orchid" },
  { value: "#8b6cf6", name: "Violet" },
  { value: "#4c7df0", name: "Cornflower" },
  { value: "#1ba7b8", name: "Lagoon" },
  { value: "#2ea86a", name: "Fern" },
  { value: "#1a1a19", name: "Ink" },
] as const;

const TONE_NAME: Record<TAppearanceTone, string> = {
  paper: "Paper",
  plain: "Plain",
  sand: "Sand",
  sage: "Sage",
  mist: "Mist",
  lilac: "Lilac",
  rose: "Rose",
};
const CORNER_NAME: Record<TAppearanceCorners, string> = {
  sharp: "Sharp",
  soft: "Soft",
  round: "Round",
};
const THEME: Record<TAppearanceTheme, { label: string; icon: string }> = {
  light: { label: "Light", icon: "solar:sun-2-linear" },
  dark: { label: "Dark", icon: "solar:moon-linear" },
  system: { label: "Match system", icon: "solar:monitor-linear" },
};

const PICK =
  "focus-visible:ring-ring/50 rounded-full transition-[box-shadow,scale] duration-(--duration-fast) focus-visible:ring-2 focus-visible:outline-none";
const ringed = (on: boolean) =>
  on
    ? "shadow-[0_0_0_2px_var(--background),0_0_0_3.5px_var(--foreground)]"
    : "hover:scale-105";

function Accent({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [typed, setTyped] = useState(value);
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    setTyped(value);
  }
  const isOwn = !ACCENTS.some((accent) => accent.value === value);
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div
        role="radiogroup"
        aria-label="Accent"
        className="flex gap-2.5 max-md:grid max-md:w-full max-md:grid-cols-9 max-md:gap-2"
      >
        {ACCENTS.map((accent) => (
          <button
            key={accent.value}
            type="button"
            role="radio"
            aria-checked={value === accent.value}
            aria-label={accent.name}
            title={accent.name}
            onClick={() => onChange(accent.value)}
            className={cn(
              PICK,
              "relative size-7 after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_rgb(128_128_128/30%)] max-md:aspect-square max-md:size-auto",
              ringed(value === accent.value),
            )}
            style={{ backgroundColor: accent.value }}
          />
        ))}
      </div>
      <label
        className={cn(
          "border-input has-focus-visible:ring-ring/15 touch:h-11 touch:pl-2 relative flex h-8 items-center gap-2 rounded-full border pr-1 pl-1 has-focus-visible:ring-3",
          isOwn && "border-foreground",
        )}
      >
        <span
          className="relative size-5.5 shrink-0 overflow-hidden rounded-full"
          style={{
            background: isOwn
              ? value
              : "conic-gradient(from 90deg,#ef5a6f,#f5be2e,#2ea86a,#4c7df0,#8b6cf6,#ef5a6f)",
          }}
        >
          <input
            type="color"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-label="Another colour"
            className="absolute -inset-2 size-12 cursor-pointer opacity-0"
          />
        </span>
        <input
          value={typed}
          onChange={(event) => {
            const next = event.target.value.trim().toLowerCase();
            setTyped(next);
            const hex = next.startsWith("#") ? next : `#${next}`;
            if (/^#[0-9a-f]{6}$/.test(hex)) onChange(hex);
          }}
          onBlur={() => setTyped(value)}
          spellCheck={false}
          aria-label="Accent as a hex code"
          className="touch:w-22 w-17 bg-transparent text-xs tabular-nums outline-none"
        />
      </label>
    </div>
  );
}

function Logo({
  look,
  onChange,
}: {
  look: TAppearance;
  onChange: (logo: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const take = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(await logoPng(file));
    } catch (error) {
      toast.error((error as Error).message);
    }
  };
  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void take(event.dataTransfer.files[0]);
        }}
        aria-label="Choose a logo"
        className={cn(
          "texture-dots border-input hover:border-subtle-foreground/60 focus-visible:ring-ring/50 grid h-20 min-w-20 place-items-center rounded-2xl border border-dashed px-4 transition-colors focus-visible:ring-2 focus-visible:outline-none",
          dragging && "border-foreground",
        )}
      >
        <AppMark size={40} />
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void take(file);
        }}
      />
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => input.current?.click()}
        >
          {look.logo ? "Replace" : "Upload"}
        </Button>
        {look.logo ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(null)}
          >
            Remove
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** The install's own name, logo and mood. The whole app wears it as you pick. */
export function AppearanceView() {
  const router = useRouter();
  const { appearance, shown, setAppearance, tryOut } = useSite();
  const [draft, setDraft] = useState(appearance);
  const [saving, setSaving] = useState(false);
  const readOnly = !useMay()("app", "edit");
  const dirty = (Object.keys(draft) as (keyof TAppearance)[]).some(
    (key) => draft[key] !== appearance[key],
  );

  useEffect(() => {
    tryOut(dirty ? draft : null);
  }, [draft, dirty, tryOut]);
  // Leaving without saving takes it off again.
  useEffect(() => () => tryOut(null), [tryOut]);

  const change = (patch: Partial<TAppearance>) =>
    setDraft((now) => ({ ...now, ...patch }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { logo, ...look } = draft;
      let saved = await saveAppearance(look);
      if (logo !== appearance.logo)
        saved = logo
          ? await saveLogo(logo.slice(logo.indexOf(",") + 1))
          : await removeLogo();
      setAppearance(saved);
      setDraft(saved);
      toast.success("Saved");
      // The tab's name and icon come from the server.
      router.refresh();
    } catch (error) {
      toast.error("Couldn't save the look", {
        description: (error as TApiError).message,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page narrow>
      <form onSubmit={save} className="flex flex-1 flex-col pb-16">
        <fieldset disabled={readOnly || saving} className="contents">
          <Section id="logo" title="Logo">
            <Logo look={shown} onChange={(logo) => change({ logo })} />
          </Section>
          <Section id="name" title="Name" bodyClassName="max-w-xs">
            <Input
              value={draft.name ?? ""}
              maxLength={40}
              onChange={(event) => change({ name: event.target.value || null })}
              placeholder={APP_NAME}
              aria-label="Name"
            />
          </Section>
          <Section id="accent" title="Accent">
            <Accent
              value={draft.accent}
              onChange={(accent) => change({ accent })}
            />
          </Section>
          <Section id="mood" title="Mood">
            <div
              role="radiogroup"
              aria-label="Mood"
              className="grid grid-cols-4 gap-x-3 gap-y-4 sm:grid-cols-7"
            >
              {APPEARANCE_TONES.map((tone) => {
                const { ground, line } = toneSwatch(tone);
                const on = draft.tone === tone;
                return (
                  <button
                    key={tone}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => change({ tone })}
                    className="group/mood focus-visible:ring-ring/50 flex flex-col items-center gap-2 rounded-lg text-xs focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {/* The app in small: the ground, and the sheet on it. */}
                    <span
                      aria-hidden
                      className={cn(
                        "flex h-13 w-full gap-1 rounded-lg p-1 pl-1.5 transition-shadow",
                        on
                          ? "shadow-[0_0_0_2px_var(--background),0_0_0_3.5px_var(--foreground)]"
                          : "shadow-[inset_0_0_0_1px_rgb(0_0_0/7%)]",
                      )}
                      style={{ backgroundColor: ground }}
                    >
                      <span className="flex flex-col gap-1 pt-1">
                        {[0, 1, 2].map((i) => (
                          <span
                            key={i}
                            className="size-1.5 rounded-full"
                            style={{ backgroundColor: line }}
                          />
                        ))}
                      </span>
                      <span className="flex-1 rounded-[5px] bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/8%)]" />
                    </span>
                    <span
                      className={on ? "font-medium" : "text-muted-foreground"}
                    >
                      {TONE_NAME[tone]}
                    </span>
                  </button>
                );
              })}
            </div>
          </Section>
          <Section id="corners" title="Corners">
            <Segmented
              label="Corners"
              value={draft.corners}
              onChange={(corners) => change({ corners })}
              options={APPEARANCE_CORNERS.map((value) => ({
                value,
                label: CORNER_NAME[value],
              }))}
            />
          </Section>
          <Section id="starts-in" title="Starts in">
            <Segmented
              label="Theme for whoever has not chosen"
              value={draft.theme}
              onChange={(theme) => change({ theme })}
              options={APPEARANCE_THEMES.map((value) => ({
                value,
                ...THEME[value],
              }))}
            />
            <p className="text-subtle-foreground mt-2 text-xs">
              Each person can still pick their own.
            </p>
          </Section>
          <Section
            title="Privacy policy"
            description="Meta asks for one."
            bodyClassName="max-w-xs gap-4"
          >
            <Field id="operator-name" label="Company">
              <Input
                id="operator-name"
                value={draft.operatorName ?? ""}
                maxLength={120}
                onChange={(event) =>
                  change({ operatorName: event.target.value || null })
                }
              />
            </Field>
            <Field
              id="operator-email"
              label="Email for questions about data"
              action={
                appearance.operatorName && appearance.operatorEmail ? (
                  <Link
                    href="/privacy-policy"
                    target="_blank"
                    className="text-muted-foreground hover:text-foreground text-xs"
                  >
                    See the page
                  </Link>
                ) : null
              }
            >
              <Input
                id="operator-email"
                type="email"
                value={draft.operatorEmail ?? ""}
                onChange={(event) =>
                  change({ operatorEmail: event.target.value || null })
                }
              />
            </Field>
          </Section>
        </fieldset>
        {readOnly ? (
          <p className="text-subtle-foreground flex items-center gap-1.5 px-(--gutter) text-xs">
            <Icon
              icon="solar:lock-keyhole-minimalistic-linear"
              className="size-3.5"
              aria-hidden
            />
            Your role can only look at this.
          </p>
        ) : null}
        <SaveBar
          show={dirty && !readOnly}
          saving={saving}
          onDiscard={() => setDraft(appearance)}
        />
      </form>
    </Page>
  );
}
