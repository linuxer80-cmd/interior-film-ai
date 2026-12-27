import { createClient } from "@supabase/supabase-js";

const BASE_URL = "https://interior-film-ai.vercel.app";

export const dynamic = "force-dynamic";

export default async function sitemap() {
  const routes = [
    { url: `${BASE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE_URL}/samples`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE_URL}/faq`, changeFrequency: "monthly", priority: 0.8 },
  ];

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    try {
      const db = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data } = await db
        .from("companies")
        .select("id,slug")
        .eq("is_active", true)
        .limit(500);
      const activeCompanies = (data || []).filter((company) =>
        /^[a-z0-9-]{1,100}$/.test(company.slug || "")
      );
      if (!activeCompanies.length) return routes;

      const { data: profiles } = await db
        .from("company_public_profiles")
        .select("company_id")
        .eq("is_published", true)
        .in("company_id", activeCompanies.map((company) => company.id));
      const publishedIds = new Set((profiles || []).map((profile) => profile.company_id));
      const companies = activeCompanies.filter((company) => publishedIds.has(company.id));
      const publishedSlugs = new Set(companies.map((company) => company.slug));
      for (const company of companies) {
        if (company.slug !== "gibun") {
          routes.push({ url: `${BASE_URL}/estimate/${company.slug}`, changeFrequency: "weekly", priority: 0.9 });
        }
        routes.push({ url: `${BASE_URL}/estimate/${company.slug}/faq`, changeFrequency: "monthly", priority: 0.7 });
      }
      const { data: cases } = await db
        .from("company_public_cases")
        .select("id,companies!inner(slug)")
        .eq("is_published", true)
        .eq("companies.is_active", true)
        .limit(1000);
      for (const item of cases || []) {
        const slug = item.companies?.slug;
        if (!publishedSlugs.has(slug) || !item.id) continue;
        routes.push({
          url: `${BASE_URL}/estimate/${slug}/cases/${item.id}`,
          changeFrequency: "monthly",
          priority: 0.6,
        });
      }
    } catch {
      // 업체 목록을 못 불러오면 기본 경로만 제공합니다.
    }
  }

  return routes;
}
