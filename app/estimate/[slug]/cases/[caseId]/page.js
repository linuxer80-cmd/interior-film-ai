import { notFound } from "next/navigation";
import { loadCustomerHomepage } from "../../../../../lib/loadCustomerHomepage";

export const dynamic = "force-dynamic";

async function loadCase(slug, caseId) {
  const homepage = await loadCustomerHomepage(slug);
  if (!homepage?.company) return null;
  const item = (homepage.cases || []).find((c) => String(c.id) === String(caseId));
  if (!item) return null;
  const name = homepage.profile?.business_name || homepage.company.company_name;
  return { homepage, item, name };
}

export async function generateMetadata({ params }) {
  const { slug = "", caseId = "" } = await params;
  const loaded = await loadCase(String(slug).trim().toLowerCase(), caseId);
  if (!loaded) return { title: "시공 사례" };
  const { item, name } = loaded;
  const title = `${item.region ? `${item.region} ` : ""}${item.title} | ${name} 인테리어필름`;
  const description =
    item.description ||
    `${name}의 ${item.category || "인테리어필름"} 시공 전후 사례입니다. 사진 보내주시면 시공 가능 여부 안내드립니다.`;
  return {
    title,
    description,
    alternates: { canonical: `/estimate/${slug}/cases/${caseId}` },
    openGraph: {
      title,
      description,
      type: "article",
      locale: "ko_KR",
      siteName: name,
      images: item.after?.[0] ? [{ url: item.after[0], alt: item.title }] : undefined,
    },
  };
}

export default async function CompanyCasePage({ params }) {
  const { slug = "", caseId = "" } = await params;
  const normalized = String(slug).trim().toLowerCase();
  const loaded = await loadCase(normalized, caseId);
  if (!loaded) notFound();
  const { item, name } = loaded;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: item.title,
    description: item.description || undefined,
    image: item.after?.[0] || undefined,
    author: { "@type": "LocalBusiness", name },
    about: {
      "@type": "Service",
      name: `${item.region || ""} ${item.category || "인테리어필름"} 시공`.trim(),
      provider: { "@type": "LocalBusiness", name },
    },
  };

  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: "40px 20px", lineHeight: 1.7 }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <p><a href={`/estimate/${normalized}`}>{name} 홈으로</a></p>
      <h1>{item.region ? `${item.region} ` : ""}{item.title}</h1>
      {item.film ? <p>사용 필름: {item.film}</p> : null}
      {item.description ? <p>{item.description}</p> : null}
      {item.before?.length ? (
        <section>
          <h2>시공 전</h2>
          {item.before.map((src) => (
            <img key={src} src={src} alt={`${item.title} 시공 전`} style={{ width: "100%", borderRadius: 12, marginBottom: 12 }} />
          ))}
        </section>
      ) : null}
      <section>
        <h2>시공 후</h2>
        {item.after.map((src) => (
          <img key={src} src={src} alt={`${item.title} 시공 후`} style={{ width: "100%", borderRadius: 12, marginBottom: 12 }} />
        ))}
      </section>
      <section style={{ marginTop: 32 }}>
        <h2>비슷하게 바꾸고 싶다면</h2>
        <p>사진 보내주시면 시공 가능 여부 안내드립니다.</p>
        <p><a href={`/estimate/${normalized}`}>{name}에 견적 문의하기</a></p>
      </section>
    </main>
  );
}
