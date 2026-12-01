import type { Metadata } from "next";
import { generateStaticParamsFor, importPage } from "nextra/pages";
import { buildDocsCanonicalUrl } from "../../lib/docs-site";
import { PageWrapper } from "../page-wrapper";

export const generateStaticParams = generateStaticParamsFor("mdxPath");

export async function generateMetadata(props: {
  params: Promise<{ mdxPath?: string[] }>;
}): Promise<Metadata> {
  const params = await props.params;
  const { metadata } = await importPage(params.mdxPath);
  const canonical = buildDocsCanonicalUrl(params.mdxPath);
  const base = (metadata ?? {}) as Metadata;
  return {
    ...base,
    alternates: {
      ...base.alternates,
      canonical,
    },
  };
}

export default async function Page(props: {
  params: Promise<{ mdxPath?: string[] }>;
  children?: React.ReactNode;
}) {
  const params = await props.params;
  const result = await importPage(params.mdxPath);
  const { default: MDXContent, toc = [], metadata, sourceCode } = result;
  return (
    <PageWrapper toc={toc} metadata={metadata ?? {}} sourceCode={sourceCode}>
      <MDXContent {...props} params={params} />
    </PageWrapper>
  );
}
