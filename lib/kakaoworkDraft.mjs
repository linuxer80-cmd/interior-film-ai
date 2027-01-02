import { createHash } from 'node:crypto';

// Template-based blog/Instagram drafts from a KakaoWork field note.
// No unverified price, duration, or A/S claims, and no apartment-complex
// names tied to defects. The admin edits before copying anywhere.

export function extractAttachments(payload) {
  const list = Array.isArray(payload?.attachments) ? payload.attachments : [];
  return list
    .filter((a) => a && typeof a.download_url === 'string' && a.download_url.startsWith('https://'))
    .slice(0, 10)
    .map((a) => ({
      fileName: typeof a.file_name === 'string' ? a.file_name.slice(0, 200) : 'photo.jpg',
      fileSize: Number(a.file_size) || null,
      downloadUrl: a.download_url,
      attachmentId: a.attachment_id != null ? String(a.attachment_id) : null,
    }));
}

export function safePhotoName(name, index) {
  const ext = (String(name || '').match(/\.(jpe?g|png|webp|heic)$/i)?.[1] || 'jpg').toLowerCase();
  return `photo-${index + 1}.${ext === 'jpeg' ? 'jpg' : ext}`;
}

// Stable key for one photo bundle: KakaoWork may redeliver the same
// callback, so identical attachment sets must map to one draft.
export function dedupeKeyFor(attachments) {
  const ids = (attachments || [])
    .map((a) => a.attachmentId || `${a.fileName}:${a.fileSize || ''}`)
    .sort();
  if (!ids.length) return null;
  return createHash('sha256').update(ids.join('|')).digest('hex');
}

export function payloadMeta(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const message = p.message && typeof p.message === 'object' ? p.message : {};
  return {
    conversationId: (p.conversation_id ?? message.conversation_id) != null ? String(p.conversation_id ?? message.conversation_id) : null,
    userId: (p.user_id ?? p.react_user_id ?? message.user_id) != null ? String(p.user_id ?? p.react_user_id ?? message.user_id) : null,
    text: typeof p.text === 'string' ? p.text.trim().slice(0, 1000) : (typeof message.text === 'string' ? message.text.trim().slice(0, 1000) : ''),
  };
}

const COMPLEX = /(?:롯데캐슬|센트레빌|센트럴|푸르지오|힐스테이트|자이|캐슬|써밋|베르디움|어울림|트리플에듀)/g;
const DEFECT = /(?:떨어지는|떨어짐|떨어져|하자|깨진|깨짐|박리|들뜬|들뜸|벗겨진|벗겨짐)/g;

// Memo text goes into public copy, so apartment-complex names and defect
// wording are stripped before a draft is generated.
export function sanitizeMemo(note) {
  return String(note || '')
    .replace(COMPLEX, ' ')
    .replace(/아파트/g, ' ')
    .replace(DEFECT, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1000);
}

const PARTS = ['싱크대 상부장', '싱크대 하부장', '싱크대', '문틀', '현관문', '붙박이장', '신발장', '샷시', '몰딩', '화장대', '아일랜드', '냉장고장', '문짝', '문'];
const REGIONS = ['인천', '청라', '송도', '검단', '루원시티', '계양', '연수', '남동', '부평', '미추홀', '서구', '부천', '일산', '김포', '시흥'];
const COLORS = ['포그그레이', '웜그레이', '라이트그레이', '화이트', '아이보리', '크림', '베이지', '우드', '오크', '월넛', '그레이', '블랙', '네이비', '그린'];
const STATES = [
  [/기성\s?시트/, '기존에 붙어 있던 기성 시트지'],
  [/갈색|브라운/, '갈색으로 어둡게 보이던 기존 색상'],
  [/체리/, '체리색으로 붉게 보이던 기존 색상'],
  [/노란|황변/, '오래되어 누렇게 변한 기존 마감'],
  [/오래된|낡은/, '오래 사용해 낡아 보이던 기존 마감'],
];

function hasBatchim(word) {
  const code = String(word || '').charCodeAt(String(word || '').length - 1);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
}

export function parseMemo(note) {
  const memo = sanitizeMemo(note);
  const region = REGIONS.find((r) => memo.includes(r)) || '';
  const parts = PARTS.filter((part) => memo.includes(part))
    .filter((part, i, all) => !all.some((other) => other !== part && other.includes(part)));
  const filmMatch = memo.match(/(영림|현대|LX|한솔|삼성|KCC)\s?([A-Z]{1,3}\s?\d{2,4}(?:-\d)?|\d{2,4})/i);
  const film = filmMatch ? `${filmMatch[1]} ${filmMatch[2].replace(/\s/g, '').toUpperCase()}` : '';
  const afterFilm = filmMatch ? memo.slice(filmMatch.index + filmMatch[0].length).trim() : '';
  const filmName = afterFilm.match(/^[가-힣]{2,8}/)?.[0] || '';
  const color = COLORS.find((c) => memo.includes(c)) || '';
  const state = STATES.find(([re]) => re.test(memo))?.[1] || '';
  return { memo, region, parts, film, filmName, color, state };
}

