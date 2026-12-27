import {
  apiPaths,
  changePasswordSchema,
  createOwnerSchema,
  forgotPasswordSchema,
  passkeyAnswerSchema,
  proofSchema,
  resetPasswordSchema,
  signInCodeSchema,
  signInSchema,
  twoStepSchema,
  updateProfileSchema,
} from "@palaloe/contracts";
import { type Context, Hono } from "hono";
import { askProof, callerOf, isProven, proven, signedIn } from "$lib/access";
import { bodyOf, idOf, send, withBody } from "$lib/http";
import { ok } from "$lib/result";
import { throttleGuesses } from "$lib/throttle";
import * as Appearance from "$modules/appearance/service";
import { log } from "$pkg/logger";
import * as Passkeys from "./passkeys";
import * as Auth from "./service";
import * as Sessions from "./sessions";
import * as Setup from "./setup";
import * as TwoStep from "./two-step";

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
    send(c, await Auth.signIn(bodyOf(c, signInSchema)), "Signed in", 201)
);
router.post(
  paths.sessionCode,
  throttleGuesses(),
  withBody(signInCodeSchema),
  async (c) =>
    send(
      c,
      await Auth.signInWithCode(bodyOf(c, signInCodeSchema)),
      "Signed in",
      201
    )
);

/** Where the browser is, which is part of what a passkey signs. */
const originOf = (c: Context) => c.req.header("origin");
router.post(paths.passkeyAsk, throttleGuesses(30), async (c) =>
  send(c, await Passkeys.ask(originOf(c)))
);
router.post(
  paths.sessionPasskey,
  throttleGuesses(),
  withBody(passkeyAnswerSchema),
  async (c) =>
    send(
      c,
      await Auth.signInWithPasskey(bodyOf(c, passkeyAnswerSchema)),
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

router.patch(paths.me, signedIn, withBody(updateProfileSchema), async (c) => {
  const caller = callerOf(c);
  const data = bodyOf(c, updateProfileSchema);
  // A new address gets the next reset link: with it goes the account.
  const isMoving = data.email !== undefined && data.email !== caller.email;
  if (isMoving && !isProven(caller)) return askProof(c);
  return send(c, await Auth.updateProfile(caller, data), "Profile saved");
});

router.post(
  paths.proof,
  signedIn,
  throttleGuesses(),
  withBody(proofSchema),
  async (c) =>
    send(c, await Auth.prove(callerOf(c), bodyOf(c, proofSchema)), "Confirmed")
);

router.get(paths.ways, signedIn, async (c) =>
  send(c, await Auth.ways(callerOf(c)))
);
router.delete(paths.devices, signedIn, async (c) =>
  send(c, await Auth.signOutDevices(callerOf(c)), "Signed out elsewhere")
);
router.delete(paths.deviceById, signedIn, async (c) =>
  send(c, await Auth.signOutDevices(callerOf(c), idOf(c)), "Signed out")
);

router.post(paths.passkeyNew, signedIn, proven, async (c) =>
  send(
    c,
    await Passkeys.startAdding(
      callerOf(c),
      originOf(c),
      await Appearance.installName()
    )
  )
);
router.post(
  paths.passkeys,
  signedIn,
  proven,
  withBody(passkeyAnswerSchema),
  async (c) =>
    send(
      c,
      await Passkeys.add(callerOf(c), bodyOf(c, passkeyAnswerSchema)),
      "Passkey added",
      201
    )
);
router.delete(paths.passkeyById, signedIn, proven, async (c) =>
  send(c, await Passkeys.remove(callerOf(c), idOf(c)), "Passkey removed")
);

router.post(paths.twoStep, signedIn, proven, async (c) => {
  c.header("Cache-Control", "no-store");
  return send(
    c,
    await TwoStep.start(callerOf(c), await Appearance.installName())
  );
});
router.put(
  paths.twoStep,
  signedIn,
  proven,
  throttleGuesses(),
  withBody(twoStepSchema),
  async (c) => {
    c.header("Cache-Control", "no-store");
    const { code } = bodyOf(c, twoStepSchema);
    return send(c, await TwoStep.turnOn(callerOf(c), code), "It is on");
  }
);
router.delete(paths.twoStep, signedIn, proven, async (c) =>
  send(c, await TwoStep.turnOff(callerOf(c).id), "It is off")
);
router.post(paths.recoveryCodes, signedIn, proven, async (c) => {
  c.header("Cache-Control", "no-store");
  return send(c, await TwoStep.renewCodes(callerOf(c)));
});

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
