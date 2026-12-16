import type { ItemSummary, PostResult } from "./api";
import type { Row } from "./views";

export const directions = [
  {
    name: "Field guide",
    colors: ["#183853", "#f2eadb", "#758c99"],
    text: "Alternate close-up photography with numbered instructions. Use natural side light, navy type on warm paper and one clear gesture per frame.",
  },
  {
    name: "In the studio",
    colors: ["#493328", "#c69867", "#f4dfbb"],
    text: "Show the hands behind the process. Use warm directional light, textured surfaces, tight crops and restrained editorial captions.",
  },
  {
    name: "Bold type",
    colors: ["#191817", "#f6f4e8", "#ee633b"],
    text: "Use oversize type and a single orange accent against ink and ivory. Alternate minimal product stills with short typographic statements.",
  },
];

export function movable({ item, variant }: Row) {
  return (
    !item.archived &&
    !item.publishingLock &&
    !!variant?.intendedAt &&
    ["idea", "ready", "in_production", "changes_requested"].includes(variant.status)
  );
}
export function conflicting(items: ItemSummary[], row: Row, time: string) {
  return items.some(
    (i) =>
      !i.archived &&
      i.id !== row.item.id &&
      i.variants.some(
        (v) => v.channel === row.variant?.channel && !!v.intendedAt && Date.parse(v.intendedAt) === Date.parse(time),
      ),
  );
}
export function workItems(rows: Row[]) {
  return Array.from(
    new Map(
      rows
        .filter(({ item, variant }) => !item.archived && variant?.status !== "published")
        .map((r) => [r.item.id, r.item]),
    ).values(),
  );
}
export function feedRows(rows: Row[]) {
  return rows
    .filter(
      ({ item, variant }) =>
        !item.archived &&
        variant?.channel === "instagram" &&
        !!variant.intendedAt &&
        ["carousel", "image", "reel"].includes(item.format),
    )
    .sort((a, b) => Date.parse(b.variant!.intendedAt!) - Date.parse(a.variant!.intendedAt!));
}

export function performance(rows: PostResult[], month: string) {
  const totals = new Map<
    string,
    { channel: PostResult["channel"]; format: string; posts: number; views: number; interactions: number }
  >();
  for (const r of rows) {
    const day = new Date(Date.parse(r.publishedAt) + 19800000).toISOString().slice(0, 7);
    if (day !== month || r.views <= 0) continue;
    const key = r.channel + "/" + r.format;
    const entry = totals.get(key) ?? { channel: r.channel, format: r.format, posts: 0, views: 0, interactions: 0 };
    entry.views += r.views;
    entry.interactions += r.interactions;
    entry.posts++;
    totals.set(key, entry);
  }
  const groups = Array.from(totals.values(), (g) => ({ ...g, rate: (g.interactions / g.views) * 100 })).sort(
    (a, b) => b.rate - a.rate,
  );
  const suggestions = [];
  for (const channel of new Set(groups.map((g) => g.channel))) {
    const [first, next] = groups.filter((g) => g.channel === channel && g.posts >= 2);
    if (first && next && first.rate.toFixed(2) !== next.rate.toFixed(2)) suggestions.push({ first, next });
  }
  return { groups, suggestions };
}
