import { notFound } from "next/navigation";
import { loadCustomerHomepage } from "../../../../lib/loadCustomerHomepage";

export const dynamic = "force-dynamic";

function companyInfo(homepage) {
  const company = homepage?.company;
  const profile = homepage?.profile;
  if (!company) return null;
  return {
    name: profile?.business_name || company.company_name,
    regions: Array.isArray(profile?.regions) ? profile.regions : [],
    address: profile?.business_address || "",
    phone: profile?.public_phone || company.phone || "",
    blogUrl: profile?.blog_url || "",
    instagramUrl: profile?.instagram_url || "",
    contactUrl: homepage?.settings?.contact_url || "",
  };
}

function buildFaqs(info) {
  const regionText = info.regions.length ? info.regions.join(", ") : "상담 지역";
  return [
    {
      q: "싱크대 필름 시공 비용은 얼마인가요?",
      a: `싱크대 크기, 문짝 개수, 필름 종류, 기존 상태에 따라 달라집니다. ${info.name}에 사진 보내주시면 시공 가능 여부와 함께 견적을 안내드립니다.`,
    },
    {
      q: "싱크대를 교체하지 않고 필름만 붙여도 되나요?",
      a: "네. 기존 싱크대 구조가 튼튼하면 철거·교체 없이 인테리어필름으로 색상과 분위기를 바꿀 수 있습니다.",
    },
    {
      q: "시공 기간은 얼마나 걸리나요?",
      a: "시공 범위에 따라 달라집니다. 견적 상담 때 정확한 일정을 안내드립니다.",
    },
    {
      q: "체리색 문틀이나 문도 화이트로 바꿀 수 있나요?",
      a: "네. 문, 문틀, 샷시, 신발장 등 체리 컬러를 화이트 계열 필름으로 바꿀 수 있습니다. 필름이 겹쳐지는 부분은 한 번 더 감싸 붙여 이음선이 보이지 않게 마감합니다.",
    },
    {
      q: "시공 지역은 어디인가요?",
      a: `${info.name}의 시공 지역은 ${regionText}입니다. 다른 지역은 상담 후 안내드립니다.`,
    },
  ];
}

export async function generateMetadata({ params }) {
  const { slug = "" } = await params;
  const homepage = await loadCustomerHomepage(String(slug).trim().toLowerCase());
  const info = companyInfo(homepage);
  if (!info) return { title: "자주 묻는 질문", robots: { index: false } };
  return {
    title: `${info.name} 인테리어필름 자주 묻는 질문`,
    description: `${info.name}이 답하는 싱크대 필름 비용, 기간, 견적 방법, 시공 지역 자주 묻는 질문입니다.`,
    ...(!homepage.profile ? { robots: { index: false } } : {}),
    alternates: { canonical: `/estimate/${String(slug).trim().toLowerCase()}/faq` },
  };
}

export default async function CompanyFaqPage({ params }) {
  const { slug = "" } = await params;
  const normalized = String(slug).trim().toLowerCase();
  const homepage = await loadCustomerHomepage(normalized);
  const info = companyInfo(homepage);
  if (!info) notFound();

  const faqs = buildFaqs(info);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LocalBusiness",
        name: info.name,
        url: `https://interior-film-ai.vercel.app/estimate/${normalized}`,
        ...(info.address
          ? { address: { "@type": "PostalAddress", streetAddress: info.address, addressCountry: "KR" } }
          : {}),
        ...(info.phone ? { telephone: info.phone } : {}),
        sameAs: [info.blogUrl, info.instagramUrl].filter(Boolean),
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "40px 20px", lineHeight: 1.7 }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <h1>{info.name} 인테리어필름, 자주 묻는 질문</h1>
      {faqs.map((item) => (
        <section key={item.q} style={{ marginTop: 32 }}>
          <h2>{item.q}</h2>
          <p>{item.a}</p>
        </section>
      ))}
      <section style={{ marginTop: 40 }}>
        <h2>견적 문의</h2>
        <p>사진 보내주시면 시공 가능 여부 안내드립니다.</p>
        {info.contactUrl ? <p><a href={info.contactUrl}>문의하기</a></p> : null}
      </section>
    </main>
  );
}
