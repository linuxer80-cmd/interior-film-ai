import { draftFromNote, parseMemo, sanitizeMemo } from './kakaoworkDraft.mjs';

// AI writing for content drafts: photos (vision) + field memo in,
// blog title/body + Instagram caption out, following the structure of
// well-exposed Naver blog posts. Falls back to the template draft on
// any failure so ingestion never blocks on the model.

const DEFAULT_MODEL = 'gpt-5.6-luna'; // same model as app/api/analyze
const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function buildWritingPrompt(note, photoCount) {
  const { region, parts, film, filmName } = parseMemo(note);
  const keyword = [region, parts[0], '인테리어필름'].filter(Boolean).join(' ');
  return [
    '너는 인테리어필름 시공 업체 "기분좋은공간"의 블로그·인스타그램 글을 쓰는 마케터다.',
    '첨부된 현장 사진들을 순서대로 보고, 아래 메모와 함께 실제 시공 후기 글을 써라.',
    '',
    `[현장 메모] ${sanitizeMemo(note)}`,
    `[사진] ${photoCount}장 (업로드 순서대로 첨부됨)`,
    region ? `[지역] ${region}` : '',
    parts.length ? `[작업 부위] ${parts.join(', ')}` : '',
    film ? `[사용 필름] ${film}${filmName ? ` ${filmName}` : ''}` : '',
    keyword ? `[핵심 키워드] ${keyword}` : '',
    '',
    '## 원본성 (가장 중요)',
    '- 다른 블로그 글의 문장·표현·구성을 베끼지 마라. 노출 잘되는 글의 "방식"(고민 공감 → 전후 비교 → 과정 설명 → 견적 안내)만 참고하고, 문장은 이 현장 사진과 메모에서 새로 써라.',
    '- 사진과 메모에 있는 실제 정보만으로 써라. 보이지 않는 부위·색상·고객 반응·작업 내용을 지어내지 마라.',
    '- 업체 일반 소개 문구로 채우지 말고, 이 현장만의 구체적인 장면(색상 변화, 부위별 차이, 마감 디테일)을 중심으로 써라.',
    '',
    '## 핵심 키워드',
    `- 핵심 키워드 "${keyword || '인테리어필름'}"와 관련 검색어(필름시공, 시트지 시공, ${parts[0] || '가구'} 리폼 등)를 제목, 첫 문단, 소제목 1~2곳, 본문에 자연스럽게 분산해 넣어라.`,
    '- 같은 키워드를 한 문단에 몰아넣거나 문장마다 반복하지 마라(키워드 스터핑 금지). 핵심 키워드 전체 반복은 본문에서 4~6회 이내, 읽어서 어색하면 줄여라.',
    '- 지역명과 부위명은 실제 현장 정보와 일치할 때만 써라. 검색용으로 다른 지역명을 끼워 넣지 마라.',
    '',
    '## 블로그 제목 규칙',
    '- 지역 + 작업 부위 + 인테리어필름/필름시공 + 후기·교체 없이 같은 검색 키워드를 자연스럽게 포함',
    '- 35자 안팎, 과장·낚시 표현 금지 (최저가, 1위, 무조건, 대박 등 금지)',
    '',
    '## 블로그 본문 구조 (이 순서대로, 소제목 ■ 사용)',
    '1. 인사와 도입: 첫 문단에 핵심 키워드를 넣고, 같은 고민을 가진 고객이 공감할 상황 묘사 (어두운 색, 낡아 보임, 교체 비용 부담 등 사진·메모 근거 안에서)',
    '2. ■ 시공 범위와 사용 필름: 어디를, 어떤 필름(브랜드·코드·이름)으로 시공했는지 명시',
    '3. ■ 시공 전 상태: 사진에서 보이는 기존 색상·표면 상태·부위별 차이를 구체적으로 묘사',
    '4. ■ 작업 과정: 탈거 가능한 부위는 탈거, 면 정리·샌딩·퍼티로 평탄화, 필름 부착, 필름이 겹쳐지는 부분과 모서리 마감 순서로 구체적으로',
    '5. ■ 완성 후 변화: 사진 속 완성 색상·질감·공간이 달라 보이는 점을 전후 비교로 묘사',
    '6. ■ 교체 대신 필름 시공: 철거·교체 대비 장점 (공사 범위 축소, 기존 구조 유지 등 일반적 장점만)',
    '7. ■ 사진 견적 안내: "우리 집도 이렇게 바뀔 수 있을지 궁금하시면 전체 모습과 가까이 찍은 사진을 보내주세요"처럼 구체적으로, 카카오톡 intefilm, 인천 전 지역·부천·일산 상담 가능',
    '- 사진 순서는 시공 전 → 작업 과정 → 완성 후 흐름으로 본문에서 자연스럽게 언급하라 (예: "첫 번째 사진처럼", "완성 사진에서 보시듯")',
    '- 전체 900~1,400자, 문단은 짧게, 실제 현장 후기처럼 담백하게',
    '',
    '## 네이버 블로그 규정',
    '- 광고성 과장·허위 후기 금지: 실제 고객이 한 말처럼 꾸미지 말고, 업체가 직접 시공한 사례로 담백하게 써라.',
    '- 가격·비용 금액, 시공 기간, A/S·보증을 단정하지 마라. 비용은 "사진을 보내주시면 안내" 수준까지만.',
    '- 연락처(카카오톡 intefilm)는 마지막 사진 견적 안내에만 한 번 써라. 본문 중간에 반복하지 마라.',
    '- 해시태그는 블로그 본문에 넣지 마라. 인스타그램 캡션에만 8개 이내로 넣어라.',
    '- 같은 문장·문단을 반복해 분량을 늘리지 마라.',
    '',
    '## 인스타그램 캡션',
    '- 첫 줄은 완성 결과 한 문장, 이어서 전후 변화와 사용 필름, 사진 견적 안내 한 줄, 카카오톡 intefilm',
    '- 해시태그 8개 이내 (지역·부위·필름 코드 포함), 해시태그만 나열하지 마라',
    '',
    '## 절대 금지',
    '- 아파트 단지명 언급, 하자·결함으로 들리는 표현 (떨어짐, 박리, 들뜸, 깨짐 등)',
    '- 확인되지 않은 가격·비용 금액, 시공 기간, A/S·보증 문구',
    '- 메모와 사진에 없는 사실 지어내기, 다른 업체·다른 현장 사례인 것처럼 쓰기',
    '',
    'JSON으로만 답하라: {"blogTitle": "...", "blogBody": "...", "instagramCaption": "..."}',
  ].filter(Boolean).join('\n');
}

