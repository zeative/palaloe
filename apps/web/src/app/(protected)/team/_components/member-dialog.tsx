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
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { AccessStrip } from "@/components/access-strip";
import { ChannelPicker } from "@/components/channel-picker";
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
import { useChannels } from "@/services/channels";
import { useRoles } from "@/services/roles";
import { useAuth } from "@/stores/auth";
import type { TApiError } from "@/utils/api";

/** Editing leaves the password as it is while the field is empty. */
const editSchema = updateMemberSchema
  .required({ fullName: true, email: true, role: true, channels: true })
  .extend({
    password: z.union([z.literal(""), addMemberSchema.shape.password]),
  });
const addSchema = addMemberSchema.extend({
  channels: editSchema.shape.channels,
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
  const { data: accounts = [] } = useChannels();
  const hasChoice = accounts.some(({ sample }) => !sample);
  // Nobody hands out more than they have; one they have already stays listed.
  const roles = all.filter(
    ({ id, access }) =>
      user.role === OWNER ||
      id === member?.role ||
      (id !== OWNER && isWithin(access, user.access)),
  );
  const form = useForm<TValues>({
    resolver: zodResolver(member ? editSchema : addSchema),
    defaultValues: {
      fullName: member?.fullName ?? "",
      email: member?.email ?? "",
      role: member?.role ?? "",
      // Of someone new it is asked; with no account there is nothing to ask.
      channels: member ? member.ownChannels : hasChoice ? [] : null,
      password: "",
    },
  });
  const save = useMutation({
    mutationFn: ({ password, channels, ...values }: TValues) =>
      member
        ? updateMember({
            id: member.id,
            ...values,
            ...(isSelf ? {} : { channels }),
            ...(password ? { password } : {}),
          })
        : addMember({ ...values, channels, password }),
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

  const roleId = useWatch({ control: form.control, name: "role" });
  const isOwner = roleId === OWNER;
  /** Of a role that is kept to some, only those are to choose from. */
  const channelsOf = (role: string) =>
    all.find(({ id }) => id === role)?.channels ?? null;
  const ofRole = channelsOf(roleId);
  const mayHaveAll =
    user.channels === null ||
    !!ofRole?.every((one) => user.channels?.includes(one));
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
            onSubmit={(event) => {
              // The owner has every channel, whatever was chosen before.
              if (isOwner) form.setValue("channels", null);
              void form.handleSubmit((values) => save.mutate(values))(event);
            }}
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
                        onValueChange={(next) => {
                          field.onChange(next);
                          const theirs = channelsOf(next);
                          const chosen = form.getValues("channels");
                          if (theirs && chosen)
                            form.setValue(
                              "channels",
                              chosen.filter((one) => theirs.includes(one)),
                            );
                        }}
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
                {hasChoice && !isOwner ? (
                  <FormField
                    control={form.control}
                    name="channels"
                    render={({ field }) => (
                      <FormItem>
                        <p id="member-channels" className="text-sm font-medium">
                          {t("Channels")}
                        </p>
                        <ChannelPicker
                          labelledBy="member-channels"
                          value={field.value}
                          onChange={field.onChange}
                          mayHaveAll={mayHaveAll}
                          only={ofRole}
                        />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ) : null}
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
