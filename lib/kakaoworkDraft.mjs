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

const COMPLEX = /\S*(?:롯데캐슬|센트레빌|푸르지오|힐스테이트|자이|캐슬|써밋|베르디움|어울림|트리플에듀)\S*/g;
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

const PARTS = ['싱크대', '문틀', '현관문', '붙박이장', '신발장', '샷시', '몰딩', '화장대', '아일랜드', '냉장고장', '문짝', '문'];

export function draftFromNote(note, photoCount = 0) {
  const memo = sanitizeMemo(note);
  if (!memo) return { blogTitle: '', blogBody: '', instagramCaption: '', needsNote: true };
  const part = PARTS.find((p) => memo.includes(p)) || '인테리어필름';
  const film = memo.match(/(영림|현대|LX|한솔|삼성|KCC)\s?[A-Z]{0,3}\d{2,4}(?:-\d)?/i)?.[0] || '';
  const subject = film ? `${part} ${film} 필름 시공` : `${part} 필름 시공`;
  const blogTitle = `${subject}, 교체 없이 분위기 바꾸기`;
  const blogBody = [
    `안녕하세요, 기분좋은공간입니다.`,
    ``,
    `오늘은 ${subject} 현장을 소개합니다.`,
    memo ? `현장 메모: ${memo}` : `사진으로 시공 전후 모습을 확인해보세요.`,
    ``,
    `기존 가구를 교체하지 않고 인테리어필름으로 마감하면 철거 없이 분위기를 바꿀 수 있습니다. 필름이 겹쳐지는 부분과 모서리 마감까지 꼼꼼히 확인하며 시공했습니다.`,
    ``,
    photoCount > 1 ? `사진 ${photoCount}장으로 전후 모습을 비교해보세요.` : `사진으로 마감 상태를 확인해보세요.`,
    ``,
    `우리 집 ${part}도 이렇게 바뀔 수 있을지 궁금하시면, 사진 보내주세요. 시공 가능 여부와 대략 비용부터 안내드립니다.`,
    `카카오톡 intefilm`,
  ].join('\n');
  const instagramCaption = [
    `${subject} 완료했습니다.`,
    memo || `교체 없이 필름으로 분위기를 바꿨어요.`,
    ``,
    `우리 집 ${part}도 이렇게 바뀔까요? 궁금하시면 사진 보내주세요.`,
    `카카오톡 intefilm`,
    ``,
    `#인테리어필름 #${part}필름 #싱크대리폼 #인천인테리어필름 #기분좋은공간`,
  ].join('\n');
  return { blogTitle, blogBody, instagramCaption };
}
