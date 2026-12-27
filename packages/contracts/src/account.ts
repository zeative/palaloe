/** Signing in, your own account, and the team that shares the inbox. */
import { z } from "zod";

/**
 * Everyone on the team works the inbox and its settings. Only an owner adds,
 * changes or removes people.
 */
export const TEAM_ROLES = ["OWNER", "ADMIN"] as const;
export type TRole = (typeof TEAM_ROLES)[number];

/** A person on the team, as every endpoint shows them: never a password. */
export type TUser = {
  id: string;
  fullName: string;
  email: string;
  role: TRole;
  createdAt: string;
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
  /** Whether "Forgot your password?" can send an email. */
  passwordReset: boolean;
};

export const createOwnerSchema = z.strictObject({
  /**
   * From the API's log. It proves the person can see the server, so a stranger
   * who finds a new install first cannot take it.
   */
  code: z.string().trim().min(1, "Enter the setup code").max(100),
  fullName,
  email,
  password: newPassword,
});
export type TCreateOwnerRequest = z.input<typeof createOwnerSchema>;

/** What the API hands the web app's server, which keeps `token` in a cookie. */
export type TSession = {
  user: TUser;
  token: string;
  expiresAt: string;
};

export const updateProfileSchema = z
  .strictObject({ fullName, email })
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
  role: z.enum(TEAM_ROLES),
  /** The first password, handed over by the owner; they can change it. */
  password: newPassword,
});
export type TAddMemberRequest = z.input<typeof addMemberSchema>;

export const updateMemberSchema = z
  .strictObject({
    fullName,
    email,
    role: z.enum(TEAM_ROLES),
    password: newPassword,
  })
  .partial();
export type TUpdateMemberRequest = z.input<typeof updateMemberSchema>;
