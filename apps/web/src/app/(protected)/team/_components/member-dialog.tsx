"use client";

import {
  OWNER,
  type TUser,
  addMemberSchema,
  isWithin,
  updateMemberSchema,
} from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { AccessStrip } from "@/components/access-strip";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PasswordInput } from "@/components/user-shared";
import { roleName } from "@/constants/features";
import { t } from "@/i18n";
import { TEAM_KEY, addMember, updateMember } from "@/services/account";
import { useRoles } from "@/services/roles";
import { useAuth } from "@/stores/auth";
import type { TApiError } from "@/utils/api";

/** Editing leaves the password as it is while the field is empty. */
const editSchema = updateMemberSchema
  .required({ fullName: true, email: true, role: true })
  .extend({
    password: z.union([z.literal(""), addMemberSchema.shape.password]),
  });
type TValues = z.input<typeof editSchema>;

export function MemberDialog({
  member,
  isSelf,
  onClose,
}: {
  /** Null to add someone. */
  member: TUser | null;
  isSelf: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const { user } = useAuth();
  const { data: all = [] } = useRoles();
  // Nobody hands out more than they have; one they have already stays listed.
  const roles = all.filter(
    ({ id, access, channels }) =>
      user.role === OWNER ||
      id === member?.role ||
      (id !== OWNER &&
        isWithin(access, user.access) &&
        (user.channels === null ||
          !!channels?.every((one) => user.channels?.includes(one)))),
  );
  const form = useForm<TValues>({
    resolver: zodResolver(member ? editSchema : addMemberSchema),
    defaultValues: {
      fullName: member?.fullName ?? "",
      email: member?.email ?? "",
      role: member?.role ?? "",
      password: "",
    },
  });
  const save = useMutation({
    mutationFn: ({ password, ...values }: TValues) =>
      member
        ? updateMember({
            id: member.id,
            ...values,
            ...(password ? { password } : {}),
          })
        : addMember({ ...values, password }),
    onSuccess: ({ fullName }) => {
      void client.invalidateQueries({ queryKey: TEAM_KEY });
      toast.success(
        member ? t("Saved") : t("{name} can sign in now", { name: fullName }),
      );
      onClose();
    },
    onError: (error) => {
      const { message, errors } = error as unknown as TApiError;
      const field = errors[0]?.field;
      if (field && field in form.getValues())
        form.setError(field as keyof TValues, { message });
      else toast.error(message);
    },
  });

  const access = (id: string | undefined) => {
    const role = roles.find((one) => one.id === id);
    return role ? <AccessStrip access={role.access} className="pt-1" /> : null;
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {member ? member.fullName : t("Add someone")}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form
            id="member"
            onSubmit={form.handleSubmit((values) => save.mutate(values))}
            className="flex flex-col gap-4"
            noValidate
          >
            <FormField
              control={form.control}
              name="fullName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("Name")}</FormLabel>
                  <FormControl>
                    <Input autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input type="email" autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {isSelf ? null : (
              <>
                <FormField
                  control={form.control}
                  name="role"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("Role")}</FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={t("Choose one")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {roles.map(({ id, name }) => (
                            <SelectItem key={id} value={id}>
                              {roleName(id, name)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {access(field.value)}
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {member ? t("New password") : t("Password")}
                      </FormLabel>
                      <FormControl>
                        <PasswordInput autoComplete="new-password" {...field} />
                      </FormControl>
                      <FormDescription>
                        {member
                          ? t("Empty keeps the current one")
                          : t("Pass it on yourself; they can change it")}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}
          </form>
        </Form>
        <DialogFooter>
          <DialogCancel onClick={onClose} disabled={save.isPending} />
          <Button
            type="submit"
            form="member"
            size="sm"
            isLoading={save.isPending}
          >
            {member ? t("Save") : t("Add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
