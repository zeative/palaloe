"use client";

import { ErrorState } from "@/components/error-state";
import { Page, Section, SettingRow } from "@/components/page";
import { Switch } from "@/components/ui/switch";
import { useChangeChecks, useChecks } from "@/services/scans";

/** What keeps the team safe from what customers send. */
export function SecurityView() {
  const { data, isError, refetch } = useChecks();
  const { mutate: change, isPending } = useChangeChecks();
  return (
    <Page narrow>
      {isError && !data ? (
        <ErrorState
          title="Couldn't load the settings"
          onRetry={() => void refetch()}
        />
      ) : (
        <Section title="From customers">
          <SettingRow label="Malware detection">
            <Switch
              checked={data?.files ?? true}
              disabled={!data || isPending}
              aria-label="Malware detection"
              onCheckedChange={(files) => change({ files })}
            />
          </SettingRow>
          <SettingRow label="Scam link warnings">
            <Switch
              checked={data?.links ?? true}
              disabled={!data || isPending}
              aria-label="Scam link warnings"
              onCheckedChange={(links) => change({ links })}
            />
          </SettingRow>
        </Section>
      )}
    </Page>
  );
}