const FORBIDDEN = /(롯데캐슬|센트레빌|푸르지오|힐스테이트|베르디움|트리플에듀|하자|박리|들뜸|벗겨짐|\d+\s*만\s*원|\d{2,}\s*원|A\/S|에이에스|보증\s*\d|당일\s*완료|하루\s*만에|최저가|업계\s*1위|무조건|100\s*%\s*(만족|보장))/;

function countOf(text, needle) {
  return needle ? text.split(needle).length - 1 : 0;
}

export function validateAiDraft(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  const blogTitle = String(parsed.blogTitle || '').trim().slice(0, 300);
  const blogBody = String(parsed.blogBody || '').trim().slice(0, 20000);
  const instagramCaption = String(parsed.instagramCaption || '').trim().slice(0, 5000);
  if (blogTitle.length < 8 || blogBody.length < 300 || instagramCaption.length < 30) return null;
  if (FORBIDDEN.test(`${blogTitle}\n${blogBody}\n${instagramCaption}`)) return null;
  // Naver rules: no keyword stuffing, contact only in the closing guide,
  // hashtags only in the caption and capped.
  if (countOf(blogBody, '인테리어필름') > 8) return null;
  if (countOf(blogBody, 'intefilm') > 1) return null;
  if (blogBody.includes('#')) return null;
  if (countOf(instagramCaption, '#') > 10) return null;
  return { blogTitle, blogBody, instagramCaption };
}

function extractOutputText(data) {
  if (typeof data?.output_text === 'string') return data.output_text;
  for (const item of data?.output || []) {
    for (const part of item?.content || []) {
      if (typeof part?.text === 'string') return part.text;
    }
  }
  return '';
}

// images: [{ buffer, type }] in upload order. Returns AI draft or null.
export async function aiDraftFromPhotos(note, images = [], fetchImpl = fetch) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !sanitizeMemo(note)) return null;
  const usable = (images || [])
    .filter((im) => im?.buffer?.length && im.buffer.length <= MAX_IMAGE_BYTES)
    .slice(0, MAX_IMAGES);
  const content = [{ type: 'input_text', text: buildWritingPrompt(note, (images || []).length) }];
  usable.forEach((im, i) => {
    content.push({ type: 'input_text', text: `사진 ${i + 1}` });
    content.push({
      type: 'input_image',
      image_url: `data:${im.type?.startsWith('image/') ? im.type : 'image/jpeg'};base64,${Buffer.from(im.buffer).toString('base64')}`,
    });
  });
  try {
    const response = await fetchImpl('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.KAKAOWORK_AI_MODEL || DEFAULT_MODEL,
        text: { format: { type: 'json_object' } },
        input: [{ role: 'user', content }],
      }),
      signal: AbortSignal.timeout(90000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return validateAiDraft(JSON.parse(extractOutputText(data)));
  } catch {
    return null;
  }
}

// AI first, template fallback. Never throws.
export async function writeDraft(note, images = [], fetchImpl = fetch) {
  const fallback = draftFromNote(note, (images || []).length);
  if (fallback.needsNote) return fallback;
  const ai = await aiDraftFromPhotos(note, images, fetchImpl);
  return ai ? { ...ai, aiWritten: true } : fallback;
}
