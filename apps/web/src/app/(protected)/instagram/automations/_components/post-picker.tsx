"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import { cn } from "@/utils/classname";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { type IgPost, useGetIgPosts } from "../_api";
import { proxiedImageUrl } from "../_lib/ig-preview";

type Props = {
  username?: string;
  /** The stored value — a shortcode, or a raw id the user typed by hand. */
  value: string;
  onChange: (value: string) => void;
  error?: string;
};

const GRID = "grid grid-cols-3 gap-2 sm:grid-cols-4";

/**
 * Picking a post from a grid beats pasting a URL: the shortcode we store is exactly
 * what the rule matcher resolves, so there's no way to mistype it.
 */
export function PostPicker({ username, value, onChange, error }: Props) {
  // Keyed by username so switching accounts starts back on page 1.
  const [pageState, setPageState] = useState({ username, page: 1 });
  const page = pageState.username === username ? pageState.page : 1;
  const setPage = (p: number) => setPageState({ username, page: p });

  const { data, isFetching, isLoading, isError, refetch } = useGetIgPosts(
    username,
    page,
  );
  const posts = data?.posts ?? [];
  const selected = posts.find((p) => p.shortcode === value);

  return (
    <div className="flex flex-col gap-3">
      <SelectedSummary
        value={value}
        post={selected}
        onClear={() => onChange("")}
      />

      {!username ? (
        <p className="text-muted-foreground rounded-lg border border-dashed px-3 py-3 text-xs">
          This account has no Instagram username on file, so its posts
          can&apos;t be listed. Paste a post link below.
        </p>
      ) : isLoading ? (
        <ul className={GRID} aria-busy="true" aria-label="Loading posts">
          {Array.from({ length: 8 }).map((_, i) => (
            <li key={i}>
              <Skeleton className="aspect-square w-full rounded-lg" />
            </li>
          ))}
        </ul>
      ) : isError && posts.length === 0 ? (
        <div
          className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-3 py-6 text-center"
          role="alert"
        >
          <Icon
            icon="lucide:image-off"
            className="text-muted-foreground size-6"
            aria-hidden
          />
          <p className="text-muted-foreground text-xs">
            Couldn&apos;t load posts for @{username}. Try again, or paste a post
            link below.
          </p>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {isFetching ? "Retrying…" : "Retry"}
          </Button>
        </div>
      ) : posts.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-3 py-6 text-center">
          <Icon
            icon="lucide:images"
            className="text-muted-foreground size-6"
            aria-hidden
          />
          <p className="text-muted-foreground text-xs">
            {page > 1
              ? "No more posts."
              : `@${username} has no public posts to pick from.`}{" "}
            Paste a post link below instead.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <ul
            className={cn(
              GRID,
              "transition-opacity",
              isFetching && "opacity-60",
            )}
            aria-busy={isFetching}
            aria-label={`Posts from @${username}`}
          >
            {posts.map((p) => (
              <PostTile
                key={p.shortcode}
                post={p}
                selected={p.shortcode === value}
                onSelect={() =>
                  onChange(p.shortcode === value ? "" : p.shortcode)
                }
              />
            ))}
          </ul>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1 || isFetching}
              onClick={() => setPage(Math.max(1, page - 1))}
            >
              <Icon icon="lucide:chevron-left" className="size-4" aria-hidden />
              Previous
            </Button>
            <span
              className="text-muted-foreground inline-flex items-center gap-1.5 text-xs tabular-nums"
              role="status"
            >
              {isFetching ? (
                <Icon
                  icon="lucide:loader-2"
                  className="size-3.5 animate-spin"
                  aria-hidden
                />
              ) : null}
              {isFetching ? "Loading…" : `Page ${page}`}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!data?.hasMore || isFetching}
              onClick={() => setPage(page + 1)}
            >
              Next
              <Icon
                icon="lucide:chevron-right"
                className="size-4"
                aria-hidden
              />
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label
          htmlFor="postLink"
          className="text-muted-foreground text-xs font-medium"
        >
          Or paste a post link
        </Label>
        <Input
          id="postLink"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://www.instagram.com/p/…"
          aria-invalid={!!error}
          aria-describedby={error ? "postLink-error" : undefined}
        />
        {error ? (
          <p
            id="postLink-error"
            className="text-destructive flex items-center gap-1 text-xs"
          >
            <Icon
              icon="lucide:circle-alert"
              className="size-3.5 shrink-0"
              aria-hidden
            />
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function SelectedSummary({
  value,
  post,
  onClear,
}: {
  value: string;
  post?: IgPost;
  onClear: () => void;
}) {
  if (!value) {
    return (
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Icon
          icon="lucide:mouse-pointer-click"
          className="size-3.5 shrink-0"
          aria-hidden
        />
        No post picked yet. Choose one below.
      </p>
    );
  }
  return (
    <div
      className="bg-muted/40 flex items-center gap-3 rounded-lg border p-2.5"
      role="status"
    >
      <div className="bg-muted size-12 shrink-0 overflow-hidden rounded-md border">
        {post ? (
          <PostImage key={post.shortcode} post={post} />
        ) : (
          <div className="text-muted-foreground grid size-full place-items-center">
            <Icon icon="lucide:image" className="size-4" aria-hidden />
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="inline-flex items-center gap-1 text-xs font-medium">
          <Icon
            icon="lucide:circle-check"
            className="text-primary size-3.5 shrink-0"
            aria-hidden
          />
          Watching this post
        </span>
        <span className="text-muted-foreground truncate text-xs">
          {post?.caption?.trim() || (
            <a
              href={`https://www.instagram.com/p/${encodeURIComponent(value)}/`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground underline underline-offset-2"
            >
              {value}
            </a>
          )}
        </span>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}

function PostImage({ post }: { post: IgPost }) {
  const [failed, setFailed] = useState(false);
  const src = proxiedImageUrl(post.image);
  if (!src || failed) {
    return (
      <div className="bg-muted text-muted-foreground grid size-full place-items-center p-1 text-center">
        <span className="flex flex-col items-center gap-1">
          <Icon
            icon={post.isVideo ? "lucide:film" : "lucide:image"}
            className="size-4"
            aria-hidden
          />
          <span className="max-w-full truncate text-[10px]">
            {post.shortcode}
          </span>
        </span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- expiring IG CDN URLs, not build-time assets
    <img
      src={src}
      alt={post.caption ? post.caption.slice(0, 80) : `Post ${post.shortcode}`}
      loading="lazy"
      onError={() => setFailed(true)}
      className="bg-muted size-full object-cover"
    />
  );
}

function PostTile({
  post,
  selected,
  onSelect,
}: {
  post: IgPost;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        title={post.caption?.slice(0, 120) || post.shortcode}
        className={cn(
          "bg-muted focus-visible:ring-ring relative block aspect-square w-full overflow-hidden rounded-lg border transition focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
          selected
            ? "ring-primary ring-offset-background ring-2 ring-offset-2"
            : "hover:opacity-90",
        )}
      >
        <PostImage post={post} />
        {post.isVideo || post.isCarousel ? (
          <Icon
            icon={post.isCarousel ? "lucide:copy" : "lucide:play"}
            className="absolute top-1.5 right-1.5 size-3.5 text-white drop-shadow"
            aria-hidden
          />
        ) : null}
        {selected ? (
          <span className="bg-primary text-primary-foreground absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 py-1 text-[11px] font-medium">
            <Icon icon="lucide:check" className="size-3" aria-hidden />
            Selected
          </span>
        ) : null}
      </button>
    </li>
  );
}
