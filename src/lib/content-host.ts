/**
 * Maple Content's own address. The same website answers there with the landing page and the Content workspace, nothing else.
 * "content.localhost" stands in for it on a developer's computer only.
 */
const contentHost = process.env.NODE_ENV === "development"
  ? /^content\.(?:maplestudios\.ai|localhost)\.?(?::\d+)?$/i
  : /^content\.maplestudios\.ai\.?(?::\d+)?$/i;

export const isContentHost = (host: string | null | undefined) => contentHost.test(host ?? "");

/** The origin a browser sends from that address. A request's own host never shapes it outside development. */
export const contentOrigin = (host: string) =>
  process.env.NODE_ENV === "development" && /localhost/i.test(host) ? `http://${host.toLowerCase()}` : "https://content.maplestudios.ai";
