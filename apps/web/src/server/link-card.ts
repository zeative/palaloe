import "server-only";
import {
  type TAppearance,
  type TBrandPicture,
  apiUrl,
} from "@palaloe/contracts";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { createElement } from "react";
import { LINK_CARD, LinkCard, linkCardVersion } from "@/components/link-card";
import { callApi } from "./session";

/** Read from this folder of the app: Next.js brings it along for this line. */
const font = (name: string) =>
  readFile(path.join(process.cwd(), "src/styles/fonts", name));

async function dataUrl(picture: TBrandPicture): Promise<string | null> {
  const response = await callApi(apiUrl.appearance.picture(picture));
  if (!response.ok) return null;
  const type = response.headers.get("content-type") ?? "image/png";
  const bytes = Buffer.from(await response.arrayBuffer());
  return `data:${type};base64,${bytes.toString("base64")}`;
}

async function draw(look: TAppearance): Promise<ArrayBuffer> {
  const [medium, bold, logo] = await Promise.all([
    font("Figtree-Medium.ttf"),
    font("Figtree-ExtraBold.ttf"),
    look.logo ? dataUrl("logo") : look.icon ? dataUrl("icon") : null,
  ]);
  return new ImageResponse(
    createElement(LinkCard, { look, logo, font: "Figtree" }),
    {
      ...LINK_CARD,
      fonts: [
        { name: "Figtree", data: medium, weight: 500, style: "normal" },
        { name: "Figtree", data: bold, weight: 800, style: "normal" },
      ],
    },
  ).arrayBuffer();
}

/** Drawing takes a moment and some memory: the last one is kept. */
let last: { version: string; png: Promise<ArrayBuffer> } | null = null;

export function linkCardPng(look: TAppearance): Promise<ArrayBuffer> {
  const version = linkCardVersion(look);
  if (last?.version !== version) {
    const png = draw(look);
    last = { version, png };
    // One that failed is tried again by whoever asks next.
    png.catch(() => {
      if (last?.png === png) last = null;
    });
  }
  return last!.png;
}
