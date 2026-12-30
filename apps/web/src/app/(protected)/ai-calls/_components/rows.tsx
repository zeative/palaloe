"use client";

import {
  AI_PROVIDER_INFO,
  type TAiProviders,
  type TChangeCallSettingsRequest,
  type TSpeaker,
  type TVoiceModel,
} from "@palaloe/contracts";
import { useState } from "react";
import { ProviderLogo } from "@/components/provider-logo";
import { Badge } from "@/components/ui/badge";
import { SelectItem, SelectLabel } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { t } from "@/i18n";

/** What each part of the page is given. */
export type TCallsPart = {
  data: TAiProviders;
  speaker: TSpeaker;
  onChange: (change: TChangeCallSettingsRequest) => void;
};

/** One width for all that open, so they stand under each other. */
export const FIELD = "h-8 w-56 max-w-full";

export function Row({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b py-2 last:border-b-0 last:pb-0">
      <label htmlFor={htmlFor} className="text-sm">
        {label}
      </label>
      {children}
    </div>
  );
}

export const GroupName = ({ provider }: { provider: TSpeaker }) => (
  <SelectLabel className="text-subtle-foreground flex items-center gap-1.5 text-xs font-normal">
    <ProviderLogo provider={provider} className="size-3.5" />
    {AI_PROVIDER_INFO[provider].name}
  </SelectLabel>
);

export const ModelItem = ({
  value,
  model: { name, isQuick },
}: {
  value: string;
  model: TVoiceModel;
}) => (
  <SelectItem value={value}>
    <span className="flex items-center gap-2">
      <span className="truncate">{name}</span>
      {isQuick ? <Badge variant="secondary">{t("Fast")}</Badge> : null}
    </span>
  </SelectItem>
);

export function SliderRow({
  label,
  min,
  max,
  value,
  show,
  disabled,
  onSave,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  show: (value: number) => string;
  disabled: boolean;
  onSave: (value: number) => void;
}) {
  const [now, setNow] = useState(value);
  return (
    <Row label={label}>
      <span className="flex items-center gap-3">
        <Slider
          className="w-40"
          aria-label={label}
          min={min}
          max={max}
          step={0.05}
          disabled={disabled}
          value={[now]}
          onValueChange={([next = now]) => setNow(next)}
          onValueCommit={([next = now]) => onSave(Number(next.toFixed(2)))}
        />
        <output className="text-muted-foreground w-13 text-right text-sm tabular-nums">
          {show(now)}
        </output>
      </span>
    </Row>
  );
}
