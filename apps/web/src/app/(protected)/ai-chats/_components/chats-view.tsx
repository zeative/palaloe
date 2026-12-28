"use client";

import { useProviderDialog } from "@/components/ai/provider-dialog";
import { Page } from "@/components/page";
import { useAiProviders } from "@/services/ai-providers";
import { useMay } from "@/stores/auth";
import { AnswersOn } from "./answers-on";
import { Defaults } from "./defaults";
import { ReplyCheck } from "./reply-check";
import { SearchedWith } from "./searched-with";

/** The AI in the chats: where it answers, what it knows, and how much it says. */
export function ChatsView() {
  const { data } = useAiProviders();
  const mayConnect = useMay()("connections", "edit");
  const [dialog, connect] = useProviderDialog();
  return (
    <Page narrow>
      <AnswersOn />
      <ReplyCheck />
      {data ? (
        <SearchedWith
          data={data}
          onConnect={mayConnect ? connect : undefined}
        />
      ) : null}
      <Defaults />
      {dialog}
    </Page>
  );
}
