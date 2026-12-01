/** Public docs origin (GitHub Pages). Override when migrating hosts. */
export const DOCS_SITE_URL = "https://docs.agentron.rocks";

/** MDX path segments → trailing-slash route (matches `trailingSlash: true`). */
export function mdxPathToRoute(mdxPath?: string[]): string {
  if (!mdxPath?.length) return "/";
  return `/${mdxPath.join("/")}/`;
}

/** Absolute self-canonical URL for a docs page. */
export function buildDocsCanonicalUrl(mdxPath?: string[]): string {
  const route = mdxPathToRoute(mdxPath);
  return `${DOCS_SITE_URL}${route}`;
}
