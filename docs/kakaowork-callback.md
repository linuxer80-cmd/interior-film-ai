# 카카오워크 업체별 봇 연결

앱을 쓰는 업체마다 자기 카카오워크 워크스페이스의 봇을 등록하는 구조입니다. 단일 서버 환경변수 키를 쓰지 않습니다.

온라인 글쓰기 기능이 아직 완성되지 않아, 지금은 허용 목록 업체만 메뉴·화면·콜백을 쓸 수 있습니다. 기본값은 기분좋은공간(slug `gibun`)만 허용하고, 다른 업체 관리자에게는 메뉴가 보이지 않으며 직접 주소로 접근해도 API가 403으로 차단합니다. 허용 업체를 늘리려면 환경변수 `KAKAOWORK_ALLOWED_COMPANY_SLUGS`에 slug를 쉼표로 구분해 넣습니다(`lib/kakaoworkAccess.mjs`).

- 업체 관리자 설정 화면: `/admin/kakaowork` (관리자 홈 → 카카오워크 봇 연결). 업체 owner만 접근합니다. 업체는 로그인 프로필에서 정해지며 요청으로 받지 않습니다.
- 등록 API: `app/api/admin/kakaowork/route.js`, `lib/kakaoworkServer.js`. 저장 전에 `GET https://api.kakaowork.com/v1/bots.info`로 키를 검증합니다.
- 키 저장: `kakaowork_connections.app_key_ciphertext`에 AES-256-GCM 암호화(`lib/kakaoworkCrypto.mjs`). HKDF 루트는 온라인 영업과 같은 서버 전용 `MARKETING_TOKEN_ENCRYPTION_KEY`(없으면 `SUPABASE_SERVICE_ROLE_KEY`), AAD는 업체 ID와 봇 ID로 묶습니다. 화면에는 마스킹만 표시하고 키를 반환·기록하지 않습니다.
- 업체별 콜백 URL: `https://interior-film-ai.vercel.app/api/kakaowork/callback/{callback_token}`. 토큰은 업체마다 무작위 발급되며 키를 바꿔도 유지됩니다. 콜백은 토큰으로 업체를 식별하고, 그 업체 키로 `Authorization: Bearer {JWT}` RS256 서명을 검증한 뒤 이벤트를 업체와 연결해 `kakaowork_callback_events`에 저장합니다. JWKS 캐시는 키 해시별로 분리합니다.
- 마이그레이션: `supabase/migrations/20270102123000_kakaowork_callback_events.sql` (연결·이벤트 테이블, RLS, service_role 전용).

## 업체 관리자 등록 순서

1. 카카오워크 관리자(admin.kakaowork.com) → 봇(Bot) 관리 → 봇(Bot) 개발자 관리에서 본인을 개발자로 추가합니다.
2. 봇(Bot) 개발에서 봇을 만들고, 봇 상세 → 봇(Bot) 기본 정보 → App Key '보기'로 값을 확인합니다.
3. 앱 관리자 홈 → 카카오워크 봇 연결에서 App Key를 입력해 저장합니다. 봇 정보가 조회되고 업체 콜백 주소가 표시됩니다.
4. 카카오워크 관리자 → 봇 상세 → 봇(Bot) 권한 및 연동에서 Callback URL에 업체 콜백 주소를 입력하고, 인증서 발급 후 검증하기를 통과시킵니다.
5. 봇(Bot) 사용성 설정에서 대화 기능 사용을 켭니다.
6. 채팅방에서 봇을 호출해 테스트 메시지와 사진을 보내고 이벤트가 업체와 연결돼 저장되는지 확인합니다.

## 배포 전제

- Supabase 마이그레이션 적용이 먼저 필요합니다. 테이블이 없으면 설정 화면과 콜백이 동작하지 않습니다.
- 암호화 루트 환경변수가 바뀌면 저장된 키를 복호화할 수 없어 업체가 다시 등록해야 합니다.

## 미검증

- 대화형 봇 호출 시 사진 첨부가 콜백 페이로드에 포함되는지는 아직 확인되지 않았습니다. 첫 테스트 콜백의 저장 페이로드로 확인합니다.
- 대화형 응답 본문 형식은 공식 문서에서 확인되지 않아 현재는 `success`와 안내 문구를 반환합니다.
