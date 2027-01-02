'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import styles from './kakaowork.module.css';

const date = (value) =>
  value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '아직 없음';

const STATUS = {
  approved: ['승인됨', styles.statusApproved],
  needs_note: ['메모 필요', styles.statusWarn],
  awaiting_photos: ['사진 대기', styles.statusWarn],
  draft: ['초안', ''],
};

// Phone photos are often 3-10MB each; several of them exceed the serverless
// request-body limit and the upload failed before reaching our code, with
// the error shown far from the form. Shrink to max 1600px JPEG in-browser.
async function shrinkPhoto(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 900_000) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) return file;
    return new File([blob], (file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

async function readJson(response) {
  const text = await response.text();
  try { return JSON.parse(text); } catch { return {}; }
}

export default function KakaoworkPage() {
  const [state, setState] = useState(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');
  const [appKey, setAppKey] = useState('');
  const [settings, setSettings] = useState(false);
  const [edits, setEdits] = useState({});
  const [uploadNote, setUploadNote] = useState('');
  const [uploadFiles, setUploadFiles] = useState([]);
  const [newDraftId, setNewDraftId] = useState(null);
  const listRef = useRef(null);
  const fileRef = useRef(null);

  const api = useCallback(async (body) => {
    const { data } = await supabase.auth.getSession();
    if (!data?.session?.access_token) throw Error('업체 관리자 계정으로 로그인해주세요.');
    const response = await fetch('/api/admin/kakaowork', {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const result = await readJson(response);
    if (!response.ok) throw Error(result.error || '조회하지 못했습니다.');
    return result;
  }, []);

  useEffect(() => {
    let live = true;
    api()
      .then((result) => { if (live) setState(result); })
      .catch((e) => { if (live) setError(e.message); })
      .finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [api]);

  useEffect(() => {
    if (newDraftId && listRef.current) {
      listRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [newDraftId, state?.drafts?.length]);

  async function uploadDraft(e) {
    e.preventDefault();
    if (uploading) return;
    setUploading(true); setUploadError(''); setNotice(''); setNewDraftId(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data?.session?.access_token) throw Error('업체 관리자 계정으로 로그인해주세요.');
      const form = new FormData();
      form.append('note', uploadNote);
      for (const file of uploadFiles.slice(0, 10)) {
        form.append('photos', await shrinkPhoto(file));
      }
      const response = await fetch('/api/admin/kakaowork/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        body: form,
      });
      const result = await readJson(response);
      if (!response.ok) {
        throw Error(result.error || (response.status === 413
          ? '사진 용량이 너무 커서 올리지 못했습니다. 사진 수를 줄여 다시 시도해주세요.'
          : '초안을 만들지 못했습니다. 잠시 후 다시 시도해주세요.'));
      }
      setState(result);
      setNewDraftId(result.createdDraftId || result.drafts?.[0]?.id || null);
      setUploadNote(''); setUploadFiles([]);
      if (fileRef.current) fileRef.current.value = '';
      setNotice('글 초안을 만들었습니다. 아래 목록 맨 위에서 확인하세요.');
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function act(body) {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api(body);
      setState((prev) => ({ ...prev, ...result, drafts: result.drafts ?? prev?.drafts }));
      setAppKey(''); setSettings(false);
      setNotice(body.action === 'update-draft' && body.coverPhotoIndex !== undefined ? '대표사진을 바꿨습니다. 블로그에 올릴 때 첫 사진으로 들어갑니다.'
        : body.action === 'update-draft' ? '초안을 저장했습니다.'
        : body.action === 'disconnect'
        ? '앱의 카카오워크 연결을 해제했습니다. 봇 자체는 카카오워크에서 별도로 관리해주세요.'
        : '봇 정보를 확인하고 App Key를 암호화해 저장했습니다. 아래 콜백 주소를 카카오워크 봇 설정에 등록해주세요.');
    } catch (e) {
      setAppKey(''); setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const previews = useMemo(() => uploadFiles.map((file) => ({ file, url: URL.createObjectURL(file) })), [uploadFiles]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  return (
    <main className={styles.page}>
      <a href='/admin' data-ui-link='action'>← 관리자 홈</a>
      <header className={styles.header}>
        <p>콘텐츠 준비</p>
        <h1>사진으로 글 초안 만들기</h1>
        <p>현장 사진과 메모를 넣으면 블로그 글과 인스타그램 캡션 초안이 만들어집니다.</p>
      </header>
      {!ready ? <p role='status'>불러오는 중이에요…</p> : !state ? (
        <section className={styles.card}><h2>불러오지 못했습니다</h2><p role='alert'>{error}</p></section>
      ) : (
        <>
          <section className={styles.card}>
            <h2>사진·메모로 글 초안 만들기</h2>
            <p className={styles.hint}>메모에는 지역, 작업 부위, 필름명을 적어주세요. 예: 청라 싱크대 상하부장 갈색에서 영림 PS035 포그그레이</p>
            <form onSubmit={uploadDraft} className={styles.form}>
              <label>현장 사진 (최대 10장)
                <input ref={fileRef} type='file' accept='image/*' multiple
                  onChange={(e) => setUploadFiles([...e.target.files].slice(0, 10))} />
              </label>
              {previews.length > 0 && (
                <div className={styles.previews}>
                  {previews.map(({ file, url }, i) => (
                    <figure key={`${file.name}-${i}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={`선택한 사진 ${i + 1}`} />
                      <button type='button' aria-label={`사진 ${i + 1} 빼기`}
                        onClick={() => setUploadFiles(uploadFiles.filter((_, j) => j !== i))}>✕</button>
                    </figure>
                  ))}
                </div>
              )}
              <label>메모
                <textarea rows={3} value={uploadNote} onChange={(e) => setUploadNote(e.target.value)}
                  placeholder='예: 청라 싱크대 상하부장 갈색에서 영림 PS035 포그그레이' />
              </label>
              <button disabled={uploading || (!uploadFiles.length && !uploadNote.trim())}>
                {uploading ? '사진 올리고 글 쓰는 중…' : '글 초안 만들기'}
              </button>
              {uploadError && <p className={styles.error} role='alert'>{uploadError}</p>}
              {notice && <p role='status' className={styles.notice}>{notice}</p>}
            </form>
          </section>

          {uploading && (
            <div className={styles.pending} role='status'>
              <div className={styles.spinner} />
              사진 {uploadFiles.length}장과 메모를 보고 글을 쓰고 있어요.<br />보통 10~30초 걸립니다.
            </div>
          )}

          <section ref={listRef}>
            <h2 style={{ fontSize: 20, margin: '22px 0 4px' }}>글 초안 목록</h2>
            <p className={styles.hint}>수정·복사해 블로그와 인스타그램에 올리세요. 자동 게시는 하지 않습니다.</p>
            {!state.drafts?.length && <p className={styles.hint}>아직 초안이 없습니다. 위에서 사진과 메모를 넣어 만들어보세요.</p>}
            {(state.drafts || []).map((d) => {
              const edit = edits[d.id] || d;
              const set = (patch) => setEdits((prev) => ({ ...prev, [d.id]: { ...edit, ...patch } }));
              const [statusLabel, statusClass] = STATUS[d.status] || STATUS.draft;
              return (
                <article key={d.id} className={`${styles.draft} ${d.id === newDraftId ? styles.draftNew : ''}`}>
                  <DraftPhotos urls={d.photoUrls} coverIndex={d.coverIndex} busy={busy}
                    onPick={(i) => act({ action: 'update-draft', id: d.id, coverPhotoIndex: i })} />
                  <div className={styles.draftBody}>
                    <div className={styles.meta}>
                      <span className={`${styles.status} ${statusClass}`}>{statusLabel}</span>
                      <span>{date(d.createdAt)}</span>
                      <span>사진 {d.photoUrls.length}장</span>
                      {d.coverIndex != null && <span>대표사진 {d.coverIndex + 1}번</span>}
                      {d.id === newDraftId && <span className={`${styles.status} ${styles.statusWarn}`}>방금 만든 초안</span>}
                    </div>
                    <h3 className={styles.title}>{edit.blogTitle || '제목 없음 (메모를 넣어주세요)'}</h3>
                    {d.note && <p className={styles.note}>메모: {d.note}</p>}
                    {d.photoError && <p className={styles.error}>사진 일부를 받지 못했습니다: {d.photoError}</p>}
                    <div className={styles.preview}>{edit.blogBody}</div>
                    <details className={styles.fold}>
                      <summary>블로그 글 수정</summary>
                      <label>제목
                        <input value={edit.blogTitle || ''} onChange={(e) => set({ blogTitle: e.target.value })} />
                      </label>
                      <label>본문
                        <textarea rows={12} value={edit.blogBody || ''} onChange={(e) => set({ blogBody: e.target.value })} />
                      </label>
                    </details>
                    <details className={styles.fold}>
                      <summary>인스타그램 캡션</summary>
                      <label>캡션
                        <textarea rows={8} value={edit.instagramCaption || ''} onChange={(e) => set({ instagramCaption: e.target.value })} />
                      </label>
                    </details>
                    <div className={styles.actions} style={{ marginTop: 14 }}>
                      <button className={styles.secondary} onClick={() => navigator.clipboard?.writeText(`${edit.blogTitle}\n\n${edit.blogBody}`)}>블로그 글 복사</button>
                      <button className={styles.secondary} onClick={() => navigator.clipboard?.writeText(edit.instagramCaption || '')}>캡션 복사</button>
                      <button className={styles.secondary} disabled={busy} onClick={() => act({ action: 'update-draft', id: d.id, blogTitle: edit.blogTitle, blogBody: edit.blogBody, instagramCaption: edit.instagramCaption })}>수정 저장</button>
                      <button disabled={busy} onClick={() => act({ action: 'update-draft', id: d.id, blogTitle: edit.blogTitle, blogBody: edit.blogBody, instagramCaption: edit.instagramCaption, status: d.status === 'approved' ? 'draft' : 'approved' })}>{d.status === 'approved' ? '승인 취소' : '승인'}</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          <section className={styles.card}>
            <div className={styles.row}>
              <div><span className={styles.badge}>카카오워크</span><h2>{state.connected ? `${state.botName || '봇'} 연결됨` : '카카오워크 봇 연결'}</h2></div>
              <span>{state.connected ? 'API 연결됨' : '연결 전'}</span>
            </div>
            {state.connected && (
              <>
                <p className={styles.hint}>봇 ID {state.botId} · 마지막 콜백 수신 {date(state.lastEventAt)}</p>
                <div className={styles.actions}>
                  <button className={styles.secondary} disabled={busy} onClick={() => setSettings((v) => !v)}>{settings ? '설정 닫기' : '연결 설정'}</button>
                </div>
              </>
            )}
            {(!state.connected || settings) && (
              <form onSubmit={(e) => { e.preventDefault(); act({ action: 'connect', appKey }); }} className={styles.form}>
                {state.connected && (
                  <label>업체 콜백 주소
                    <input readOnly value={state.callbackUrl} onFocus={(e) => e.target.select()} />
                  </label>
                )}
                <label>봇 App Key
                  <input type='password' autoComplete='off' required minLength={8} maxLength={4096}
                    value={appKey} onChange={(e) => setAppKey(e.target.value)}
                    placeholder='카카오워크 관리자에서 확인한 App Key를 입력하세요' />
                </label>
                <p className={styles.hint}>키는 업체별로 암호화해 보관하며 화면에 다시 표시하지 않습니다.</p>
                <button disabled={busy}>{busy ? '연결 확인 중…' : state.connected ? '새 키로 연결 확인 및 저장' : '연결 확인 및 저장'}</button>
                {state.connected && (
                  <button type='button' className={styles.secondary} disabled={busy}
                    onClick={() => { if (window.confirm('앱에 저장된 카카오워크 App Key를 삭제하고 연결을 해제할까요?')) act({ action: 'disconnect' }); }}>
                    앱 연결 해제
                  </button>
                )}
              </form>
            )}
            {error && <p className={styles.error} role='alert'>{error}</p>}
          </section>
        </>
      )}
    </main>
  );
}

// Photos come from the authenticated admin route, fetched with the session
// token and shown as blob URLs (also enables download).
function DraftPhotos({ urls, coverIndex, onPick, busy }) {
  const [items, setItems] = useState([]);
  const key = (urls || []).join('|');
  useEffect(() => {
    let live = true;
    const objectUrls = [];
    (async () => {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token || !key) return;
      const loaded = await Promise.all(key.split('|').map(async (url, index) => {
        try {
          const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
          if (!response.ok) return null;
          const objectUrl = URL.createObjectURL(await response.blob());
          objectUrls.push(objectUrl);
          return { url, objectUrl, index };
        } catch { return null; }
      }));
      if (live) setItems(loaded.filter(Boolean));
    })();
    return () => { live = false; objectUrls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [key]);
  if (!urls?.length) return <div className={styles.heroEmpty}>사진 없음</div>;
  if (!items.length) return <div className={styles.heroEmpty}>사진 불러오는 중…</div>;
  const cover = items.find((item) => item.index === coverIndex) || items[items.length - 1];
  return (
    <>
      <div className={styles.heroWrap}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.hero} src={cover.objectUrl} alt='대표 현장 사진' />
        <span className={styles.coverBadge}>대표사진</span>
      </div>
      {items.length > 1 && (
        <>
          <p className={styles.galleryHint}>사진을 눌러 대표사진으로 지정하세요. 블로그 제목 사진으로 쓰입니다.</p>
          <div className={styles.gallery}>
            {items.map((item) => {
              const isCover = item.index === cover.index;
              return (
                <figure key={item.url} className={isCover ? styles.coverSelected : ''}>
                  <button type='button' className={styles.thumb} disabled={busy || isCover}
                    aria-label={isCover ? `사진 ${item.index + 1} (대표사진)` : `사진 ${item.index + 1} 대표사진으로 지정`}
                    onClick={() => onPick(item.index)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.objectUrl} alt={`현장 사진 ${item.index + 1}`} />
                    {isCover && <span className={styles.coverBadge}>대표</span>}
                  </button>
                  <a href={item.objectUrl} download={`photo-${item.index + 1}.jpg`}>다운로드</a>
                </figure>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
