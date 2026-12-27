import CustomerHomepage from "../../components/CustomerHomepage";
import { loadCustomerHomepage } from "../../../lib/loadCustomerHomepage";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { slug = "" } = await params;
  const normalized = String(slug).trim().toLowerCase();
  const homepage = await loadCustomerHomepage(normalized);
  const company = homepage?.company;
  const profile = homepage?.profile;

  if (!company) {
    return { title: "인테리어필름 사진 견적", robots: { index: false } };
  }

  const name = profile?.business_name || company.company_name;
  const regions = Array.isArray(profile?.regions) ? profile.regions.join("·") : "";
  const title = `${regions ? `${regions} ` : ""}인테리어필름 ${name} | 싱크대·가구 필름 시공`;
  const description =
    profile?.introduction ||
    `${name}의 실제 시공 사례와 작업 안내를 확인하고 사진으로 예상 견적을 받아보세요.`;

  return {
    title,
    description,
    alternates: { canonical: normalized === "gibun" ? "/" : `/estimate/${normalized}` },
    ...(!profile && normalized !== "gibun" ? { robots: { index: false } } : {}),
    openGraph: { title, description, type: "website", locale: "ko_KR", siteName: name },
  };
}

export default async function CompanyEstimatePage({ params }) {
  const { slug = "" } = await params;

  return (
    <CustomerHomepage
      slug={String(slug).trim().toLowerCase()}
    />
  );
}
