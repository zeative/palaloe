import { z } from "zod";
import { fieldValuesSchema, type TFieldValues } from "./fields";

/** Who a contact works for or buys for. */

const line = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

const companyFields = {
  name: z.string().trim().min(1, "Give it a name").max(120),
  website: line(300),
  phone: line(40),
  address: line(500),
  fields: fieldValuesSchema,
};
export const addCompanySchema = z
  .strictObject(companyFields)
  .partial()
  .required({ name: true });
export type TAddCompanyRequest = z.input<typeof addCompanySchema>;
export const changeCompanySchema = z.strictObject(companyFields).partial();
export type TChangeCompanyRequest = z.input<typeof changeCompanySchema>;

/** Named on whatever belongs to it. */
export type TCompanyRef = { id: string; name: string };
export type TCompany = TCompanyRef & {
  website: string | null;
  phone: string | null;
  address: string | null;
  fields: TFieldValues;
  /** How many contacts are with it. */
  contacts: number;
  createdAt: string;
  updatedAt: string;
};
