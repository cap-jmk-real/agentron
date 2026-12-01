import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getDocsRoutes } from "../../../../apps/docs/lib/docs-routes";
import { DOCS_SITE_URL } from "../../../../apps/docs/lib/docs-site";

describe("getDocsRoutes", () => {
  it("lists every MDX page with trailing slashes", () => {
    const routes = getDocsRoutes();
    expect(routes.length).toBeGreaterThan(10);
    expect(routes).toContain("/");
    expect(routes).toContain("/openclaw-integration/");
    for (const route of routes) {
      expect(route === "/" || route.endsWith("/")).toBe(true);
    }
  });

  it("matches the number of indexable MDX files under content/", () => {
    const contentDir = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../../../apps/docs/content"
    );

    function countMdx(dir: string): number {
      let n = 0;
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name.startsWith("_") || ent.name.startsWith(".")) continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          n += countMdx(full);
        } else if (ent.name.endsWith(".mdx")) {
          n += 1;
        }
      }
      return n;
    }

    expect(getDocsRoutes().length).toBe(countMdx(contentDir));
  });

  it("yields sitemap URLs on the public docs host", () => {
    const sample = getDocsRoutes()
      .slice(0, 3)
      .map((route) => `${DOCS_SITE_URL}${route}`);
    for (const url of sample) {
      expect(url.startsWith(DOCS_SITE_URL)).toBe(true);
    }
  });
});
