// SPDX-License-Identifier: Apache-2.0
// Tiffin's own apps: an app id alone says nothing (any developer can sign a package with any id),
// so the pages and icons made for Tiffin's apps go only to apps signed with Tiffin's key.

/** The key Tiffin's own apps are signed with (tiffin-apps README). */
export const TIFFIN_DEVELOPER = "f8d612f1838b9601c897fec67c5026cb0125b335a95df0512493e626b079474c";

/** Whether a developer key, whole or the 8-byte start the app table gives, is Tiffin's. */
export function isTiffinKey(devKey: string | null | undefined): boolean {
  const k = (devKey ?? "").toLowerCase();
  return k.length >= 16 && TIFFIN_DEVELOPER.startsWith(k);
}

/** Whether this is Tiffin's own app with this id. */
export function isTiffinApp(a: { appId: string | null; devKey: string } | null | undefined, appId: string): boolean {
  return !!a && a.appId === appId && isTiffinKey(a.devKey);
}
