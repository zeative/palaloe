import {
  apiPaths,
  isBrandPicture,
  setBrandPictureSchema,
  updateAppearanceSchema,
} from "@palaloe/contracts";
import { type Context, Hono } from "hono";
import { may, signedIn } from "$lib/access";
import { bodyOf, refuse, send, withBody } from "$lib/http";
import * as Appearance from "./service";

const paths = apiPaths.appearance;
const router = new Hono();

const which = (c: Context) => {
  const picture = c.req.param("picture") ?? "";
  return isBrandPicture(picture) ? picture : null;
};
const unknown = (c: Context) => refuse(c, 404, "There is no such picture");

// Public: the sign-in page looks the part before anyone has signed in.
router.get(paths.root, async (c) => send(c, await Appearance.get()));
router.get(paths.picture, async (c) => {
  const name = which(c);
  const picture = name && (await Appearance.picture(name));
  if (!picture) return unknown(c);
  // Its address changes with every new one (TAppearance).
  return c.body(picture.bytes, 200, {
    "Content-Type": picture.type,
    "Cache-Control": "public, max-age=31536000, immutable",
  });
});

router.put(
  paths.root,
  signedIn,
  may("app"),
  withBody(updateAppearanceSchema),
  async (c) =>
    send(c, await Appearance.update(bodyOf(c, updateAppearanceSchema)), "Saved")
);
router.put(
  paths.picture,
  signedIn,
  may("app"),
  withBody(setBrandPictureSchema),
  async (c) => {
    const name = which(c);
    if (!name) return unknown(c);
    const { picture } = bodyOf(c, setBrandPictureSchema);
    return send(c, await Appearance.setPicture(name, picture), "Saved");
  }
);
router.delete(paths.picture, signedIn, may("app"), async (c) => {
  const name = which(c);
  return name
    ? send(c, await Appearance.removePicture(name), "Saved")
    : unknown(c);
});

export default router;
