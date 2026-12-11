// SPDX-License-Identifier: Apache-2.0
// The docs' sidebar: one group per folder of docs/, in reading order.
const group = (label, directory, collapsed = false) => ({
  label,
  collapsed,
  items: [{ autogenerate: { directory: `docs/${directory}` } }],
});

export const sidebar = [
  group("Get started", "get-started"),
  group("Use your Dabao", "use"),
  group("Apps", "apps"),
  group("Guides", "guides"),
  group("Build apps", "develop"),
  group("How Tiffin works", "concepts", true),
  group("Reference", "reference", true),
  group("Contribute", "contribute", true),
  {
    label: "Internals",
    collapsed: true,
    items: [
      ...["", "identity", "runtime-load", "app-store", "router", "app-data", "ram", "touch", "setup", "firmware", "packages", "cli"]
        .map((p) => `docs/internals${p && "/" + p}`),
      group("Apps", "internals/apps", true),
    ],
  },
];
