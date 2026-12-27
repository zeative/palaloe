import { describe, expect, test } from "bun:test";
import { lookAtLink, whyOfLink } from "@palaloe/contracts";
import { isForged } from "$modules/crm/email-text";

const of = (link: string, shown?: string) => {
  const look = lookAtLink(link, shown);
  return look && `${look.verdict}: ${look.reason}`;
};

describe("links that are what they say", () => {
  test.each([
    "https://www.tokopedia.com/kopisenja/arabika-gayo",
    "https://tokopedia.link/abc",
    "https://shopee.co.id/product/1/2?sp_atk=promo",
    "https://promo.shopee.co.id/login",
    "https://shope.ee/9abc",
    "https://vt.tiktok.com/ZS123/",
    "https://wa.me/6281234567890",
    "https://chat.whatsapp.com/Kx1",
    "https://www.instagram.com/reel/abc/",
    "https://m.facebook.com/login",
    "https://maps.app.goo.gl/abc",
    "https://maps.google.com/?q=-6.2,106.8",
    "https://www.bca.co.id/promo",
    "https://ibank.klikbca.com/login",
    "https://jne.co.id/cek-resi",
    "https://bankmandiri.co.id/verifikasi",
    "https://kopisenja.com/promo-akhir-tahun",
    "https://toko-mandiri.com/katalog",
    "https://danasejahtera.com",
    "https://github.com/zeative/palaloe",
    "https://kopisenja.vercel.app/menu",
    "https://example.xyz/about",
    "https://dokter.web.app/appointment",
    "https://www.google.com/search?q=tokopedia.com",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://paypay.ne.jp/",
    "https://www.shopify.com/id",
    "https://l.instagram.com/?u=https%3A%2F%2Fkopisenja.com%2Fmenu&e=x",
    // Another script is somebody's language, not a trick.
    "mailto:sari@example.com",
    "not a link",
  ])("%s", (link) => expect(of(link)).toBeNull());
});

describe("traps", () => {
  test.each([
    ["https://whatsapp-web.site/", "dangerous: posing"],
    ["https://tokopedia-hadiah.com/klaim", "dangerous: posing"],
    ["http://shopee.co.id.verify-akun.top/login", "dangerous: posing"],
    ["https://klikbca.login-secure.net", "dangerous: posing"],
    ["https://bca-tarif.com/konfirmasi", "dangerous: posing"],
    ["https://dana-bansos.xyz/klaim", "dangerous: posing"],
    ["https://instagramverify.com/login", "dangerous: posing"],
    ["https://bca.co.id@evil.example/login", "dangerous: dressed"],
    ["https://tоkopedia.com/promo", "dangerous: letters"],
    ["https://xn--tkopedia-7jg.com", "dangerous: letters"],
    ["https://files.example.com/undangan%20nikah.apk", "dangerous: program"],
    ["https://example.com/a/Resi.EXE?x=1", "dangerous: program"],
    ["http://103.21.4.9/masuk", "suspect: number"],
    ["http://[2001:db8::1]/", "suspect: number"],
    ["https://undian-akhir-tahun.xyz", "suspect: bait"],
    ["https://cek-resi.pages.dev/", "suspect: bait"],
    ["https://bit.ly/3abc", "suspect: hidden"],
    ["https://sh0pee.com/flash-sale", "dangerous: letters"],
    ["https://instagrarn.com/", "dangerous: letters"],
    ["https://paypa1.com/", "dangerous: letters"],
    ["https://tokopedla.com/promo", "dangerous: near"],
    ["https://telkomcel.id/", "suspect: near"],
    ["https://www.facebok.com/", "suspect: near"],
    ["https://example.com/resi.iso", "dangerous: program"],
    // Wrapped in a link of somebody everyone trusts.
    [
      "https://l.facebook.com/l.php?u=https%3A%2F%2Ftokopedia-hadiah.com%2Fklaim",
      "dangerous: posing",
    ],
    [
      "https://www.google.com/url?q=https://files.example.com/undangan.apk",
      "dangerous: program",
    ],
    ["https://www.google.com/amp/s/bit.ly/3abc", "suspect: hidden"],
    [
      "https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fbca-tarif.com%2Fkonfirmasi&data=x",
      "dangerous: posing",
    ],
    [
      "https://urldefense.com/v3/__https://klikbca.login-secure.net/a__;!!abc$",
      "dangerous: posing",
    ],
    ["https://evil-example-com.translate.goog/", "suspect: hidden"],
    ["https://s.id/promo", "suspect: hidden"],
  ])("%s", (link, what) => expect(of(link)).toBe(what));

  test("say who they pretend to be, and where they go", () => {
    const look = lookAtLink("https://www.tokopedia-hadiah.com/klaim");
    expect(look).toMatchObject({ host: "tokopedia-hadiah.com" });
    expect(whyOfLink(look!)).toBe("Pretends to be Tokopedia");
  });

  test("hide under another address in a laid out email", () => {
    expect(of("https://evil.example/x", "www.bca.co.id")).toBe(
      "dangerous: posing"
    );
    expect(of("https://click.mail.example/x", "kopisenja.com")).toBe(
      "suspect: other"
    );
    expect(of("https://www.bca.co.id/x", "https://bca.co.id")).toBeNull();
    expect(of("https://kopisenja.com/x", "Lihat pesanan")).toBeNull();
    expect(of("https://kopisenja.com/x", "sari@lain.com")).toBeNull();
  });
});

describe("who an email is from", () => {
  const says = (...values: string[]) =>
    isForged(values.map((value) => ({ key: "authentication-results", value })));
  test("is taken from what the mailbox found", () => {
    expect(
      says("mx.google.com; dkim=pass header.i=@a.co; spf=pass; dmarc=pass")
    ).toBe(false);
    expect(
      says(
        "mx.google.com; spf=pass smtp.mailfrom=evil.co; dmarc=fail (p=NONE) header.from=bca.co.id"
      )
    ).toBe(true);
    // Forwarded: the server is another one, and the signature still theirs.
    expect(says("mx.x; dkim=pass; spf=softfail")).toBe(false);
    expect(says("mx.x; dkim=none; spf=fail")).toBe(true);
    expect(says("mx.x; dkim=none; spf=none; dmarc=none")).toBe(false);
    expect(isForged([])).toBe(false);
  });
  test("and not from what the sender wrote", () => {
    // Its own is on top; what came along is under it.
    expect(says("mx.x; dmarc=fail", "mx.x; dmarc=pass")).toBe(true);
    expect(says('mx.x; dmarc=fail (says "dmarc=pass")')).toBe(true);
  });
});
