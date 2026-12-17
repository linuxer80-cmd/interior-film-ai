const BASE_URL = "https://interior-film-ai.vercel.app";

export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/gibun", "/samples", "/faq", "/estimate/"],
        disallow: ["/admin/", "/api/", "/customer/", "/worker/", "/dealer/", "/super-admin/", "/account/", "/login", "/signup"],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
