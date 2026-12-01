import type { MetadataRoute } from "next";
import { getDocsRoutes } from "../lib/docs-routes";
import { DOCS_SITE_URL } from "../lib/docs-site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return getDocsRoutes().map((route) => ({
    url: `${DOCS_SITE_URL}${route === "/" ? "/" : route}`,
    lastModified,
    changeFrequency: "weekly",
    priority: route === "/" ? 1 : 0.7,
  }));
}