export function draftFromNote(note, photoCount = 0) {
  const { memo, region, parts, film, filmName, color, state } = parseMemo(note);
  if (!memo) return { blogTitle: '', blogBody: '', instagramCaption: '', needsNote: true };
  const partText = parts.length ? parts.join('·') : '가구';
  const filmText = [film, filmName].filter(Boolean).join(' ');
  const place = region ? `${region} ` : '';
  const subject = `${place}${partText} 인테리어필름 시공`;
  const blogTitle = filmText
    ? `${subject}, ${filmText}${color ? ` ${color}` : ''}${hasBatchim(filmName || filmText) ? '으로' : '로'} 교체 없이 바꾸기`
    : `${subject}, 교체 없이 분위기 바꾸기`;
  const worry = state
    ? `${state} 때문에 집이 어둡고 답답해 보여서, 교체까지 해야 하나 고민하시는 분들이 많습니다.`
    : `오래 사용한 ${partText}는 색이 바래고 분위기가 칙칙해 보여서, 교체까지 해야 하나 고민하시는 분들이 많습니다.`;
  const blogBody = [
    `안녕하세요, 기분좋은공간입니다.`,
    ``,
    `오늘은 ${subject} 현장을 소개합니다.`,
    ``,
    `■ 시공 전 고민`,
    worry,
    `하지만 기존 가구의 구조가 멀쩡하다면, 철거와 교체 없이 인테리어필름만으로 표면을 새롭게 마감할 수 있습니다.`,
    ``,
    `■ 작업 과정`,
    `먼저 기존 표면의 먼지와 기름기를 정리하고, 필름이 잘 붙도록 면을 고르게 다듬었습니다.`,
    filmText
      ? `사용한 필름은 ${filmText}${color ? ` (${color} 계열)` : ''}입니다. 주변 마감과 색이 자연스럽게 이어지는지 확인하면서 붙였습니다.`
      : `주변 마감과 색이 자연스럽게 이어지는지 확인하면서 필름을 붙였습니다.`,
    `모서리와 필름이 겹쳐지는 부분은 들뜨지 않도록 꼼꼼히 눌러 마감했고, 손이 자주 닿는 부분까지 확인하며 마무리했습니다.`,
    ``,
    `■ 완성 후 변화`,
    color
      ? `${color} 톤으로 마감되면서 공간이 한결 밝고 정돈되어 보입니다.`
      : `새 필름으로 마감되면서 공간이 한결 밝고 정돈되어 보입니다.`,
    photoCount > 1
      ? `사진 ${photoCount}장으로 시공 전후 모습을 비교해보세요. 같은 가구인데 분위기가 어떻게 달라지는지 확인하실 수 있습니다.`
      : `사진으로 마감 상태를 확인해보세요.`,
    ``,
    `■ 사진 견적 안내`,
    `우리 집 ${partText}도 이렇게 바뀔 수 있을지 궁금하시면, 전체 모습이 보이는 사진과 가까이 찍은 사진을 보내주세요. 시공 가능 여부와 대략 비용부터 안내드립니다.`,
    `카카오톡 intefilm`,
    region && region !== '인천' ? `${region}${hasBatchim(region) ? '을' : '를'} 비롯해 인천 전 지역, 부천·일산 상담 가능합니다.` : `인천 전 지역, 부천·일산 상담 가능합니다.`,
  ].join('\n');
  const tags = ['#인테리어필름', `#${parts[0] || '가구'}필름시공`, '#싱크대리폼', '#가구리폼',
    region ? `#${region}인테리어필름` : '#인천인테리어필름', '#인천인테리어필름',
    film ? `#${film.replace(/\s/g, '')}` : '', '#기분좋은공간'].filter(Boolean);
  const instagramCaption = [
    `${subject} 완료했습니다.`,
    state ? `${state}, 교체 없이 필름으로 새롭게 마감했어요.` : `교체 없이 필름으로 분위기를 바꿨어요.`,
    filmText ? `사용 필름: ${filmText}${color ? ` · ${color}` : ''}` : '',
    `모서리와 필름이 겹쳐지는 부분까지 꼼꼼히 마감했습니다.`,
    ``,
    `우리 집 ${partText}도 이렇게 바뀔까요? 궁금하시면 사진 보내주세요.`,
    `카카오톡 intefilm`,
    ``,
    [...new Set(tags)].join(' '),
  ].filter((line) => line !== '').join('\n');
  return { blogTitle, blogBody, instagramCaption };
}

// Cover photo: the user's/AI's pick when valid, otherwise the last photo
// (usually the finished shot). Null when there are no photos.
export function coverIndexFor(photoCount, preferred) {
  const count = Number(photoCount) || 0;
  if (count <= 0) return null;
  const pick = preferred === null || preferred === undefined || preferred === '' ? NaN : Number(preferred);
  if (Number.isInteger(pick) && pick >= 0 && pick < count) return pick;
  return count - 1;
}

// Photo indexes with the cover first (blog temp-save puts it first,
// which becomes the post's representative image), rest in original order.
export function orderedPhotoIndexes(photoCount, preferred) {
  const cover = coverIndexFor(photoCount, preferred);
  if (cover === null) return [];
  return [cover, ...Array.from({ length: photoCount }, (_, i) => i).filter((i) => i !== cover)];
}
