// SPDX-License-Identifier: Apache-2.0

export const kib = (n: number | null): string => (n === null ? "–" : `${Math.round(n / 1024)} KiB`);

/** Bytes as KiB, or MiB from 1 MiB on. */
export const size = (n: number | null): string =>
  n === null ? "–" : n >= 1024 * 1024 ? `${(n / 1048576).toFixed(1)} MiB` : kib(n);

export function minutes(s: number): string {
  return s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`;
}

export function shortKey(hex: string): string {
  return hex.slice(0, 16).replace(/(.{4})/g, "$1 ").trim();
}

export function save(data: Uint8Array | string, name: string, type = "application/octet-stream") {
  const blob = new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function readFile(f: File): Promise<Uint8Array> {
  return f.arrayBuffer().then((b) => new Uint8Array(b));
}
