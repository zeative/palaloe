import { resolveMx, resolveSrv } from "node:dns/promises";
import { connect } from "node:tls";

/**
 * Where the mail of an address is kept and sent from, so the owner fills in an
 * address and a password and nothing else. Known providers first, told by the
 * domain or by who takes its mail; then what the domain itself says (RFC 6186);
 * then the names nearly everyone gives those servers.
 */

/** "imap.example.com:993". */
export type TServers = { imap: string; smtp: string };

type TProvider = TServers & {
  name: string;
  /** Addresses of its own, and the servers that take mail for others. */
  domains?: RegExp;
  mx?: RegExp;
  /** It wants a password made for this, and where that is made. */
  appPassword?: string;
};

const PROVIDERS: TProvider[] = [
  {
    name: "Gmail",
    domains: /^(gmail|googlemail)\.com$/,
    mx: /\.google(mail)?\.com$/,
    imap: "imap.gmail.com:993",
    smtp: "smtp.gmail.com:465",
    appPassword: "myaccount.google.com/apppasswords",
  },
  {
    name: "Yahoo",
    domains: /^(yahoo\.[a-z.]+|ymail\.com|rocketmail\.com)$/,
    mx: /\.yahoodns\.net$/,
    imap: "imap.mail.yahoo.com:993",
    smtp: "smtp.mail.yahoo.com:465",
    appPassword: "login.yahoo.com/account/security",
  },
  {
    name: "iCloud",
    domains: /^(icloud|me|mac)\.com$/,
    mx: /\.icloud\.com$/,
    imap: "imap.mail.me.com:993",
    smtp: "smtp.mail.me.com:587",
    appPassword: "account.apple.com",
  },
  {
    name: "Zoho",
    domains: /^zoho(mail)?\.com$/,
    mx: /\.zoho\.com$/,
    imap: "imappro.zoho.com:993",
    smtp: "smtppro.zoho.com:465",
    appPassword: "accounts.zoho.com/home#security/app_password",
  },
  {
    name: "Hostinger",
    mx: /\.hostinger\.com$/,
    imap: "imap.hostinger.com:993",
    smtp: "smtp.hostinger.com:465",
  },
  {
    name: "Titan",
    mx: /\.titan\.email$/,
    imap: "imap.titan.email:993",
    smtp: "smtp.titan.email:465",
  },
  {
    name: "Namecheap",
    mx: /\.privateemail\.com$/,
    imap: "mail.privateemail.com:993",
    smtp: "mail.privateemail.com:465",
  },
  {
    name: "Fastmail",
    domains: /^fastmail\.(com|fm)$/,
    mx: /\.messagingengine\.com$/,
    imap: "imap.fastmail.com:993",
    smtp: "smtp.fastmail.com:465",
    appPassword: "app.fastmail.com/settings/security/tokens",
  },
  {
    name: "Yandex",
    domains: /^(yandex\.[a-z.]+|ya\.ru)$/,
    mx: /\.yandex\.(net|ru)$/,
    imap: "imap.yandex.com:993",
    smtp: "smtp.yandex.com:465",
    appPassword: "id.yandex.com/security/app-passwords",
  },
];

/** Microsoft lets nobody in with a password any more, only registered apps. */
const MICROSOFT = {
  domains: /^(outlook|hotmail|live|msn)\.[a-z.]+$/,
  mx: /\.(protection\.outlook|olc\.protection\.outlook|mx\.microsoft)\.com$/,
};

const domainOf = (address: string) =>
  address.slice(address.lastIndexOf("@") + 1);

const takersOf = async (domain: string) =>
  (await resolveMx(domain).catch(() => []))
    .toSorted((a, b) => a.priority - b.priority)
    .map(({ exchange }) => exchange.toLowerCase());

export type TFinding =
  | { kind: "found"; servers: TServers; provider: TProvider | null }
  | { kind: "microsoft" }
  | { kind: "unknown" };

export async function find(address: string): Promise<TFinding> {
  const domain = domainOf(address);
  const takers = await takersOf(domain);
  const is = ({ domains, mx }: { domains?: RegExp; mx?: RegExp }) =>
    domains?.test(domain) || takers.some((host) => mx?.test(host));
  if (is(MICROSOFT)) return { kind: "microsoft" };
  const provider = PROVIDERS.find(is);
  if (provider) return { kind: "found", servers: provider, provider };

  const said = await saidBy(domain);
  if (said) return { kind: "found", servers: said, provider: null };
  const hosts = [
    ...new Set([
      `mail.${domain}`,
      `imap.${domain}`,
      `smtp.${domain}`,
      ...takers.slice(0, 1),
    ]),
  ];
  const [imap, smtp, smtpLater] = await Promise.all([
    firstThatAnswers(hosts, 993),
    firstThatAnswers(hosts, 465),
    firstThatAnswers(hosts, 587),
  ]);
  const sends = smtp ?? smtpLater;
  return imap && sends
    ? { kind: "found", servers: { imap, smtp: sends }, provider: null }
    : { kind: "unknown" };
}

async function saidBy(domain: string): Promise<TServers | null> {
  const ask = async (service: string) => {
    const [first] = await resolveSrv(`${service}._tcp.${domain}`).catch(
      () => []
    );
    // "." is how a domain says that it has none.
    return first?.name && first.port ? `${first.name}:${first.port}` : null;
  };
  const [imap, smtps, smtp] = await Promise.all([
    ask("_imaps"),
    ask("_submissions"),
    ask("_submission"),
  ]);
  const sends = smtps ?? smtp;
  return imap && sends ? { imap, smtp: sends } : null;
}

async function firstThatAnswers(hosts: string[], port: number) {
  const answers = await Promise.all(hosts.map((host) => answersAt(host, port)));
  const at = answers.indexOf(true);
  return at < 0 ? null : `${hosts[at]}:${port}`;
}

/** 587 starts in the clear, so there it is enough that someone picks up. */
function answersAt(host: string, port: number): Promise<boolean> {
  if (port === 587) return picksUp(host, port);
  return new Promise((resolve) => {
    const socket = connect({ host, port, servername: host, timeout: 5_000 });
    const done = (isThere: boolean) => {
      socket.destroy();
      resolve(isThere);
    };
    socket.once("secureConnect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

async function picksUp(host: string, port: number) {
  const { connect: open } = await import("node:net");
  return new Promise<boolean>((resolve) => {
    const socket = open({ host, port, timeout: 5_000 });
    const done = (isThere: boolean) => {
      socket.destroy();
      resolve(isThere);
    };
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

/** Who keeps an address, as far as a hint about its password goes. */
export const providerAt = (imap: string) =>
  PROVIDERS.find((provider) => provider.imap === imap) ?? null;
