import {
  apiPaths,
  changePasswordSchema,
  createOwnerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  updateProfileSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf, signedIn } from "$lib/access";
import { bodyOf, send, withBody } from "$lib/http";
import { ok } from "$lib/result";
import { throttleGuesses } from "$lib/throttle";
import { log } from "$pkg/logger";
import * as Auth from "./service";
import * as Sessions from "./sessions";
import * as Setup from "./setup";

const paths = apiPaths.auth;
const router = new Hono();

router.get(paths.setup, async (c) => send(c, await Setup.status()));

router.post(
  paths.setup,
  throttleGuesses(),
  withBody(createOwnerSchema),
  async (c) =>
    send(
      c,
      await Setup.createOwner(bodyOf(c, createOwnerSchema)),
      "The owner's account is ready",
      201
    )
);

router.post(
  paths.session,
  throttleGuesses(),
  withBody(signInSchema),
  async (c) =>
    send(
      c,
      await Auth.signIn(bodyOf(c, signInSchema), c.req.header("user-agent")),
      "Signed in",
      201
    )
);

router.get(paths.session, signedIn, (c) =>
  send(c, ok({ user: Sessions.callerView(callerOf(c)) }))
);

router.delete(paths.session, signedIn, async (c) => {
  await Sessions.end(callerOf(c).sessionId);
  return send(c, ok(null), "Signed out");
});

router.patch(paths.me, signedIn, withBody(updateProfileSchema), async (c) =>
  send(
    c,
    await Auth.updateProfile(callerOf(c), bodyOf(c, updateProfileSchema)),
    "Profile saved"
  )
);

router.put(
  paths.password,
  signedIn,
  throttleGuesses(),
  withBody(changePasswordSchema),
  async (c) =>
    send(
      c,
      await Auth.changePassword(callerOf(c), bodyOf(c, changePasswordSchema)),
      "Password changed"
    )
);

router.post(
  paths.forgotPassword,
  throttleGuesses(),
  withBody(forgotPasswordSchema),
  (c) => {
    const { email } = bodyOf(c, forgotPasswordSchema);
    // Not awaited: waiting would tell the caller whether the email exists.
    Auth.requestReset(email).catch((error) =>
      log.error("The password reset email was not sent", { error })
    );
    return send(
      c,
      ok(null),
      "If that email has an account, a reset link is on its way"
    );
  }
);

router.post(
  paths.resetPassword,
  throttleGuesses(),
  withBody(resetPasswordSchema),
  async (c) =>
    send(
      c,
      await Auth.resetPassword(bodyOf(c, resetPasswordSchema)),
      "Password changed. Sign in with the new one."
    )
);

export default router;
