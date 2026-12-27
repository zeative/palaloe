import { describe, expect, test } from "bun:test";
import { nativeText, placeIn } from "../src";

describe("a place in a link", () => {
  test("the pin wins over where the map was", () => {
    expect(
      placeIn(
        "https://www.google.com/maps/place/Kopi+Senja/@-6.9001,107.6001,17z/data=!3m1!4b1!4m6!3m5!8m2!3d-6.9147!4d107.6098"
      )
    ).toEqual({ latitude: -6.9147, longitude: 107.6098, name: "Kopi Senja" });
  });

  test("the other ways they are written", () => {
    const at = { latitude: -6.2, longitude: 106.8, name: null };
    for (const text of [
      "-6.2, 106.8",
      "https://maps.google.com/?q=-6.2,106.8",
      "https://www.google.com/maps/search/-6.2,+106.8?entry=tts",
      "https://www.google.com/maps/@-6.2,106.8,15z",
      "https://www.google.com/maps/search/?api=1&query=-6.2%2C106.8",
    ]) {
      expect(placeIn(text)).toEqual(at);
    }
  });

  test("nothing where there is none", () => {
    expect(placeIn("https://maps.app.goo.gl/abc123")).toBeNull();
    expect(placeIn("Jl. Braga 12, Bandung")).toBeNull();
    expect(placeIn("912, 106")).toBeNull();
  });
});

test("everything can be said in one line", () => {
  expect(
    nativeText({
      type: "contact",
      people: [{ name: "Gudang", phone: "6281200001111" }],
    })
  ).toBe("Contact: Gudang +62 812-0000-1111");
  expect(nativeText({ type: "order", items: [], count: 1, total: null })).toBe(
    "Order: 1 item"
  );
});
