// `contact.instagramUsername` often holds the numeric Instagram-scoped ID, which is not a handle.
export function displayIgHandle(
  handle?: string | null,
  profileUsername?: string | null,
): string | undefined {
  const isReal = (v?: string | null): v is string =>
    !!v?.trim() && !/^\d+$/.test(v.trim());
  if (isReal(handle)) return handle.trim();
  if (isReal(profileUsername)) return profileUsername.trim();
  return undefined;
}

// The buyer's marketplace name, when the marketplace shared one. A purely numeric value is a
// buyer id, not a name, and is not shown.
export function displayBuyerHandle(handle?: string | null): string | undefined {
  const value = handle?.trim();
  if (!value || /^\d+$/.test(value)) return undefined;
  return value;
}
