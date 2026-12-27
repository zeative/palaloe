"use client";

import { FILE_DETECTORS, LINK_DETECTORS } from "@palaloe/contracts";
import { ErrorState } from "@/components/error-state";
import { Page, Section } from "@/components/page";
import { useChecks } from "@/services/scans";
import { Checks } from "./checks";

/** What keeps the team safe from what customers send. */
export function SecurityView() {
  const { data, isError, refetch } = useChecks();
  return (
    <Page narrow>
      {isError && !data ? (
        <ErrorState
          title="Couldn't load the settings"
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          <Section id="files" title="Malware detection">
            <Checks
              what="files"
              label="Malware detection"
              code="tree/main/apps/api/src/pkg/scan"
              detectors={FILE_DETECTORS}
            />
          </Section>
          <Section id="links" title="Scam links">
            <Checks
              what="links"
              label="Scam link warnings"
              code="blob/main/packages/contracts/src/links.ts"
              detectors={LINK_DETECTORS}
            />
          </Section>
        </>
      )}
    </Page>
  );
}
