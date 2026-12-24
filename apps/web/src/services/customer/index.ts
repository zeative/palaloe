import type { TResponse } from "@palaloe/contracts";
import { api, getError } from "@/utils/api";
import { apiUrl, type TCrmCustomerLink } from "@palaloe/contracts";

/** The store customer behind a CRM contact, matched by WhatsApp number and email. */
export const getContactCustomer = async (contactId: string) => {
  try {
    const response = await api.get<TResponse<TCrmCustomerLink>>(
      apiUrl.crm.contactCustomer(contactId),
    );
    return response.data;
  } catch (error) {
    throw getError(error);
  }
};
