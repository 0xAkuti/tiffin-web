// SPDX-License-Identifier: Apache-2.0
// The site's root. The manager is served under /manage/ (scripts/build.mjs); the app catalog,
// the firmware list and the docs are served from the root, next to the landing page.
export const SITE_ROOT: string = import.meta.env?.VITE_SITE_ROOT ?? "/";

export const docsUrl = (path = "") => `${SITE_ROOT}docs/${path.replace(/^\//, "")}`;
