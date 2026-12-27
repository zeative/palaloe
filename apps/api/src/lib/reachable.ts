/** Private networks and this machine: no platform can deliver there. */
const UNREACHABLE =
  /^(localhost|.*\.local|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/;

/** Whether Meta and the marketplaces could deliver to this address. */
export function isReachable(address: string | null | undefined): boolean {
  if (!address) return false;
  const { protocol, hostname } = new URL(address);
  return protocol === "https:" && !UNREACHABLE.test(hostname);
}
