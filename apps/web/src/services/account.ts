import {
  type TAddMemberRequest,
  type TChangePasswordRequest,
  type TCreateOwnerRequest,
  type TProofRequest,
  type TRecoveryCodes,
  type TResetPasswordRequest,
  type TResponse,
  type TSecondStep,
  type TSignInCodeRequest,
  type TSignInRequest,
  type TSignInWays,
  type TTwoStepRequest,
  type TTwoStepStart,
  type TUpdateMemberRequest,
  type TUpdateProfileRequest,
  type TUser,
  apiUrl,
} from "@palaloe/contracts";
import { signWithPasskey } from "@/services/passkeys";
import { call, leaveTo, request } from "@/utils/api";

/**
 * Signing in and out go to this app's own server, which keeps the session. Null:
 * they are in. Otherwise it is the ticket for the second step.
 */
const enter = async (path: string, data: unknown) => {
  const { content } = await call<TResponse<TSecondStep | { user: TUser }>>(
    "post",
    path,
    data,
  );
  return content && "ticket" in content ? content.ticket : null;
};
export const signIn = (data: TSignInRequest) => enter("/api/session", data);
export const signInWithCode = (data: TSignInCodeRequest) =>
  enter("/api/session/code", data);
export const signInWithPasskey = async () =>
  enter("/api/session/passkey", await signWithPasskey());

/** Makes the owner of a new install, and signs them in. */
export async function createOwner(data: TCreateOwnerRequest): Promise<void> {
  const { email } = await request<TUser>("post", apiUrl.auth.setup, data);
  await signIn({ email, password: data.password });
}

/** Leaves whatever happens: the server drops the cookie either way. */
export async function signOut(): Promise<void> {
  await fetch("/api/session", { method: "DELETE" }).catch(() => undefined);
  leaveTo("/login");
}

export const updateProfile = (data: TUpdateProfileRequest) =>
  request<TUser>("patch", apiUrl.auth.me, data);
export const changePassword = (data: TChangePasswordRequest) =>
  request<null>("put", apiUrl.auth.password, data);
export const requestPasswordReset = (email: string) =>
  request<null>("post", apiUrl.auth.forgotPassword, { email });
export const resetPassword = (data: TResetPasswordRequest) =>
  request<null>("post", apiUrl.auth.resetPassword, data);

/** Says that it is still them. */
export const prove = (data: TProofRequest) =>
  request<null>("post", apiUrl.auth.proof, data);

export const WAYS_KEY = ["sign-in-ways"] as const;
export const getWays = () => request<TSignInWays>("get", apiUrl.auth.ways);
export const removePasskey = (id: string) =>
  request<null>("delete", apiUrl.auth.passkeyById(id));
export const startTwoStep = () =>
  request<TTwoStepStart>("post", apiUrl.auth.twoStep);
export const turnOnTwoStep = (data: TTwoStepRequest) =>
  request<TRecoveryCodes>("put", apiUrl.auth.twoStep, data);
export const turnOffTwoStep = () =>
  request<null>("delete", apiUrl.auth.twoStep);
export const renewRecoveryCodes = () =>
  request<TRecoveryCodes>("post", apiUrl.auth.recoveryCodes);
/** One device, or without an id every other one. */
export const signOutDevice = (id?: string) =>
  request<null>(
    "delete",
    id ? apiUrl.auth.deviceById(id) : apiUrl.auth.devices,
  );

export const TEAM_KEY = ["team"] as const;
export const listTeam = () => request<TUser[]>("get", apiUrl.team.list);
export const addMember = (data: TAddMemberRequest) =>
  request<TUser>("post", apiUrl.team.list, data);
export const updateMember = ({
  id,
  ...data
}: TUpdateMemberRequest & { id: string }) =>
  request<TUser>("patch", apiUrl.team.byId(id), data);
export const removeMember = (id: string) =>
  request<null>("delete", apiUrl.team.byId(id));
export const turnOffTwoStepOf = (id: string) =>
  request<null>("delete", apiUrl.team.twoStep(id));
