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

  async function act(body) {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api(body);
      setState(result); setAppKey(''); setSettings(false);
      setNotice(body.action === 'disconnect'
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
    </main>
  );
}
