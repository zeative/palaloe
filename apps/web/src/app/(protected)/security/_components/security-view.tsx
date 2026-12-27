"use client";

import { ErrorState } from "@/components/error-state";
import { Page, Section, SettingRow } from "@/components/page";
import { Switch } from "@/components/ui/switch";
import { useChangeMalwareCheck, useMalwareCheck } from "@/services/scans";

/** What keeps the team safe from what customers send. */
export function SecurityView() {
  const { data, isError, refetch } = useMalwareCheck();
  const { mutate: change, isPending } = useChangeMalwareCheck();
  return (
    <Page narrow>
      {isError && !data ? (
        <ErrorState
          title="Couldn't load the settings"
          onRetry={() => void refetch()}
        />
      ) : (
        <Section title="Files from customers">
          <SettingRow label="Malware detection">
            <Switch
              checked={data?.isOn ?? true}
              disabled={!data || isPending}
              aria-label="Malware detection"
              onCheckedChange={(isOn) => change({ isOn })}
            />
          </SettingRow>
        </Section>
      )}
    </Page>
  );
}
