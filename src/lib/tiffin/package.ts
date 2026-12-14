// SPDX-License-Identifier: Apache-2.0
// App packages (.tfn), tiffin-sdk docs/package-format.md (format 3): a zip of
// tiffin-package.json, manifest.bin, app.img, app.elf, host.json and host.sig (the computer side,
// signed for this app and version), and package.sig over all six; maybe page.html, the app's
// page here, whose SHA-512 host.json gives. Checked here exactly as the
// tiffin CLI checks them (tiffin tools/tiffin_cli/package.py).

import { sha512 } from "@noble/hashes/sha2.js";
import { unzipSync } from "fflate";
import { validate, validateScreen, SchemaError, type Cli, type Screen } from "./appcli";
import { bytes, equal, fromAscii, fromUtf8, getU32, hex, u32, utf8, type Bytes } from "./bytes";
import { MAX_HOST_PART } from "./device";
import { parseManifest, SYSTEM_PERMS, verifySig, type Manifest, type UsbDecl, type WalletPath } from "./manifest";

export const MAX_PACKAGE = 8 * 1024 * 1024;
/** Largest page.html (cargo-tiffin `MAX_PAGE`). */
export const MAX_PAGE = 512 * 1024;
const FORMAT = 3;
const PACKAGE_DOMAIN = utf8("tiffin.package.v3\0");
const HOST_DOMAIN = utf8("tiffin.host.v1\0");
const CODE_DOMAIN = utf8("tiffin.code.v1\0");
const NAME_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Built-in integrations an app can name instead of commands (tiffin docs/app-commands.md). */
export const ADAPTERS = ["age-plugin", "browser"] as const;

export class PackageError extends Error {}

export interface HostTool {
  name: string;
  install?: string;
  url?: string;
}

/** host.json `page`: page.html by its SHA-512 (hex) and length; `url`: https or ipfs. */
export interface PageRef {
  sha512: string;
  bytes: number;
  url?: string;
}

/** Whether `u` can be a page's link: https://… or ipfs://CID[/path], up to 300 characters. */
export function pageUrlOk(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 300 || /[\s\x00-\x1f\x7f]/.test(u)) return false;
  const rest = u.startsWith("https://") ? u.slice(8) : u.startsWith("ipfs://") ? u.slice(7) : null;
  return !!rest && !rest.startsWith("/");
}

/** host.json: the computer side of an app. */
export interface Host {
  title: string;
  about?: string;
  /** the developer's name, as the developer gives it */
  developer?: string;
  adapter?: string;
  host_tool?: HostTool;
  cli?: Cli;
  screen?: Screen;
  /** the app's page here: page.html's SHA-512 (hex) and length, and where to download it */
  page?: PageRef;
  /** the app's icon: an SVG drawing on its tin (tiffin/icon.ts), and the tin's colour (#rrggbb) */
  icon?: string;
  color?: string;
}

/** RAM an image's code and data take when loaded into RAM (tiffin-sdk `image_span`). */
export function imageSpan(image: Uint8Array): number {
  if (image.length < 12) return 0;
  const n = getU32(image, 8);
  if (!n || image.length < 12 + 8 * n) return 0;
  const first = getU32(image, 12);
  const last = getU32(image, 12 + 8 * (n - 1));
  const sf = getU32(image, 16 + 8 * (n - 1));
  const lo = Math.floor(first / 4096) * 4096;
  const hi = Math.ceil((last + (sf & 0xffffff)) / 4096) * 4096;
  return Math.max(hi - lo, 0) + 4096;
}

const PAGE = 4096;
const SECTION_WRITE = 1 << 24,
  SECTION_NOCOPY = 1 << 25;

function sections(image: Uint8Array): [number, number][] {
  if (image.length < 12) return [];
  const n = getU32(image, 8);
  if (!n || image.length < 12 + 8 * n) return [];
  return Array.from({ length: n }, (_, i) => [getU32(image, 12 + 8 * i), getU32(image, 16 + 8 * i)]);
}

/** The first page that needs RAM when the image is stored at `imageAddr`: pages below it are
 * mapped from the store (tiffin-manifest `stored_pages`). */
