export const metadata = {
  title: "인천 싱크대 필름 비용·기간 자주 묻는 질문",
  description:
    "인천 인테리어필름 기분좋은공간이 답하는 싱크대 필름 시공 비용, 기간, 견적 방법, 시공 가능 여부 자주 묻는 질문입니다.",
  alternates: { canonical: "/faq" },
};

const FAQS = [
  {
    q: "인천 싱크대 필름 시공 비용은 얼마인가요?",
    a: "싱크대 크기, 문짝 개수, 필름 종류, 기존 상태에 따라 달라집니다. 사진 보내주시면 시공 가능 여부와 함께 견적을 안내드립니다. 카카오톡 intefilm으로 사진을 보내주세요.",
  },
  {
    q: "싱크대를 교체하지 않고 필름만 붙여도 되나요?",
    a: "네. 기존 싱크대 구조가 튼튼하면 철거·교체 없이 인테리어필름으로 색상과 분위기를 바꿀 수 있습니다. 하부장만 부분 시공하는 경우도 많습니다.",
  },
  {
    q: "시공 기간은 얼마나 걸리나요?",
    a: "싱크대 한 세트 기준 보통 하루 안에 마무리되는 경우가 많습니다. 시공 범위에 따라 달라지므로 견적 상담 때 정확한 일정을 안내드립니다.",
  },
  {
    q: "체리색 문틀이나 문도 화이트로 바꿀 수 있나요?",
    a: "네. 문, 문틀, 샷시, 신발장, 붙박이장 등 체리 컬러 가구와 몰딩을 화이트 계열 필름으로 바꿀 수 있습니다. 필름이 겹쳐지는 부분은 한 번 더 감싸 붙여 이음선이 보이지 않게 마감합니다.",
  },
  {
    q: "견적은 어떻게 받나요?",
    a: "카카오톡 intefilm으로 시공할 곳 사진을 보내주시면 됩니다. AI 사진 견적 페이지에서도 대략적인 견적을 먼저 확인할 수 있습니다.",
  },
  {
    q: "시공 지역은 어디인가요?",
    a: "인천을 중심으로 시공합니다. 기분좋은공간은 인천 서해구 연희로45번길 8 1층에 있습니다. 다른 지역은 상담 후 안내드립니다.",
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "LocalBusiness",
      name: "기분좋은공간 인테리어필름",
      url: "https://interior-film-ai.vercel.app",
      address: {
        "@type": "PostalAddress",
        streetAddress: "연희로45번길 8 1층",
        addressLocality: "인천 서해구",
        addressCountry: "KR",
      },
      sameAs: [
        "https://blog.naver.com/intefilm",
        "https://www.instagram.com/intefilm_",
      ],
      makesOffer: {
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: "인천 싱크대·가구 인테리어필름 시공",
          areaServed: "인천",
        },
      },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  ],
};

export default function FaqPage() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "40px 20px", lineHeight: 1.7 }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <h1>인천 싱크대 필름, 자주 묻는 질문</h1>
      <p>
        인테리어필름 시공 전문 기분좋은공간이 비용, 기간, 견적 방법을 정리했습니다.
      </p>
      {FAQS.map((item) => (
        <section key={item.q} style={{ marginTop: 32 }}>
          <h2>{item.q}</h2>
          <p>{item.a}</p>
        </section>
      ))}
      <section style={{ marginTop: 40 }}>
        <h2>견적 문의</h2>
        <p>
          사진 보내주시면 시공 가능 여부 안내드립니다. 카카오톡 intefilm, 인천 서해구
          연희로45번길 8 1층 기분좋은공간입니다.
        </p>
      </section>
    </main>
  );
}
