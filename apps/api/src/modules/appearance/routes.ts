import {
  apiPaths,
  setLogoSchema,
  updateAppearanceSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { only, signedIn } from "$lib/access";
import { bodyOf, refuse, send, withBody } from "$lib/http";
import * as Appearance from "./service";

const paths = apiPaths.appearance;
const router = new Hono();

// Public: the sign-in page looks the part before anyone has signed in.
router.get(paths.root, async (c) => send(c, await Appearance.get()));
router.get(paths.logo, async (c) => {
  const png = await Appearance.logo();
  if (!png) return refuse(c, 404, "This install has no logo of its own");
  // Its address changes with every new logo (TAppearance.logo).
  return c.body(png, 200, {
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=31536000, immutable",
  });
});

router.put(
  paths.root,
  signedIn,
  only("OWNER"),
  withBody(updateAppearanceSchema),
  async (c) =>
    send(c, await Appearance.update(bodyOf(c, updateAppearanceSchema)), "Saved")
);
router.put(
  paths.logo,
  signedIn,
  only("OWNER"),
  withBody(setLogoSchema),
  async (c) =>
    send(c, await Appearance.setLogo(bodyOf(c, setLogoSchema).png), "Saved")
);
router.delete(paths.logo, signedIn, only("OWNER"), async (c) =>
  send(c, await Appearance.removeLogo(), "Saved")
);

export default router;
