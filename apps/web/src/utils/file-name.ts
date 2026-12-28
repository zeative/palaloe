/** What a camera, a scanner or a chat app calls a file: it says nothing. */
const MEANINGLESS =
  /^(img|image|dsc|dscn|pxl|photo|foto|picture|gambar|scan|screenshot|screen shot|whatsapp (image|video|audio)|video|vid|file|document|untitled)?[\s\d.()-]*(at [\s\d.()-]+)?(am|pm|wa\d+)?[\s\d.()-]*$/i;

/** "poster-webinar_jan.jpg" is "poster webinar jan"; "IMG_2041.jpg" is nothing yet. */
export function nameFrom(filename: string): string {
  const words = filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return MEANINGLESS.test(words) ? "" : words.slice(0, 120);
}
