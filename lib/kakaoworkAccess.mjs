// KakaoWork content-writing is not finished yet, so it is limited to an
// allow-list of companies. Default: only 기분좋은공간 (slug "gibun").
// Widen later with KAKAOWORK_ALLOWED_COMPANY_SLUGS="gibun,other-slug".
export function allowedKakaoworkSlugs(env = process.env) {
  const raw = env?.KAKAOWORK_ALLOWED_COMPANY_SLUGS;
  const list = typeof raw === 'string' && raw.trim()
    ? raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    : ['gibun'];
  return new Set(list);
}

export function canUseKakaowork(companySlug, env = process.env) {
  if (!companySlug) return false;
  return allowedKakaoworkSlugs(env).has(String(companySlug).trim().toLowerCase());
}
