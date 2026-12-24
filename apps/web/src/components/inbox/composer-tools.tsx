"use client";

import { useEffect, useRef } from "react";

// Shared by the WhatsApp and Instagram composers.

/** Replaces the textarea's current selection with `text`; returns the new value and caret. */
export function insertAtSelection(
  el: HTMLTextAreaElement | null,
  value: string,
  text: string,
) {
  const start = el?.selectionStart ?? value.length;
  const end = el?.selectionEnd ?? value.length;
  return {
    value: value.slice(0, start) + text + value.slice(end),
    selStart: start + text.length,
    selEnd: start + text.length,
  };
}

/** Wraps the selection in `marker`, or drops the caret between an empty pair. */
export function wrapSelection(
  el: HTMLTextAreaElement | null,
  value: string,
  marker: string,
) {
  const start = el?.selectionStart ?? value.length;
  const end = el?.selectionEnd ?? value.length;
  const selected = value.slice(start, end);
  return {
    value:
      value.slice(0, start) + marker + selected + marker + value.slice(end),
    selStart: start + marker.length,
    selEnd: end + marker.length,
  };
}

/** Refocuses the textarea after React commits the new value, restoring the selection. */
export function restoreSelection(
  el: HTMLTextAreaElement | null,
  selStart: number,
  selEnd = selStart,
) {
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    el.setSelectionRange(selStart, selEnd);
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  });
}

/** Image preview for a picked file; one object URL per file, revoked on change/unmount. */
export function FilePreviewImage({
  file,
  className,
}: {
  file: File;
  className?: string;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (imgRef.current) imgRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- a local file, never optimized
  return <img ref={imgRef} alt={file.name} className={className} />;
}
