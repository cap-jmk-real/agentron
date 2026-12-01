import { describe, expect, it } from "vitest";
import {
  DOCS_SITE_URL,
  buildDocsCanonicalUrl,
  mdxPathToRoute,
} from "../../../../apps/docs/lib/docs-site";

describe("docs-site", () => {
  it("builds trailing-slash routes from mdxPath", () => {
    expect(mdxPathToRoute()).toBe("/");
    expect(mdxPathToRoute([])).toBe("/");
    expect(mdxPathToRoute(["quick-start"])).toBe("/quick-start/");
    expect(mdxPathToRoute(["concepts", "tools"])).toBe("/concepts/tools/");
  });

  it("builds self-canonical URLs on the docs origin", () => {
    expect(buildDocsCanonicalUrl()).toBe(`${DOCS_SITE_URL}/`);
    expect(buildDocsCanonicalUrl(["openclaw-integration"])).toBe(
      `${DOCS_SITE_URL}/openclaw-integration/`
    );
  });
});
