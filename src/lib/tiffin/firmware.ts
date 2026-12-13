// SPDX-License-Identifier: Apache-2.0
// Tiffin firmware releases (tiffin docs/firmware.md): `firmware/index.json` next to the site, a
// UF2 file per release and build. A download counts only if its size and SHA-256 are the ones
// the list gives; boot1 then checks the developer signature (any developer-key image boots on a
// Dabao in developer mode: revisit list).

import { FirmwareError, uf2Blocks, type Uf2Block } from "./boot1";
import { SITE_ROOT } from "../site";

/** New releases use default. Older lists may include a separate wallet build. */
export type Build = "default" | "ledger";

export interface FirmwareRelease {
  /** a date, `2026.12.03`, and a later build of the same day `2026.12.03.2` */
  version: string;
  build: Build;
  /** the UF2 file, relative to the list */
  file: string;
  size: number;
  sha256: string;
  notes?: string;
}

export const FIRMWARE_INDEX = `${SITE_ROOT}firmware/index.json`;

export function parseFirmwareIndex(data: unknown): FirmwareRelease[] {
  const idx = data as { format?: number; releases?: unknown[] };
  if (!idx || idx.format !== 1 || !Array.isArray(idx.releases)) throw new FirmwareError("Not a Tiffin firmware list");
  return idx.releases.filter((r): r is FirmwareRelease => {
    const x = r as FirmwareRelease;
    return (
      !!x &&
      /^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/.test(x.version) &&
      (x.build === "default" || x.build === "ledger") &&
      typeof x.file === "string" &&
      !x.file.includes("..") &&
      Number.isInteger(x.size) &&
      x.size > 0 &&
      /^[0-9a-f]{64}$/.test(x.sha256)
    );
  });
}

export async function loadFirmware(url = FIRMWARE_INDEX): Promise<{ url: string; releases: FirmwareRelease[] }> {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new FirmwareError(`No firmware list (${r.status})`);
  return { url: r.url || url, releases: parseFirmwareIndex(await r.json()) };
}

/** The newest release of a build. */
export function latest(releases: FirmwareRelease[], build: Build): FirmwareRelease | null {
  return releases.filter((r) => r.build === build).sort((a, b) => compareVersions(b.version, a.version))[0] ?? null;
}

export const appUsb = (version: string) => compareVersions(version, "2026.12.13.2") >= 0;

/** Stay on the running build on old mirrors. Both upgrade to the same image. */
export function candidate(releases: FirmwareRelease[], runningBuild?: string): FirmwareRelease | null {
  const legacy = runningBuild === "ledger" ? "ledger" : "default";
  return releases
    .filter((r) => r.build === (appUsb(r.version) ? "default" : legacy))
    .sort((a, b) => compareVersions(b.version, a.version))[0] ?? null;
}

/** Whether `r` is newer than what the Dabao runs (`null`: firmware that doesn't say: older). */
export const isNewer = (r: FirmwareRelease, running: string | null): boolean => !running || compareVersions(r.version, running) > 0;

/** Firmware versions part by part as numbers (`2026.12.03.10` is after `2026.12.03.9`). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

const hexOf = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Downloads a release and checks it: size, SHA-256, and every UF2 block. */
export async function downloadFirmware(r: FirmwareRelease, indexUrl: string, progress?: (got: number, total: number) => void): Promise<Uf2Block[]> {
  const res = await fetch(new URL(r.file, new URL(indexUrl, location.href)));
  if (!res.ok || !res.body) throw new FirmwareError(`Couldn't download the firmware (${res.status})`);
  const parts: Uint8Array[] = [];
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    if (got > r.size) throw new FirmwareError("The firmware download is larger than its release says");
    progress?.(got, r.size);
  }
  const data = new Uint8Array(got);
  let off = 0;
  for (const p of parts) {
    data.set(p, off);
    off += p.length;
  }
  if (got !== r.size || hexOf(await crypto.subtle.digest("SHA-256", data)) !== r.sha256)
    throw new FirmwareError("The firmware download doesn't match its release: not installing it");
  return uf2Blocks(data);
}
