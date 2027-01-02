'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import styles from '../online-sales/sales.module.css';

const date = (value) =>
  value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '아직 없음';

export default function KakaoworkPage() {
  const [state, setState] = useState(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [appKey, setAppKey] = useState('');
  const [settings, setSettings] = useState(false);
  const [edits, setEdits] = useState({});
  const [uploadNote, setUploadNote] = useState('');
  const [uploadFiles, setUploadFiles] = useState([]);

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
    const result = await response.json();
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

  async function uploadDraft(e) {
    e.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const { data } = await supabase.auth.getSession();
      if (!data?.session?.access_token) throw Error('업체 관리자 계정으로 로그인해주세요.');
      const form = new FormData();
      form.append('note', uploadNote);
      uploadFiles.slice(0, 10).forEach((file) => form.append('photos', file));
      const response = await fetch('/api/admin/kakaowork/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || '업로드하지 못했습니다.');
      setState(result); setUploadNote(''); setUploadFiles([]);
      setNotice('사진과 메모로 블로그·인스타그램 글 초안을 만들었습니다.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function act(body) {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api(body);
      setState(result); setAppKey(''); setSettings(false);
      setNotice(body.action === 'update-draft' ? '초안을 저장했습니다.'
        : body.action === 'disconnect'
        ? '앱의 카카오워크 연결을 해제했습니다. 봇 자체는 카카오워크에서 별도로 관리해주세요.'
        : '봇 정보를 확인하고 App Key를 암호화해 저장했습니다. 아래 콜백 주소를 카카오워크 봇 설정에 등록해주세요.');
    } catch (e) {
      setAppKey(''); setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <a href='/admin' data-ui-link='action'>← 관리자 홈</a>
      <header className={styles.header}>
        <p>업체별 연동</p>
        <h1>카카오워크 봇 연결</h1>
        <p>우리 업체 카카오워크 봇을 등록하면 현장 사진과 정보를 받아 콘텐츠 준비에 쓸 수 있습니다.</p>
      </header>
      {!ready ? <p role='status'>연결 상태를 확인하고 있어요…</p> : !state ? (
        <section className={styles.card}><h2>연결 상태를 확인하지 못했습니다</h2><p role='alert'>{error}</p></section>
      ) : (
        <section className={styles.card}>
          <div className={styles.row}>
            <div><span className={styles.badge}>카카오워크</span><h2>{state.connected ? `${state.botName || '봇'} 연결됨` : '카카오워크 봇을 연결해보세요'}</h2></div>
            <span>{state.connected ? 'API 연결됨' : '연결 전'}</span>
          </div>
          {state.connected && (
            <>
              <p>봇 ID {state.botId} · App Key {state.appKeyMasked} (암호화 저장, 다시 표시하지 않음)</p>
              <p>마지막 콜백 수신: {date(state.lastEventAt)}</p>
              <label>업체 콜백 주소
                <input readOnly value={state.callbackUrl} onFocus={(e) => e.target.select()} />
              </label>
              <p className={styles.hint}>카카오워크 관리자 → 봇(Bot) 관리 → 봇(Bot) 개발 → 우리 봇 → 봇(Bot) 권한 및 연동에서 Callback URL에 이 주소를 입력하고, 인증서 발급·검증 후 봇(Bot) 사용성 설정에서 대화 기능을 켜주세요.</p>
              <div className={styles.actions}>
                <button className={styles.secondary} disabled={busy} onClick={() => setSettings((v) => !v)}>{settings ? '설정 닫기' : '연결 설정'}</button>
              </div>
            </>
          )}
          {(!state.connected || settings) && (
            <form onSubmit={(e) => { e.preventDefault(); act({ action: 'connect', appKey }); }} className={styles.form}>
              <label>봇 App Key
                <input type='password' autoComplete='off' required minLength={8} maxLength={4096}
                  value={appKey} onChange={(e) => setAppKey(e.target.value)}
                  placeholder='카카오워크 관리자에서 확인한 App Key를 입력하세요' />
              </label>
              <p className={styles.hint}>키는 업체별로 암호화해 보관하며 화면에 다시 표시하지 않습니다. 저장 전에 봇 정보를 조회해 키가 맞는지 확인합니다.</p>
              <button disabled={busy}>{busy ? '연결 확인 중…' : state.connected ? '새 키로 연결 확인 및 저장' : '연결 확인 및 저장'}</button>
              <details>
                <summary>봇 만들고 App Key 확인하는 방법</summary>
                <ol>
                  <li>카카오워크 관리자(admin.kakaowork.com)에 관리자 계정으로 로그인합니다.</li>
                  <li>봇(Bot) 관리 → 봇(Bot) 개발자 관리에서 본인을 개발자로 추가합니다.</li>
                  <li>봇(Bot) 개발에서 새 봇을 만듭니다.</li>
                  <li>봇 상세 → 봇(Bot) 기본 정보 → App Key &lsquo;보기&rsquo;로 값을 확인해 위 입력란에 넣습니다.</li>
                </ol>
              </details>
              {state.connected && (
                <button type='button' className={styles.secondary} disabled={busy}
                  onClick={() => { if (window.confirm('앱에 저장된 카카오워크 App Key를 삭제하고 연결을 해제할까요?')) act({ action: 'disconnect' }); }}>
                  앱 연결 해제
                </button>
              )}
            </form>
          )}
          {error && <p className={styles.error} role='alert'>{error}</p>}
          {notice && <p role='status' className={styles.notice}>{notice}</p>}
        </section>
      )}

      {state && (
        <section className={styles.card}>
          <h2>사진·메모로 글 초안 만들기</h2>
          <p className={styles.hint}>현장 사진과 메모(지역, 작업 부위, 필름명)를 넣으면 블로그 제목·본문과 인스타그램 캡션 초안이 만들어집니다. 카카오워크 봇으로 보낸 사진도 아래에 함께 모입니다.</p>
          <form onSubmit={uploadDraft} className={styles.form}>
            <label>현장 사진 (최대 10장)
              <input type='file' accept='image/*' multiple
                onChange={(e) => setUploadFiles([...e.target.files])} />
            </label>
            {uploadFiles.length > 0 && <p className={styles.hint}>{uploadFiles.length}장 선택됨</p>}
            <label>메모
              <textarea rows={3} value={uploadNote} onChange={(e) => setUploadNote(e.target.value)}
                placeholder='예: 청라 싱크대 상하부장 갈색에서 영림 PS035 포그그레이' />
            </label>
            <button disabled={busy || (!uploadFiles.length && !uploadNote.trim())}>
              {busy ? '초안 만드는 중…' : '글 초안 만들기'}
            </button>
          </form>
        </section>
      )}

      {state?.drafts?.length > 0 && (
        <section className={styles.card}>
          <h2>글 초안 목록</h2>
          <p className={styles.hint}>앱에서 올리거나 카카오워크로 받은 사진과 메모로 만든 초안입니다. 수정한 뒤 복사해 블로그·인스타그램에 올리세요. 자동 게시는 하지 않습니다.</p>
          {state.drafts.map((d) => {
            const edit = edits[d.id] || d;
            const set = (patch) => setEdits((prev) => ({ ...prev, [d.id]: { ...edit, ...patch } }));
            return (
              <article key={d.id} className={styles.card}>
                <p>{date(d.createdAt)} · 사진 {d.photoUrls.length}장 ({d.photoStatus}) · {d.status === 'approved' ? '승인됨' : d.status === 'needs_note' ? '메모 필요' : d.status === 'awaiting_photos' ? '사진 대기' : '초안'}</p>
                {d.note && <p>메모: {d.note}</p>}
                {d.photoError && <p className={styles.error}>사진 일부를 받지 못했습니다: {d.photoError}</p>}
                <DraftPhotos urls={d.photoUrls} />
                <label>블로그 제목
                  <input value={edit.blogTitle} onChange={(e) => set({ blogTitle: e.target.value })} />
                </label>
                <label>블로그 본문
                  <textarea rows={10} value={edit.blogBody} onChange={(e) => set({ blogBody: e.target.value })} />
                </label>
                <label>인스타그램 캡션
                  <textarea rows={7} value={edit.instagramCaption} onChange={(e) => set({ instagramCaption: e.target.value })} />
                </label>
                <div className={styles.actions}>
                  <button className={styles.secondary} disabled={busy} onClick={() => act({ action: 'update-draft', id: d.id, blogTitle: edit.blogTitle, blogBody: edit.blogBody, instagramCaption: edit.instagramCaption })}>수정 저장</button>
                  <button className={styles.secondary} onClick={() => navigator.clipboard?.writeText(`${edit.blogTitle}\n\n${edit.blogBody}`)}>블로그 글 복사</button>
                  <button className={styles.secondary} onClick={() => navigator.clipboard?.writeText(edit.instagramCaption)}>캡션 복사</button>
                  <button disabled={busy} onClick={() => act({ action: 'update-draft', id: d.id, blogTitle: edit.blogTitle, blogBody: edit.blogBody, instagramCaption: edit.instagramCaption, status: d.status === 'approved' ? 'draft' : 'approved' })}>{d.status === 'approved' ? '승인 취소' : '승인'}</button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}


// Photos come from the authenticated admin route, so they are fetched with
// the session token and shown as blob URLs (also enables download).
function DraftPhotos({ urls }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let live = true;
    const objectUrls = [];
    (async () => {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) return;
      const loaded = [];
      for (const url of urls || []) {
        try {
          const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
          if (!response.ok) continue;
          const objectUrl = URL.createObjectURL(await response.blob());
          objectUrls.push(objectUrl);
          loaded.push({ url, objectUrl });
        } catch { /* skip unreadable photo */ }
      }
      if (live) setItems(loaded);
    })();
    return () => { live = false; objectUrls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [urls]);
  if (!items.length) return null;
  return (
    <div>
      {items.map((item, i) => (
        <span key={item.url} style={{ display: 'inline-block', marginRight: 8, textAlign: 'center' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.objectUrl} alt='받은 현장 사진' style={{ maxWidth: 220, borderRadius: 8, display: 'block' }} />
          <a href={item.objectUrl} download={`kakaowork-photo-${i + 1}.jpg`}>사진 {i + 1} 다운로드</a>
        </span>
      ))}
    </div>
  );
}
