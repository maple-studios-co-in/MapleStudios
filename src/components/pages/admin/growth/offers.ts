/**
 * What Maple could offer a lead. Each is an ordinary tag holding the offer's name, so filters, segments, import and export
 * already work with it. The list itself is kept by the server and changed from Leads.
 */
export type Offer = { id: string; name: string; group: "product" | "ai" | "service"; active: boolean; leads: number };
export const groups: { id: Offer["group"]; label: string }[] = [{ id: "product", label: "Our products" }, { id: "ai", label: "AI and systems" }, { id: "service", label: "Services" }];

/** Someone may type "shoku" or import "WEBSITE"; it is the same offer. One that was removed still reads properly on older leads. */
export const asOffer = (tag: string, list: Offer[]) => list.find((o) => o.name.toLowerCase() === tag.trim().toLowerCase())?.name;
export const splitOffers = (tags: string[], list: Offer[]) => ({ offers: [...new Set(tags.flatMap((t) => asOffer(t, list) ?? []))], others: tags.filter((t) => !asOffer(t, list)) });
/** Turns one offer on or off, leaving every other tag as it was. */
export const toggleOffer = (tags: string[], offer: string) => {
  const is = (t: string) => t.trim().toLowerCase() === offer.toLowerCase();
  return tags.some(is) ? tags.filter((t) => !is(t)) : [...tags, offer];
};
/** Removed offers are not suggested, but stay where they are already in use so they can be seen and taken off. */
export const choices = (list: Offer[], tags: string[]) => groups.map((g) => ({ ...g, items: list.filter((o) => o.group === g.id && (o.active || tags.some((t) => asOffer(t, [o])))) })).filter((g) => g.items.length);