function ramFrom(sec: [number, number][], imageAddr: number): number {
  const lo = Math.floor(sec[0][0] / PAGE) * PAGE;
  const hi = Math.ceil(Math.max(...sec.map(([v, sf]) => v + (sf & 0xffffff))) / PAGE) * PAGE;
  for (let page = lo; page < hi; page += PAGE) {
    let off = 12 + 8 * sec.length;
    let found: number | null = null;
    for (const [virt, sf] of sec) {
      const n = sf & 0xffffff;
      const stored = !(sf & SECTION_NOCOPY);
      const at = imageAddr + off;
      if (stored) off += n;
      if (n === 0 || virt >= page + PAGE || virt + n <= page) continue;
      const dist = at - virt;
      if (!stored || sf & SECTION_WRITE || ((dist % PAGE) + PAGE) % PAGE || (found !== null && found !== dist)) return page;
      found = dist;
    }
  }
  return hi;
}

export interface Footprint {
  /** the RAM limit when installed: data, bss and a start page in RAM, code run from the store */
  keptRam: number;
  /** the RAM limit when loaded until restart: the whole image in RAM */
  ramRam: number;
  /** store bytes an installed copy takes */
  stored: number;
}

/** What an app takes on the Dabao (usb-bao1x `Layout`, keystore `pages_for`); `ram` is what its
 * manifest declares beyond its code and data. Null if the image has no sections. */
export function footprint(image: Uint8Array, ram: number, hostLen = 0): Footprint | null {
  const sec = sections(image);
  if (!sec.length) return null;
  const lo = Math.floor(sec[0][0] / PAGE) * PAGE;
  const [last, sf] = sec[sec.length - 1];
  const hi = Math.ceil((last + (sf & 0xffffff)) / PAGE) * PAGE;
  const pad = (((sec[0][0] - (12 + 8 * sec.length)) % PAGE) + PAGE) % PAGE;
  const from = Math.min(Math.max(ramFrom(sec, pad), lo), hi);
  return {
    keptRam: hi - from + PAGE + ram,
    ramRam: hi - lo + PAGE + ram,
    stored: (1 + Math.ceil((pad + image.length + hostLen) / PAGE)) * PAGE,
  };
}

export const imageCodeHash = (image: Uint8Array): Bytes => sha512(bytes(CODE_DOMAIN, image.subarray(4)));

export const hostMessage = (identity: Uint8Array, appVersion: number, hostJson: Uint8Array): Bytes =>
  bytes(HOST_DOMAIN, identity, u32(appVersion), sha512(hostJson));

/** The computer side the device keeps with an app (host.sig || host.json), checked against
 * the developer's key for this app and version. */
export function openHostPart(blob: Uint8Array, devPubkey: Uint8Array, identity: Uint8Array, appVersion: number): Host {
  if (blob.length < 66) throw new PackageError("no host part");
  const sig = blob.subarray(0, 64);
  const hostJson = blob.subarray(64);
  if (!verifySig(devPubkey, sig, hostMessage(identity, appVersion, hostJson)))
    throw new PackageError("its host part isn't signed by its developer");
  let host: unknown;
  try {
    host = JSON.parse(fromUtf8(hostJson));
  } catch {
    throw new PackageError("its host part is not JSON");
  }
  checkHost(host);
  return host;
}

/** Whether `page` is the page host.json names: its length and SHA-512, and UTF-8 text. */
export function pageMatches(page: Uint8Array, named: { sha512: string; bytes: number }): boolean {
  if (page.length !== named.bytes || hex(sha512(page)) !== named.sha512) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(page);
    return true;
  } catch {
    return false;
  }
}

