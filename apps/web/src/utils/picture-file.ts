import {
  BRAND_PICTURE_MAX_BYTES,
  type TBrandPicture,
} from "@palaloe/contracts";
import { t } from "@/i18n";

type TShape = {
  width: number;
  height: number;
  /** `inside` keeps its shape, `contain` puts it on a clear ground, `cover` cuts it. */
  fit: "inside" | "contain" | "cover";
  type: "image/png" | "image/jpeg";
};

/** Sharp at twice the size each is ever shown. */
const SHAPE: Record<TBrandPicture, TShape> = {
  logo: { width: 320, height: 320, fit: "inside", type: "image/png" },
  logoDark: { width: 320, height: 320, fit: "inside", type: "image/png" },
  icon: { width: 512, height: 512, fit: "contain", type: "image/png" },
  preview: { width: 1200, height: 630, fit: "cover", type: "image/jpeg" },
  signIn: { width: 2400, height: 2400, fit: "inside", type: "image/jpeg" },
};

type TBox = { width: number; height: number };

/** How large the canvas is, and where the picture goes on it. */
export function placed(
  { width, height, fit }: Pick<TShape, "width" | "height" | "fit">,
  picture: TBox,
  /** Drawn from lines: it can grow without going soft. */
  isVector: boolean,
) {
  const across = width / picture.width;
  const down = height / picture.height;
  const scale =
    fit === "cover" ? Math.max(across, down) : Math.min(across, down);
  const used = isVector || fit === "cover" ? scale : Math.min(1, scale);
  const size = {
    width: Math.max(1, Math.round(picture.width * used)),
    height: Math.max(1, Math.round(picture.height * used)),
  };
  if (fit === "inside") return { canvas: size, x: 0, y: 0, ...size };
  return {
    canvas: { width, height },
    x: Math.round((width - size.width) / 2),
    y: Math.round((height - size.height) / 2),
    ...size,
  };
}

const bytesOf = (dataUrl: string) =>
  ((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4;

/**
 * Whatever picture someone picks, drawn by the browser as large as it is needed
 * and no heavier than it may be. An SVG comes out as a picture too, so nothing
 * in it can ever run.
 */
export async function brandPicture(
  which: TBrandPicture,
  file: File,
): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml|gif|avif)$/.test(file.type))
    throw new Error(t("Choose a picture: PNG, JPG, WebP or SVG"));
  if (file.size > 20 * 1024 * 1024)
    throw new Error(t("Choose a picture under 20 MB"));
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error(t("This picture can't be read"));
    });
    const shape = SHAPE[which];
    const { canvas, ...place } = placed(
      shape,
      // An SVG without a size of its own says 0: it is drawn square.
      { width: image.naturalWidth || 320, height: image.naturalHeight || 320 },
      file.type === "image/svg+xml",
    );
    const paper = document.createElement("canvas");
    paper.width = canvas.width;
    paper.height = canvas.height;
    const context = paper.getContext("2d");
    if (!context) throw new Error(t("This browser can't read the picture"));
    context.imageSmoothingQuality = "high";
    if (shape.type === "image/jpeg") {
      // A JPEG has no clear parts: they would come out black.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, paper.width, paper.height);
    }
    context.drawImage(image, place.x, place.y, place.width, place.height);
    const fits = (dataUrl: string) =>
      bytesOf(dataUrl) <= BRAND_PICTURE_MAX_BYTES[which];
    if (shape.type === "image/png") {
      const png = paper.toDataURL("image/png");
      if (fits(png)) return png;
      throw new Error(t("This picture is too detailed. Choose a simpler one"));
    }
    for (const quality of [0.9, 0.82, 0.72, 0.6, 0.45, 0.3]) {
      const jpeg = paper.toDataURL("image/jpeg", quality);
      if (fits(jpeg)) return jpeg;
    }
    throw new Error(t("This picture is too detailed. Choose a simpler one"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
