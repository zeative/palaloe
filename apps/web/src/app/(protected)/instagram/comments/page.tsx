import type { Metadata } from "next";
import { CommentRules } from "@/components/comments/comment-rules";

export const metadata: Metadata = { title: "Comments" };

export default function Page() {
  return <CommentRules />;
}
