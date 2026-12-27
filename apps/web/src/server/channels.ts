import "server-only";
import {
  type TCrmChannel,
  type TPage,
  type TResponse,
  apiUrl,
} from "@palaloe/contracts";
import { callApi, sessionToken } from "./session";

/**
 * The accounts someone added, for the first paint of the rail. Undefined when
 * the API does not say: the page asks again by itself.
 */
export async function addedAccounts(): Promise<TCrmChannel[] | undefined> {
  const token = await sessionToken();
  if (!token) return undefined;
  const response = await callApi(apiUrl.crm.channels, { token }).catch(
    () => null,
  );
  if (!response?.ok) return undefined;
  const body = (await response.json()) as TResponse<TPage<TCrmChannel>>;
  return body.content?.entries;
}
