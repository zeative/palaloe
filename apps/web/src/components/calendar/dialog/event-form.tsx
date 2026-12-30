import { useState, type ComponentProps, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { t, tx } from "@/i18n";
import { format } from "@/i18n/dates";
import { cn } from "@/utils/classname";
import { colorOptions, eventColor } from "../calendar-tailwind-classes";
import { fromWib } from "../wib";

const TIME = /^\d{2}:\d{2}$/;

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

export const eventFormSchema = z
  .object({
    title: z.string().trim().min(1, "Add a title"),
    link: z
      .string()
      .trim()
      .refine(
        (v) => v === "" || isHttpUrl(v),
        "Enter a full link that starts with https://",
      ),
    startDate: z.string().min(1, "Pick a start date"),
    startTime: z.string().regex(TIME, "Enter a start time"),
    endDate: z.string().min(1, "Pick an end date"),
    endTime: z.string().regex(TIME, "Enter an end time"),
    color: z.string(),
  })
  .refine(
    (v) =>
      wallClock(v.endDate, v.endTime) > wallClock(v.startDate, v.startTime),
    {
      message: "End must be after the start",
      path: ["endTime"],
    },
  );

export type EventFormValues = z.infer<typeof eventFormSchema>;

function wallClock(date: string, time: string) {
  return new Date(`${date}T${time}:00`);
}

export function toFormValues(input: {
  title?: string;
  link?: string | null;
  color?: string;
  start: Date;
  end: Date;
}): EventFormValues {
  return {
    title: input.title ?? "",
    link: input.link ?? "",
    color:
      input.color && colorOptions().some((c) => c.value === input.color)
        ? input.color
        : "blue",
    startDate: format(input.start, "yyyy-MM-dd"),
    startTime: format(input.start, "HH:mm"),
    endDate: format(input.end, "yyyy-MM-dd"),
    endTime: format(input.end, "HH:mm"),
  };
}

/** Real instants for the API, read from the WIB wall-clock fields. */
export function toInstants(values: EventFormValues) {
  return {
    start: fromWib(wallClock(values.startDate, values.startTime)),
    end: fromWib(wallClock(values.endDate, values.endTime)),
  };
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-3 flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        {description ? (
          <span className="text-muted-foreground text-xs font-normal">
            {description}
          </span>
        ) : null}
      </legend>
      {children}
    </fieldset>
  );
}

type DateFieldProps = Omit<ComponentProps<"button">, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  label: string;
};

// Spreads the rest so FormControl's id/aria-invalid/aria-describedby reach the trigger.
function DateField({
  value,
  onChange,
  label,
  className,
  ...rest
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const selected = value ? new Date(`${value}T00:00:00`) : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={label}
          {...rest}
          className={cn(
            "h-9 w-full justify-start font-normal",
            !selected && "text-muted-foreground",
            className,
          )}
        >
          <Icon
            icon="solar:calendar-minimalistic-linear"
            className="text-muted-foreground size-4"
            aria-hidden
          />
          {selected ? format(selected, "EEE, d MMM yyyy") : t("Pick a date")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          weekStartsOn={1}
          onSelect={(day) => {
            if (!day) return;
            onChange(format(day, "yyyy-MM-dd"));
            setOpen(false);
          }}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}

function WhenRow({
  form,
  which,
}: {
  form: UseFormReturn<EventFormValues>;
  which: "start" | "end";
}) {
  const label = which === "start" ? t("Starts") : t("Ends");
  return (
    <div className="grid grid-cols-[1fr_7.5rem] gap-2">
      <FormField
        control={form.control}
        name={which === "start" ? "startDate" : "endDate"}
        render={({ field }) => (
          <FormItem>
            <FormLabel>{label}</FormLabel>
            <FormControl>
              <DateField
                value={field.value}
                onChange={field.onChange}
                label={label}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name={which === "start" ? "startTime" : "endTime"}
        render={({ field }) => (
          <FormItem>
            <FormLabel className="text-muted-foreground">
              {t("Time (WIB)")}
            </FormLabel>
            <FormControl>
              <Input
                type="time"
                className="h-9 tabular-nums"
                aria-label={`${label}, ${t("Time (WIB)")}`}
                {...field}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}

export function EventFormFields({
  form,
  disabled,
}: {
  form: UseFormReturn<EventFormValues>;
  disabled?: boolean;
}) {
  const colorValue = form.watch("color");

  return (
    <fieldset
      disabled={disabled}
      className="flex flex-col gap-6 disabled:opacity-80"
    >
      <Section title={t("Details")}>
        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("Title")}</FormLabel>
              <FormControl>
                <Input
                  placeholder={t("e.g. Portfolio review with Budi")}
                  className="h-9"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="link"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                {tx("Meeting link <span>(optional)</span>", {
                  span: (text) => (
                    <span className="text-muted-foreground font-normal">
                      {text}
                    </span>
                  ),
                })}
              </FormLabel>
              <FormControl>
                <Input
                  type="url"
                  inputMode="url"
                  placeholder="https://meet.google.com/…"
                  className="h-9"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </Section>

      <Section
        title={t("When")}
        description={t("All times are Western Indonesia Time (WIB, UTC+7).")}
      >
        <WhenRow form={form} which="start" />
        <WhenRow form={form} which="end" />
      </Section>

      <Section
        title={t("Color")}
        description={t("Only for telling events apart on the calendar.")}
      >
        <FormField
          control={form.control}
          name="color"
          render={({ field }) => (
            <FormItem>
              <FormControl>
                <RadioGroup
                  value={field.value}
                  onValueChange={field.onChange}
                  className="flex flex-wrap items-center gap-2"
                  aria-label={t("Color")}
                >
                  {colorOptions().map((c) => (
                    <RadioGroupItem
                      key={c.value}
                      value={c.value}
                      aria-label={c.label}
                      className={cn(
                        "ring-offset-background data-[state=checked]:ring-foreground/50 size-7 border-0 shadow-none ring-offset-2 data-[state=checked]:ring-2 [&_svg]:fill-white [&_svg]:text-white",
                        eventColor(c.value).dot,
                      )}
                    />
                  ))}
                  <span className="text-muted-foreground ml-1 text-xs">
                    {colorOptions().find((c) => c.value === colorValue)?.label}
                  </span>
                </RadioGroup>
              </FormControl>
            </FormItem>
          )}
        />
      </Section>
    </fieldset>
  );
}
