"use client";

import {
  TEAM_ROLES,
  type TUser,
  addMemberSchema,
  updateMemberSchema,
} from "@palaloe/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { ROLE_META } from "@/constants/roles";
import { TEAM_KEY, addMember, updateMember } from "@/services/account";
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
  const form = useForm<TValues>({
    resolver: zodResolver(member ? editSchema : addMemberSchema),
    defaultValues: {
      fullName: member?.fullName ?? "",
      email: member?.email ?? "",
      role: member?.role ?? "ADMIN",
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
        member ? `Saved ${fullName}` : `${fullName} can sign in now`,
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

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {member ? `Edit ${member.fullName}` : "Add someone"}
          </DialogTitle>
          <DialogDescription>
            {member
              ? "Changes apply from their next click."
              : "Give them the email and password yourself: no invitation is sent."}
          </DialogDescription>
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
                  <FormLabel>Name</FormLabel>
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
                      <FormLabel>Role</FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {TEAM_ROLES.map((role) => (
                            <SelectItem key={role} value={role}>
                              {ROLE_META[role].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormDescription>
                        {ROLE_META[field.value].can}.
                      </FormDescription>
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
                        {member ? "New password" : "Password"}
                      </FormLabel>
                      <FormControl>
                        <PasswordInput autoComplete="new-password" {...field} />
                      </FormControl>
                      <FormDescription>
                        {member
                          ? "Leave empty to keep the current one. A new one signs them out everywhere."
                          : "They can change it from their profile."}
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
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="member" disabled={save.isPending}>
            {save.isPending ? "Saving…" : member ? "Save" : "Add to the team"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