export function checkHost(host: unknown): asserts host is Host {
  const h = host as Record<string, unknown>;
  if (!h || typeof h !== "object" || Array.isArray(h) || typeof h.title !== "string" || !h.title.trim())
    throw new PackageError("host.json: no title");
  if (h.title.length > 32 || String(h.about ?? "").length > 160)
    throw new PackageError("host.json: title or about too long");
  if (h.developer != null && (typeof h.developer !== "string" || !h.developer.trim() || h.developer.length > 48))
    throw new PackageError("host.json: bad developer name");
  if (h.adapter != null && !(ADAPTERS as readonly string[]).includes(h.adapter as string))
    throw new PackageError(`host.json: an adapter this app doesn't know (${JSON.stringify(h.adapter)})`);
  const pg = h.page as Record<string, unknown> | undefined;
  if (
    pg != null &&
    !(
      typeof pg === "object" &&
      Object.keys(pg).every((k) => ["sha512", "bytes", "url"].includes(k)) &&
      (pg.url === undefined || pageUrlOk(pg.url)) &&
      typeof pg.sha512 === "string" &&
      /^[0-9a-f]{128}$/.test(pg.sha512) &&
      Number.isInteger(pg.bytes) &&
      (pg.bytes as number) >= 1 &&
      (pg.bytes as number) <= MAX_PAGE
    )
  )
    throw new PackageError("host.json: bad page");
  const ht = h.host_tool as Record<string, unknown> | undefined;
  if (ht != null && !(typeof ht === "object" && typeof ht.name === "string"))
    throw new PackageError("host.json: bad host_tool");
  try {
    if (h.cli != null) validate(h.cli);
    if (h.screen != null) {
      if (h.cli == null) throw new SchemaError("a screen needs commands");
      validateScreen(h.screen, h.cli as Cli);
    }
  } catch (e) {
    if (e instanceof SchemaError) throw new PackageError(`its computer side is malformed (${e.message})`);
    throw e;
  }
}

export interface PackageMeta {
  format: number;
  name: string;
  version?: string;
  app_id: string;
  app_version: number;
  ram: number;
  homepage?: string;
  repository?: string;
}

