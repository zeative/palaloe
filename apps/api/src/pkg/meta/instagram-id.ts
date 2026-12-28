/**
 * Meta has two IDs for one Instagram message, and says so nowhere (seen with the
 * Unified login, December 2026). In base64, sending one answers
 * `new_ig_dm_item:1:IGMessageID:<account>:<chat>:<message>`; the webhook that tells
 * of the same message leaves out `new_`. A reaction is taken on the first alone, a
 * quote on the second.
 *
 * The webhook's is the one to keep. An ID that is neither stays what it is.
 */

const NEW = "new_";
const MESSAGE = /^(new_)?ig_dm_item:[\w:-]+$/;

/** Meta writes base64 with ZA for Z and ZD for =, so that no = is in it. */
function read(id: string): string | null {
  if (!/^(?:[A-Y0-9a-z]|Z[AD])+$/.test(id)) return null;
  const text = atobOrNull(id.replaceAll("ZD", "=").replaceAll("ZA", "Z"));
  return text && MESSAGE.test(text) ? text : null;
}

function atobOrNull(base64: string): string | null {
  try {
    return atob(base64);
  } catch {
    return null;
  }
}

const write = (text: string) =>
  btoa(text).replaceAll("Z", "ZA").replaceAll("=", "ZD");

/** As the webhook has it, and as it is stored here. */
export function storedId(id: string): string {
  const text = read(id);
  return text?.startsWith(NEW) ? write(text.slice(NEW.length)) : id;
}

/** As sending one answers it. */
export function sentId(id: string): string {
  const text = read(id);
  return text && !text.startsWith(NEW) ? write(NEW + text) : id;
}
