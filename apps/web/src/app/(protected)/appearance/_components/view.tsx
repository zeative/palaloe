"use client";

import {
  APPEARANCE_CORNERS,
  APPEARANCE_THEMES,
  BRAND_PICTURES,
  type TAppearance,
  type TAppearanceCorners,
  type TAppearanceTheme,
} from "@palaloe/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { LanguageSelect } from "@/components/language";
import { Page, Section } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { APP_NAME } from "@/constants/brand";
import { inWords, t } from "@/i18n";
import { saveAppearance, savePicture } from "@/services/appearance";
import { useMay } from "@/stores/auth";
import { useSite } from "@/stores/site";
import type { TApiError } from "@/utils/api";
import { Accent, Mood } from "./colours";
import { LinkPreview, Logos, SignInPicture } from "./pictures";

const CORNER_NAME = inWords((): Record<TAppearanceCorners, string> => ({
  sharp: t("Sharp"),
  soft: t("Soft"),
  round: t("Round"),
}));
const THEME = inWords(
  (): Record<TAppearanceTheme, { label: string; icon: string }> => ({
    light: { label: t("Light"), icon: "solar:sun-2-linear" },
    dark: { label: t("Dark"), icon: "solar:moon-linear" },
    system: { label: t("Match system"), icon: "solar:monitor-linear" },
  }),
);

/** What is not a picture, as it is saved in one go. */
function wordsOf(look: TAppearance) {
  const words: Partial<TAppearance> = { ...look };
  for (const picture of BRAND_PICTURES) delete words[picture];
  return words;
}

/** The install's own name, pictures and mood. The whole app wears it as you pick. */
export function AppearanceView({ host }: { host: string }) {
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
      let saved = await saveAppearance(wordsOf(draft));
      for (const picture of BRAND_PICTURES)
        if (draft[picture] !== appearance[picture])
          saved = await savePicture(picture, draft[picture]);
      setAppearance(saved);
      setDraft(saved);
      toast.success(t("Saved"));
      // The tab's name and icon come from the server.
      router.refresh();
    } catch (error) {
      toast.error(t("Couldn't save the look"), {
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
          <Section id="logo" title={t("Logo")}>
            <Logos look={shown} change={change} />
          </Section>
          <Section id="name" title={t("Name")} bodyClassName="max-w-xs">
            <Input
              value={draft.name ?? ""}
              maxLength={40}
              onChange={(event) => change({ name: event.target.value || null })}
              placeholder={APP_NAME}
              aria-label={t("Name")}
            />
          </Section>
          <Section id="accent" title={t("Accent")}>
            <Accent
              value={draft.accent}
              onChange={(accent) => change({ accent })}
            />
          </Section>
          <Section id="mood" title={t("Mood")}>
            <Mood look={draft} onChange={change} />
          </Section>
          <Section id="corners" title={t("Corners")}>
            <Segmented
              label={t("Corners")}
              value={draft.corners}
              onChange={(corners) => change({ corners })}
              options={APPEARANCE_CORNERS.map((value) => ({
                value,
                label: CORNER_NAME()[value],
              }))}
            />
          </Section>
          <Section id="starts-in" title={t("Starts in")}>
            <Segmented
              label={t("Theme for whoever has not chosen")}
              value={draft.theme}
              onChange={(theme) => change({ theme })}
              options={APPEARANCE_THEMES.map((value) => ({
                value,
                ...THEME()[value],
              }))}
            />
            <p className="text-subtle-foreground mt-2 text-xs">
              {t("Each person can still pick their own.")}
            </p>
          </Section>
          <Section id="language" title={t("Language")}>
            <LanguageSelect
              value={draft.language}
              unset={t("As their browser asks")}
              label={t("Language for whoever has not chosen")}
              onChange={(language) => change({ language })}
            />
          </Section>
          <Section id="link" title={t("Shared link")}>
            <LinkPreview look={shown} change={change} host={host} />
          </Section>
          <Section id="sign-in" title={t("Sign-in page")}>
            <SignInPicture look={shown} change={change} />
          </Section>
          <Section id="github" title={t("GitHub links")}>
            <Switch
              checked={draft.showGithub}
              onCheckedChange={(showGithub) => change({ showGithub })}
              aria-label={t("Show the links to GitHub")}
            />
          </Section>
          <Section
            title={t("Privacy policy")}
            description={t("Meta asks for one.")}
            bodyClassName="max-w-xs gap-4"
          >
            <Field id="operator-name" label={t("Company")}>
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
              label={t("Email for questions about data")}
              action={
                appearance.operatorName && appearance.operatorEmail ? (
                  <Link
                    href="/privacy-policy"
                    target="_blank"
                    className="text-muted-foreground hover:text-foreground text-xs"
                  >
                    {t("See the page")}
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
            {t("Your role can only look at this.")}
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
