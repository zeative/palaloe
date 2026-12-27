/** The longest side a logo keeps: sharp at twice the size it is ever shown. */
const LONGEST = 320;

/**
 * Whatever picture someone picks, as a small PNG drawn by the browser. An SVG
 * comes out as a picture too, so nothing in it can ever run.
 */
export async function logoPng(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml|gif|avif)$/.test(file.type))
    throw new Error("Choose a picture: PNG, JPG, WebP or SVG");
  if (file.size > 8 * 1024 * 1024)
    throw new Error("Choose a picture under 8 MB");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // An SVG without a size of its own says 0: it is drawn square.
    const width = image.naturalWidth || LONGEST;
    const height = image.naturalHeight || LONGEST;
    const vector = file.type === "image/svg+xml";
    const scale = vector
      ? LONGEST / Math.max(width, height)
      : Math.min(1, LONGEST / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser can't read the picture");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } catch (error) {
    throw error instanceof Error && error.message.startsWith("This browser")
      ? error
      : new Error("This picture can't be read");
  } finally {
    URL.revokeObjectURL(url);
  }
}
