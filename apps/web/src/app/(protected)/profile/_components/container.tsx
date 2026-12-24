"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { toast } from "sonner";
import { Icon } from "@iconify/react";
import { useMutation } from "@tanstack/react-query";
import { type TUser, updateProfileSchema } from "@palaloe/contracts";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/analytics/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/stores/auth";
import { cn } from "@/utils/classname";
import {
  Initial,
  RoleBadge,
  errorMessage,
  formatWib,
} from "@/components/user-shared";
import { updateProfile } from "@/services/account";

const schema = updateProfileSchema.required();

type FormValues = z.input<typeof schema>;

const ROW =
  "flex flex-col gap-3 space-y-0 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6";

function ReadRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={ROW}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description ? (
          <p className="text-muted-foreground text-xs">{description}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-sm sm:justify-end">
        {children}
      </div>
    </div>
  );
}

const toValues = ({ fullName, email }: TUser): FormValues => ({
  fullName,
  email,
});

function PersonalInfo({
  profile,
  onDirtyChange,
}: {
  profile: TUser;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { setUser } = useAuth();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(profile),
  });
  const { isDirty } = form.formState;

  // Refetches only refresh the form when there are no unsaved edits to overwrite.
  useEffect(() => {
    if (!form.formState.isDirty) form.reset(toValues(profile));
  }, [profile, form]);

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const save = useMutation({ mutationFn: updateProfile });

  const onSubmit = form.handleSubmit((values) => {
    const fullName = values.fullName.trim();
    const email = values.email.trim();
    const payload = {
      ...(fullName !== profile.fullName ? { fullName } : {}),
      ...(email !== profile.email ? { email } : {}),
    };
    save.mutate(payload, {
      onSuccess: (updated) => {
        setUser(updated);
        form.reset(toValues(updated));
        toast.success("Profile saved");
      },
      onError: (err) => {
        const message = errorMessage(err);
        if (payload.email && /email/i.test(message))
          form.setError("email", { message }, { shouldFocus: true });
        else
          toast.error(
            "Couldn't save your profile. Your edits are still here.",
            { description: message },
          );
      },
    });
  });

  return (
    <Form {...form}>
      <form
        onSubmit={onSubmit}
        className="flex h-full flex-col gap-6"
        noValidate
      >
        <SectionCard
          title="Personal info"
          description="How you appear to your team, and the email you sign in with."
        >
          <div className="flex flex-col divide-y">
            <FormField
              control={form.control}
              name="fullName"
              render={({ field }) => (
                <FormItem className={ROW}>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <FormLabel className="text-sm font-medium">
                      Full name
                    </FormLabel>
                    <FormDescription className="text-xs">
                      Shown on conversations you handle.
                    </FormDescription>
                  </div>
                  <div className="flex w-full flex-col gap-1 sm:w-64">
                    <FormControl>
                      <Input autoComplete="name" className="h-9" {...field} />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </div>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem className={ROW}>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <FormLabel className="text-sm font-medium">Email</FormLabel>
                    <FormDescription className="text-xs">
                      Changing it changes the address you sign in with.
                    </FormDescription>
                  </div>
                  <div className="flex w-full flex-col gap-1 sm:w-64">
                    <FormControl>
                      <Input
                        type="email"
                        autoComplete="email"
                        className="h-9"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </div>
                </FormItem>
              )}
            />
            <ReadRow label="Role" description="Only an owner can change it.">
              <RoleBadge role={profile.role} />
            </ReadRow>
            {formatWib(profile.createdAt) ? (
              <ReadRow label="Member since">
                <span className="text-muted-foreground tabular-nums">
                  {formatWib(profile.createdAt)?.split(",")[0]}
                </span>
              </ReadRow>
            ) : null}
          </div>
        </SectionCard>

        <div
          className={cn(
            "bg-card sticky bottom-4 z-10 flex flex-col gap-3 rounded-xl border px-4 py-3 shadow-sm transition-opacity sm:flex-row sm:items-center sm:justify-between",
            !isDirty && !save.isPending && "hidden",
          )}
          inert={!isDirty && !save.isPending}
        >
          <span className="flex items-center gap-2 text-sm">
            <Icon
              icon="lucide:circle-dot"
              className="text-warning size-4"
              aria-hidden
            />
            Unsaved changes to your profile
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={save.isPending}
              onClick={() => form.reset(toValues(profile))}
            >
              Discard
            </Button>
            <Button type="submit" size="sm" disabled={save.isPending}>
              <Icon
                icon={save.isPending ? "lucide:loader-2" : "lucide:save"}
                className={cn("size-4", save.isPending && "animate-spin")}
                aria-hidden
              />
              {save.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      </form>
    </Form>
  );
}

export default function Container() {
  const router = useRouter();
  const { user } = useAuth();
  const [dirty, setDirty] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  return (
    <section className="flex w-full flex-col gap-6">
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <Initial
              name={user.fullName}
              email={user.email}
              className="size-10 text-sm"
            />
            Profile
          </span>
        }
        description="Your account details and password."
        className="pb-0"
      />

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <PersonalInfo profile={user} onDirtyChange={setDirty} />

        <SectionCard
          title="Security"
          description="Keep your account protected."
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium">Password</span>
              <p className="text-muted-foreground text-xs">
                Changing it signs you out on every other device.
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link
                href="/change-password"
                onClick={(e) => {
                  if (!dirty) return;
                  e.preventDefault();
                  setLeaveTo("/change-password");
                }}
              >
                <Icon icon="lucide:key-round" className="size-4" aria-hidden />
                Change password
              </Link>
            </Button>
          </div>
        </SectionCard>
      </div>

      <AlertDialog
        open={!!leaveTo}
        onOpenChange={(open) => !open && setLeaveTo(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes to your name or email haven&apos;t been saved and
              will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (leaveTo) router.push(leaveTo);
                setLeaveTo(null);
              }}
            >
              Discard and leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
