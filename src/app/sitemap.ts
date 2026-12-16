import type { MetadataRoute } from "next";

import { getOpenRoles, getWorkProjects } from "@/lib/admin/cms/public";
import { noindexPaths } from "@/lib/admin/cms/seo";
import { SITE_URL } from "@/lib/constants";

/* Built per request: it follows what the console has published, and drops any
   path an SEO override marks noindex. */
export const dynamic = "force-dynamic";

const PAGES = ["/", "/work", "/services", "/about", "/careers", "/contact"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [projects, roles, hidden] = await Promise.all([getWorkProjects(), getOpenRoles(), noindexPaths()]);
  return [...PAGES, ...projects.map((p) => `/work/${p.id}`), ...roles.map((r) => `/careers/${r.slug}`)]
    .filter((path) => !hidden.has(path))
    .map((path) => ({ url: path === "/" ? SITE_URL : `${SITE_URL}${path}` }));
}
