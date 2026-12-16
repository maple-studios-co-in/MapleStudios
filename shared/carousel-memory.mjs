// One approved look per brand, and any number of excluded directions.
// The brand comes from the project's stored profile, never an item title.
export const routeNames = { "field-guide": "Field guide", "photo-essay": "Photo essay", "bold-type": "Bold type" };
export function describeTone(tone) {
  const palette = tone.warmth > 6 ? "warm" : tone.warmth < -6 ? "cool" : "neutral";
  const light = tone.brightness < 38 ? "dark" : tone.brightness > 65 ? "light" : "mid-tone";
  return palette + ", " + light;
}
export function describeLook(look) {
  const name = routeNames[look.route];
  if (look.mode === "avoid") return "Avoid the " + name + " direction for this brand.";
  return (
    "Prefer " +
    name +
    " with " +
    look.font +
    " headlines. Use " +
    look.ink +
    " on " +
    look.paper +
    " or reverse them. Accent " +
    look.accent +
    ". Keep type clear of the main subject." +
    (look.tone ? " Prefer a " + describeTone(look.tone) + " photo palette." : "")
  );
}
export function activeLooks(profile, guidance) {
  return profile.learningEnabled
    ? guidance
        .filter((rule) => rule.status === "active" && rule.look?.brand === profile.brand.name)
        .map((rule) => rule.look)
    : [];
}
export function replacesLook(a, b) {
  return a.brand === b.brand && ((a.mode === "prefer" && b.mode === "prefer") || a.route === b.route);
}
