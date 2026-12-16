/**
 * What Maple could offer a lead, kept as ordinary tags so filters, segments, import and export already work with them.
 * The words are the stored values: change one here and older leads keep the old tag.
 */
export const offers = [
  { group: "Our products", items: ["Keeri", "Shoku", "Dundies", "Content Engine"] },
  { group: "Services", items: ["Custom system", "AI automation", "Website", "Online store", "Branding", "Marketing", "AI ads", "Video and content"] },
] as const;
const known = new Map(offers.flatMap((o) => o.items).map((name) => [name.toLowerCase(), name as string]));

/** Someone may type "shoku" or import "WEBSITE"; it is the same offer. */
export const asOffer = (tag: string) => known.get(tag.trim().toLowerCase());
export const splitOffers = (tags: string[]) => ({ offers: tags.flatMap((t) => asOffer(t) ?? []).filter((t, i, all) => all.indexOf(t) === i), others: tags.filter((t) => !asOffer(t)) });
/** Turns one offer on or off, leaving every other tag as it was. */
export const toggleOffer = (tags: string[], offer: string) => (tags.some((t) => asOffer(t) === offer) ? tags.filter((t) => asOffer(t) !== offer) : [...tags, offer]);
