import { expect, test } from "bun:test";
import { nameFrom } from "@/utils/file-name";

test("a file that is called something keeps its name", () => {
  expect(nameFrom("poster-webinar_jan.jpg")).toBe("poster webinar jan");
  expect(nameFrom("Price list 2027.pdf")).toBe("Price list 2027");
  expect(nameFrom("Foto toko.png")).toBe("Foto toko");
});

test("one from a camera or a chat has to be named", () => {
  for (const name of [
    "IMG_2041.jpg",
    "DSC00012.JPG",
    "WhatsApp Image 2026-12-28 at 14.42.10.jpeg",
    "IMG-20261228-WA0003.jpg",
    "Screenshot 2026-12-28 at 14.42.10.png",
    "20261228_144210.jpg",
    "image.png",
  ])
    expect([name, nameFrom(name)]).toEqual([name, ""]);
});
