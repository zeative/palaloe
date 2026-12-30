"use client";

import {
  LINK_TEXT_MAX,
  LINK_TITLE_MAX,
  type TAppearance,
} from "@palaloe/contracts";
import { AppMark } from "@/components/app-mark";
import { AppIcon } from "@/components/brand";
import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { LINK_CARD, LinkCard, isPlain, linkSays } from "@/components/link-card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { pictureUrl } from "@/constants/brand";
import { t } from "@/i18n";
import { toneSwatch } from "@/utils/palette";
import { PictureSlot } from "./picture-slot";

type TProps = {
  look: TAppearance;
  change: (patch: Partial<TAppearance>) => void;
};

/** On both grounds it will stand on, and as the tab's icon. */
export function Logos({ look, change }: TProps) {
  const icon = look.icon ?? look.logo;
  return (
    <div className="flex flex-wrap items-start gap-5 max-sm:gap-3">
      <PictureSlot
        picture="logo"
        label={t("Logo")}
        caption={t("Light")}
        value={look.logo}
        onChange={(logo) => change({ logo })}
        className="h-20 min-w-28 bg-white px-5 max-sm:min-w-24 max-sm:px-4"
      >
        <AppMark size={36} on="light" />
      </PictureSlot>
      <PictureSlot
        picture="logoDark"
        label={t("Logo in the dark theme")}
        caption={t("Dark")}
        value={look.logoDark}
        onChange={(logoDark) => change({ logoDark })}
        className="h-20 min-w-28 border-[#5a5a62] bg-[#18181b] px-5 max-sm:min-w-24 max-sm:px-4"
      >
        <AppMark size={36} on="dark" />
      </PictureSlot>
      <PictureSlot
        picture="icon"
        label={t("Icon of the tab and the home screen")}
        caption={t("Tab icon")}
        value={look.icon}
        onChange={(value) => change({ icon: value })}
        className="size-20 bg-white"
      >
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pictureUrl(look.icon ? "icon" : "logo", icon)}
            alt=""
            className="size-9 object-contain"
          />
        ) : (
          <AppIcon size={36} />
        )}
      </PictureSlot>
    </div>
  );
}

const CARD_WIDTH = 320;

/** The link as a chat shows it, and what it says. */
export function LinkPreview({ look, change, host }: TProps & { host: string }) {
  const { title, text } = linkSays(look);
  const standard = linkSays({ ...look, linkTitle: null, linkText: null });
  return (
    <div className="flex flex-col gap-5">
      <figure
        className="flex flex-col gap-2.5"
        style={{ width: CARD_WIDTH }}
        aria-label={t("The link in a chat")}
      >
        <PictureSlot
          picture="preview"
          label={t("Picture of the link")}
          value={look.preview}
          onChange={(preview) => change({ preview })}
          className="block text-left"
        >
          <span
            className="block overflow-hidden"
            style={{
              width: CARD_WIDTH - 2,
              height: Math.round(
                ((CARD_WIDTH - 2) * LINK_CARD.height) / LINK_CARD.width,
              ),
            }}
          >
            {look.preview || isPlain(look) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={
                  look.preview
                    ? pictureUrl("preview", look.preview)
                    : "/brand/link-preview.png"
                }
                alt=""
                className="size-full object-cover"
              />
            ) : (
              <span
                className="block origin-top-left"
                style={{
                  width: LINK_CARD.width,
                  height: LINK_CARD.height,
                  scale: `${(CARD_WIDTH - 2) / LINK_CARD.width}`,
                }}
              >
                <LinkCard
                  look={look}
                  logo={
                    look.logo
                      ? pictureUrl("logo", look.logo)
                      : look.icon && pictureUrl("icon", look.icon)
                  }
                  font="var(--font-figtree)"
                />
              </span>
            )}
          </span>
        </PictureSlot>
        <figcaption className="flex flex-col gap-0.5 px-1">
          <span className="line-clamp-2 text-sm font-semibold">{title}</span>
          <span className="text-muted-foreground line-clamp-2 text-xs">
            {text}
          </span>
          <span className="text-subtle-foreground mt-1 flex items-center gap-1.5 text-xs">
            <Icon
              icon="solar:link-minimalistic-2-linear"
              className="size-3.5 shrink-0"
              aria-hidden
            />
            <span className="truncate">{host}</span>
          </span>
        </figcaption>
      </figure>
      <div className="flex max-w-md flex-col gap-4">
        <Field
          id="link-title"
          label={t("Title")}
          counter={{ value: look.linkTitle?.length ?? 0, max: LINK_TITLE_MAX }}
        >
          <Input
            id="link-title"
            value={look.linkTitle ?? ""}
            maxLength={LINK_TITLE_MAX}
            placeholder={standard.title}
            onChange={(event) =>
              change({ linkTitle: event.target.value || null })
            }
          />
        </Field>
        <Field
          id="link-text"
          label={t("Description")}
          counter={{ value: look.linkText?.length ?? 0, max: LINK_TEXT_MAX }}
        >
          <Textarea
            id="link-text"
            rows={3}
            value={look.linkText ?? ""}
            maxLength={LINK_TEXT_MAX}
            placeholder={standard.text}
            onChange={(event) =>
              change({ linkText: event.target.value || null })
            }
          />
        </Field>
      </div>
    </div>
  );
}

/** The sign-in page in small, on their picture. */
export function SignInPicture({ look, change }: TProps) {
  return (
    <PictureSlot
      picture="signIn"
      label={t("Picture behind the sign-in form")}
      value={look.signIn}
      onChange={(signIn) => change({ signIn })}
      className="block"
    >
      <span
        className="grid h-32 w-56 place-items-center bg-cover bg-center"
        style={
          look.signIn
            ? { backgroundImage: `url("${pictureUrl("signIn", look.signIn)}")` }
            : { backgroundColor: toneSwatch(look).ground }
        }
      >
        <span
          className="flex w-20 flex-col gap-1.5 rounded-lg bg-white p-2.5 shadow-[0_4px_14px_rgb(0_0_0/14%)]"
          aria-hidden
        >
          <AppMark size={12} on="light" className="self-start" />
          <span className="mt-0.5 h-2.5 rounded-[3px] border border-[#dededa]" />
          <span className="h-2.5 rounded-[3px] border border-[#dededa]" />
          <span className="h-2.5 rounded-[3px] bg-[#1a1a19]" />
        </span>
      </span>
    </PictureSlot>
  );
}
