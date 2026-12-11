// SPDX-License-Identifier: Apache-2.0
// The docs come from docs/ at the top of the repo; their ids keep the docs/ prefix, so every
// page is served under /docs/.
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { docsSchema } from "@astrojs/starlight/schema";

export const collections = {
  docs: defineCollection({
    loader: glob({ base: ".", pattern: "docs/**/[^_]*.{md,mdx}" }),
    schema: docsSchema(),
  }),
};
