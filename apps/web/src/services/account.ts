import {
  type TAddMemberRequest,
  type TChangePasswordRequest,
  type TCreateOwnerRequest,
  type TResetPasswordRequest,
  type TSignInRequest,
  type TUpdateMemberRequest,
  type TUpdateProfileRequest,
  type TUser,
  apiUrl,
} from "@palaloe/contracts";
import { call, leaveTo, request } from "@/utils/api";

/** Signing in and out go to this app's own server, which keeps the session. */
export async function signIn(data: TSignInRequest): Promise<void> {
  await call("post", "/api/session", data);
}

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