/** A link to show for an app or developer: https only, short, nothing but the address. */
export function webLink(u: unknown): string | null {
  if (typeof u !== "string" || u.length > 200 || /\s/.test(u)) return null;
  try {
    return new URL(u).protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** How a link reads: github.com/owner/repo, without https:// or a trailing slash. */
export const linkText = (u: string): string => u.replace(/^https:\/\//, "").replace(/\/$/, "");

export class Package {
  readonly metaJson: Bytes;
  readonly manifestBytes: Bytes;
  readonly image: Bytes;
  readonly elf: Bytes;
  readonly hostJson: Bytes;
  readonly hostSig: Bytes;
  readonly signature: Bytes;
  /** page.html: the app's page here */
  readonly page: Bytes | null;
  readonly meta: PackageMeta;
  readonly host: Host;
  readonly m: Manifest;

  constructor(
    data: Uint8Array,
    readonly fileName = "package.tfn",
  ) {
    let files: Record<string, Uint8Array>;
    try {
      if (data.length > MAX_PACKAGE) throw new Error("larger than a package can be");
      let total = 0;
      files = unzipSync(data, {
        filter: (f) => {
          total += f.originalSize;
          if (total > MAX_PACKAGE) throw new Error("larger than a package can be");
          return true;
        },
      });
      if (!files["tiffin-package.json"]) throw new Error("no tiffin-package.json");
      this.meta = JSON.parse(fromUtf8(files["tiffin-package.json"]));
    } catch (e) {
      throw new PackageError(`not a Tiffin package (${(e as Error).message})`);
    }
    if (!this.meta || typeof this.meta !== "object" || this.meta.format !== FORMAT)
      throw new PackageError("an older or newer package format than this page reads");
    try {
      for (const n of ["manifest.bin", "app.img", "app.elf", "host.json", "host.sig", "package.sig"])
        if (!files[n]) throw new Error(`no ${n}`);
      this.host = JSON.parse(fromUtf8(files["host.json"]));
    } catch (e) {
      throw new PackageError(`not a Tiffin package (${(e as Error).message})`);
    }
    const f = (n: string) => files[n] as Bytes;
    this.metaJson = f("tiffin-package.json");
    this.manifestBytes = f("manifest.bin");
    this.image = f("app.img");
    this.elf = f("app.elf");
    this.hostJson = f("host.json");
    this.hostSig = f("host.sig");
    this.signature = f("package.sig");
    this.page = (files["page.html"] as Bytes | undefined) ?? null;
    if (!this.host || typeof this.host !== "object" || Array.isArray(this.host))
      throw new PackageError("host.json is not a table");
    try {
      this.m = parseManifest(this.manifestBytes);
    } catch (e) {
      throw new PackageError((e as Error).message);
    }
  }

  get name(): string {
    return this.meta.name;
  }
  get appId(): string {
    return this.m.appId;
  }
  get appVersion(): number {
    return this.m.version;
  }
  get version(): string {
    return this.meta.version || String(this.m.version);
  }
  get developer(): Bytes {
    return this.m.devPubkey;
  }
  get identity(): Bytes {
    return this.m.identity;
  }
  get permissions(): number {
    return this.m.permissions;
  }
  get wallets(): WalletPath[] {
    return this.m.wallets;
  }
  /** The USB interfaces it declares. */
  get usb(): UsbDecl[] {
    return this.m.usb;
  }
  get ram(): number {
    return this.m.ram;
  }
  get title(): string {
    return this.host.title || this.appId;
  }
  get about(): string {
    return this.host.about ?? "";
  }

  /** What the device keeps with the installed app. */
  hostPart(): Bytes {
    return bytes(this.hostSig, this.hostJson);
  }

  /** Throws PackageError if the package must not be installed. */
  check(): void {
    if (typeof this.name !== "string" || !NAME_RE.test(this.name))
      throw new PackageError(`bad program name ${JSON.stringify(this.name)}`);
    if (!verifySig(this.developer, this.m.signature, this.m.message))
      throw new PackageError("the developer signature on the manifest is invalid");
    if (fromAscii(this.image.subarray(0, 4)) !== "TFNI" || !equal(imageCodeHash(this.image), this.m.codeHash))
      throw new PackageError("app.img is not the code the developer signed");
    const msg = bytes(
      PACKAGE_DOMAIN,
      ...[this.metaJson, this.manifestBytes, this.image, this.elf, this.hostJson, this.hostSig].map((x) => sha512(x)),
    );
    if (this.signature.length !== 64 || !verifySig(this.developer, this.signature, msg))
      throw new PackageError("the package signature is invalid (its contents changed after signing)");
    if (!verifySig(this.developer, this.hostSig, hostMessage(this.identity, this.appVersion, this.hostJson)))
      throw new PackageError("host.sig is not the developer's signature over host.json");
    if (this.meta.app_id !== this.appId || this.meta.app_version !== this.appVersion || this.meta.ram !== this.ram)
      throw new PackageError("tiffin-package.json does not match the signed manifest");
    if (this.permissions & SYSTEM_PERMS)
      throw new PackageError("it asks for system permissions, which only the firmware's own apps have");
    if (this.hostPart().length > MAX_HOST_PART) throw new PackageError("its host part is too large");
    checkHost(this.host);
    const named = this.host.page;
    if (!!named !== !!this.page) throw new PackageError(named ? "host.json names a page, but there is no page.html" : "page.html, but host.json names no page");
    if (named && this.page && !pageMatches(this.page, named)) throw new PackageError("page.html is not the page host.json names");
  }

  /** Bytes of code and data the app takes when it runs from RAM. */
  span(): number {
    return imageSpan(this.image);
  }

  /** What it takes on the Dabao: RAM installed or until restart, and store bytes. */
  footprint(): Footprint | null {
    return footprint(this.image, this.ram, this.hostPart().length);
  }

  /** The app's website or repository, as the developer gives it (https only). */
  get website(): string | null {
    return webLink(this.meta.homepage) ?? webLink(this.meta.repository);
  }

  /** The developer's name as the package gives it (in host.json, signed with the rest): not
   * checked by anyone but the developer. */
  get developerName(): string {
    return typeof this.host.developer === "string" ? this.host.developer : "";
  }

  developerHex(): string {
    return hex(this.developer);
  }
}
