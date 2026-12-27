import {
  type TNote,
  type TNoteRequest,
  type TTimelinePage,
  apiUrl,
} from "@palaloe/contracts";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { request } from "@/utils/api";
import { type TSubject, onError, recordKeys } from "./records";

const { crm } = apiUrl;
const TIMELINE = {
  contact: crm.contactTimeline,
  company: crm.companyTimeline,
  deal: crm.dealTimeline,
};
const NOTES = {
  contact: crm.contactNotes,
  company: crm.companyNotes,
  deal: crm.dealNotes,
};

/** Everything that happened, the newest first; more of it when it is asked for. */
export const useTimeline = (subject: TSubject, id: string) =>
  useInfiniteQuery({
    queryKey: recordKeys.timeline(subject, id),
    queryFn: ({ pageParam }) =>
      request<TTimelinePage>(
        "get",
        `${TIMELINE[subject](id)}${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: "",
    getNextPageParam: (last) => last.next ?? undefined,
  });

export function useNoteActions(subject: TSubject, id: string) {
  const client = useQueryClient();
  const all = {
    onError,
    // A note on a deal is part of its contact's story too.
    onSettled: () => client.invalidateQueries({ queryKey: ["timeline"] }),
  };
  return {
    add: useMutation({
      mutationFn: (note: TNoteRequest) =>
        request<TNote>("post", NOTES[subject](id), note),
      ...all,
    }),
    change: useMutation({
      mutationFn: ({ id: noteId, ...note }: { id: string } & TNoteRequest) =>
        request<TNote>("put", crm.noteById(noteId), note),
      ...all,
    }),
    remove: useMutation({
      mutationFn: (noteId: string) =>
        request<null>("delete", crm.noteById(noteId)),
      ...all,
    }),
  };
}
