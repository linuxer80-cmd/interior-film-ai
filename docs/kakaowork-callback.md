# 카카오워크 봇 콜백

필름장이 콘텐츠봇(bot_id 9205)의 콜백 수신 엔드포인트입니다.

- 콜백 URL: `https://interior-film-ai.vercel.app/api/kakaowork/callback`
- 구현: `app/api/kakaowork/callback/route.js`, `lib/kakaoworkCallback.mjs`
- 저장: `kakaowork_callback_events` 테이블(마이그레이션 `20270102123000_kakaowork_callback_events.sql`). 페이로드는 토큰·연락처 필드를 가린 뒤 저장합니다.

## 동작

- 카카오워크가 JSON을 POST하면 이벤트 종류와 라우팅 필드를 뽑아 저장하고 HTTP 200으로 응답합니다.
- `Authorization: Bearer {JWT}`가 있으면 RS256 서명을 검증합니다. 공개키는 `GET https://api.kakaowork.com/v1/auth.jwks`로 조회하며 이 호출에는 봇 App Key가 필요합니다.
- 서버 환경변수 `KAKAOWORK_APP_KEY`가 없으면 서명을 검증하지 않고 `auth_status=unverified_no_app_key`로 기록만 합니다. 키를 넣으면 잘못된 서명은 401로 거절합니다.
- 테이블이 아직 없으면(마이그레이션 미적용) 저장만 건너뛰고 200으로 응답해 카카오워크 검증이 막히지 않게 합니다.

## 머지·배포 후 등록 순서

1. Supabase에 마이그레이션을 적용합니다.
2. Vercel 환경변수에 `KAKAOWORK_APP_KEY`(봇 App Key)를 추가하고 재배포합니다.
3. 카카오워크 관리자(admin.kakaowork.com) → 봇(Bot) 관리 → 봇(Bot) 개발 → 필름장이 콘텐츠봇 → 봇(Bot) 권한 및 연동에서 Callback URL에 위 주소를 입력합니다.
4. Callback 인증서를 발급하고 검증하기를 눌러 통과하는지 확인합니다.
5. 봇(Bot) 사용성 설정에서 대화 기능 사용을 켭니다.
6. 채팅방에서 봇을 호출해 테스트 메시지와 사진을 보내고, `kakaowork_callback_events`에 사진 첨부 정보가 들어오는지 확인합니다.

## 미검증

- 대화형 봇 호출 시 사진 첨부가 콜백 페이로드에 포함되는지는 아직 확인되지 않았습니다. 첫 테스트 콜백의 저장 페이로드로 확인합니다.
- 대화형 응답 본문 형식은 공식 문서에서 확인되지 않아 현재는 `success`와 안내 문구를 반환합니다.
