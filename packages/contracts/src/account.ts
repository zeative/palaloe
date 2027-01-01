/** Signing in, your own account, and the team that shares the inbox. */
import { z } from "zod";
import { LANGUAGE_CODES, type TLanguage } from "./language";
import type { TAccess } from "./roles";

/** A person on the team, as every endpoint shows them: never a password. */
export type TUser = {
  id: string;
  fullName: string;
  email: string;
  /** The id of a TTeamRole, OWNER for one. */
  role: string;
  roleName: string;
  access: TAccess;
  /** The accounts they work in, by id; null: every one there is. */
  channels: string[] | null;
  /** The ones chosen for them, before what their role allows of those. */
  ownChannels: string[] | null;
  createdAt: string;
  /** What they read the app in; null: the shop's, or their browser's. */
  language: TLanguage | null;
  /** Has a second step. In the team's list only, for whoever may change it. */
  hasTwoStep?: boolean;
};

export const PASSWORD_MIN_LENGTH = 8;

const fullName = z
  .string()
  .trim()
  .min(2, "Enter at least 2 characters")
  .max(120);
/** Stored in lower case, so one address is one account. */
const email = z
  .email("Enter a valid email, like name@company.com")
  .max(254)
  .transform((value) => value.toLowerCase());
const role = z.string().min(1, "Choose a role").max(40);
const channels = z
  .array(z.string().min(1).max(64))
  .min(1, "Choose at least one channel")
  .max(500)
  .nullable();
const newPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(200);

export const signInSchema = z.strictObject({
  email,
  password: z.string().min(1, "Enter your password").max(200),
});
export type TSignInRequest = z.input<typeof signInSchema>;

/** What someone who is not signed in may know about this install. */
export type TAuthStatus = {
  /** Nobody has an account yet: the first visitor makes the owner's. */
  needsOwner: boolean;
  /** The code that page asks for is SETUP_CODE, rather than one in the log. */
  codeInEnvironment: boolean;
  /** Whether "Forgot your password?" can send an email. */
  passwordReset: boolean;
  /** Someone here signs in with a passkey, so the page offers it. */
  passkeys: boolean;
};

export const createOwnerSchema = z.strictObject({
  /**
   * SETUP_CODE, or the one in the API's log. It proves the person runs the
   * server, so a stranger who finds a new install first cannot take it.
   */
  code: z.string().trim().min(1, "Enter the setup code").max(100),
  fullName,
  email,
  password: newPassword,
  /** Theirs from now on, and that of what an install starts with. */
  language: z.enum(LANGUAGE_CODES).optional(),
});
export type TCreateOwnerRequest = z.input<typeof createOwnerSchema>;

/** What the API hands the web app's server, which keeps `token` in a cookie. */
export type TSession = {
  user: TUser;
  token: string;
  expiresAt: string;
};
/** The password was right. The ticket comes back with a code. */
export type TSecondStep = { ticket: string };

const ticket = z.string().min(1).max(100);
export const signInCodeSchema = z.strictObject({
  ticket,
  /** Six digits from the app, or one of the recovery codes. */
  code: z.string().trim().min(6, "Enter the code").max(20),
});
export type TSignInCodeRequest = z.input<typeof signInCodeSchema>;

export const updateProfileSchema = z
  .strictObject({
    fullName,
    email,
    language: z.enum(LANGUAGE_CODES).nullable(),
  })
  .partial();
export type TUpdateProfileRequest = z.input<typeof updateProfileSchema>;

export const changePasswordSchema = z.strictObject({
  oldPassword: z.string().min(1, "Enter your current password").max(200),
  newPassword,
});
export type TChangePasswordRequest = z.input<typeof changePasswordSchema>;

export const forgotPasswordSchema = z.strictObject({ email });
export type TForgotPasswordRequest = z.input<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.strictObject({
  token: z.string().min(1).max(200),
  newPassword,
});
export type TResetPasswordRequest = z.input<typeof resetPasswordSchema>;

export const addMemberSchema = z.strictObject({
  fullName,
  email,
  role,
  channels: channels.default(null),
  /** The first password, handed over by the owner; they can change it. */
  password: newPassword,
});
export type TAddMemberRequest = z.input<typeof addMemberSchema>;

export const updateMemberSchema = z
  .strictObject({
    fullName,
    email,
    role,
    channels,
    password: newPassword,
  })
  .partial();
export type TUpdateMemberRequest = z.input<typeof updateMemberSchema>;

// --- Passkeys, the second step and where you are signed in ------------------------

/**
 * What the browser says of a passkey, in the words of WebAuthn's own JSON. The API
 * checks what is in it against the key; here only that it is one.
 */
const credential = z.looseObject({
  id: z.string().min(1).max(2_000),
  rawId: z.string().min(1).max(2_000),
  type: z.literal("public-key"),
  response: z.looseObject({ clientDataJSON: z.string().max(10_000) }),
});
/** The answer to a TPasskeyAsk: to sign in, to confirm it is you, or a new one. */
export const passkeyAnswerSchema = z.strictObject({ ticket, credential });
export type TPasskeyAnswer = z.input<typeof passkeyAnswerSchema>;
/** What the browser is asked, once: `options` go to WebAuthn as they are. */
export type TPasskeyAsk = {
  ticket: string;
  options: Record<string, unknown>;
};

/**
 * What only you may change asks who you are once more, unless you just said so. The
 * answer then has this status, and nothing was changed.
 */
export const PROOF_NEEDED = 428;
export const proofSchema = z.union([
  z.strictObject({
    password: z.string().min(1, "Enter your password").max(200),
  }),
  passkeyAnswerSchema,
]);
export type TProofRequest = z.input<typeof proofSchema>;

export type TSignedInDevice = {
  id: string;
  /** "Chrome on Windows"; null when the browser did not say. */
  device: string | null;
  isPhone: boolean;
  address: string | null;
  startedAt: string;
  seenAt: string;
  /** The one that asks. */
  isThis: boolean;
};
export type TPasskey = {
  id: string;
  /** Where it is kept: "Apple Passwords", or the device it was made on. */
  name: string;
  /** The address it opens. Another one now, and it is of no use. */
  host: string;
  addedAt: string;
  usedAt: string | null;
};
export type TSignInWays = {
  passkeys: TPasskey[];
  twoStep: { isOn: boolean; codesLeft: number };
  /** The latest first. */
  devices: TSignedInDevice[];
};

/** For an app that makes codes: to scan, or to type. */
export type TTwoStepStart = { link: string; secret: string };
export const twoStepSchema = z.strictObject({
  code: z
    .string()
    .transform((value) => value.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Enter the 6 digits")),
});
export type TTwoStepRequest = z.input<typeof twoStepSchema>;
/** Shown once. Each opens the account a single time, when the phone is gone. */
export type TRecoveryCodes = { codes: string[] };
