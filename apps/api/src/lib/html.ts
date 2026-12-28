const SIGNS: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

/** Someone's words, to stand in an email's HTML. */
export const escaped = (text: string) =>
  text.replace(/[&<>"]/g, (sign) => SIGNS[sign] as string);
