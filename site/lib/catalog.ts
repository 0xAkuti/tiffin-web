// SPDX-License-Identifier: Apache-2.0
// The Tiffin apps, read at build time from the catalog mirror (npm run catalog: public/catalog/),
// with what each package declares: version, permissions, RAM, commands, page. The site's app pages
// are made from this, so they always describe the release the manager installs.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { Package, footprint } from "../../src/lib/tiffin/package";
import { permNames, permInfo, walletInfo, type PermInfo } from "../../src/lib/tiffin/manifest";
import { SHOWCASE, type Showcase } from "./showcase";

const CATALOG = resolve(process.cwd(), "public/catalog");

export interface IndexEntry {
  name: string;
  app_id: string;
  title?: string;
  description: string;
  developer: string;
  developer_name?: string;
  developer_url?: string;
  source: string;
  package: string;
  homepage?: string;
  url: string;
  version: string;
}

export interface Command {
  name: string;
  label?: string;
  help?: string;
  touch: boolean;
  usage: string;
}

export interface CatalogApp {
  name: string;
  appId: string;
  title: string;
  about: string;
  version: string;
  developer: string;
  developerName?: string;
  developerUrl?: string;
  source: string;
  sourceUrl: string;
  packageUrl: string;
  packageBytes: number;
  permissions: (PermInfo & { name: string })[];
  wallets: (PermInfo & { path: string })[];
  ram: number;
  keptRam: number | null;
  stored: number | null;
  cliName?: string;
  commands: Command[];
  adapter?: string;
  page: boolean;
  show: Showcase;
}

function usage(cli: string, c: { name: string; args?: { name: string; option?: boolean; many?: boolean; default?: unknown }[] }) {
  const args = (c.args ?? []).map((a) => {
    const n = a.option ? `--${a.name} ${a.name.toUpperCase()}` : a.name.toUpperCase();
    const m = a.many ? `${n}...` : n;
    return a.option || a.default !== undefined || a.many ? `[${m}]` : m;
  });
  return ["tiffin", cli, c.name, ...args].join(" ");
}

function githubUrl(source: string): string {
  const m = /^github:([^@#]+)/.exec(source);
  return m ? `https://github.com/${m[1]}` : source;
}

let cached: CatalogApp[] | null = null;

/** The apps of the catalog, in the order Tiffin shows them. */
export function catalogApps(): CatalogApp[] {
  if (cached) return cached;
  const indexFile = resolve(CATALOG, "index.json");
  if (!existsSync(indexFile)) throw new Error("No app catalog: run `npm run catalog` first (public/catalog/index.json)");
  const index = JSON.parse(readFileSync(indexFile, "utf8")) as { apps: IndexEntry[] };
  // an app the index lists before a release has its package isn't shown yet
  const apps = index.apps.filter((e) => e.url).map((e): CatalogApp => {
    const data = readFileSync(resolve(CATALOG, e.url));
    const p = new Package(new Uint8Array(data), e.url);
    const fp = footprint(p.image, p.ram, p.hostPart().length);
    const cli = p.host.cli;
    return {
      name: e.name,
      appId: e.app_id,
      title: p.title,
      about: p.about || e.description,
      version: p.version,
      developer: e.developer,
      developerName: e.developer_name,
      developerUrl: e.developer_url,
      source: e.source,
      sourceUrl: githubUrl(e.source),
      packageUrl: `/catalog/${e.url}`,
      packageBytes: data.length,
      permissions: permNames(p.permissions).map((n) => ({ name: n, ...permInfo(n) })),
      wallets: p.wallets.map(walletInfo),
      ram: p.ram,
      keptRam: fp?.keptRam ?? null,
      stored: fp?.stored ?? null,
      cliName: cli?.name,
      commands: (cli?.commands ?? []).map((c) => ({
        name: c.name,
        label: c.label,
        help: c.help,
        touch: !!c.touch,
        usage: usage(cli!.name, c),
      })),
      adapter: p.host.adapter,
      page: !!p.page,
      show: SHOWCASE[e.name] ?? { tagline: p.about || e.description, points: [], group: "more" },
    };
  });
  const order = Object.keys(SHOWCASE);
  apps.sort((a, b) => (order.indexOf(a.name) + 1 || 99) - (order.indexOf(b.name) + 1 || 99));
  return (cached = apps);
}

export const kib = (n: number) => `${Math.round(n / 1024)} KiB`;
