/**
 * What opens puts the focus on its first field, and on a phone that brings up
 * a keyboard over it before anyone has read it. There it goes to the sheet
 * itself, and the keyboard comes when a field is tapped.
 */
export const focusOnOpen =
  (own?: (event: Event) => void) =>
  (event: Event): void => {
    own?.(event);
    if (event.defaultPrevented || !matchMedia("(pointer: coarse)").matches)
      return;
    event.preventDefault();
    (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
  };
