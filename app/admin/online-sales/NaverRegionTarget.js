'use client';
import {useState} from 'react';
import {NAVER_REGIONS} from '../../../lib/naverRegions.mjs';
import styles from './sales.module.css';

export default function NaverRegionTarget({groups,api}){
  const [groupId,setGroupId]=useState(''),[current,setCurrent]=useState(null),[codes,setCodes]=useState([]),[foreign,setForeign]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  async function load(id){
    setGroupId(id);setCurrent(null);setError('');setNotice('');
    if(!id)return;
    setBusy(true);
    try{const value=await api({action:'regionTarget',groupId:id});setCurrent(value);setCodes(value.codes);setForeign(value.foreign);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  function toggle(code){setCodes(prev=>prev.includes(code)?prev.filter(c=>c!==code):[...prev,code]);}
  async function save(){
    if(!current||!codes.length)return;
    const names=NAVER_REGIONS.filter(([code])=>codes.includes(code)).map(([,name])=>name).join(', ');
    if(!window.confirm(`${current.groupName} 광고그룹의 노출 지역을 ${names}${foreign?' + 해외':''}로 변경할까요? 선택하지 않은 지역에서는 광고가 노출되지 않습니다.`))return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await api({action:'updateRegionTarget',groupId,codes,foreign,expectedCodes:current.codes,expectedForeign:current.foreign});
      setCurrent({...current,codes:result.codes,foreign:result.foreign,allRegions:result.allRegions});
      setNotice(`지역 설정을 저장하고 네이버 재조회로 확인했습니다.${result.auditSaved?'':' 변경 이력 저장은 실패했습니다.'}`);
    }catch(e){setError(e.message);setCurrent(null);}
    finally{setBusy(false);}
  }
  const changed=current&&(JSON.stringify([...codes].sort())!==JSON.stringify([...current.codes].sort())||foreign!==current.foreign);
  return <section className={styles.card}><h2>지역 타겟 설정</h2>
    <p className={styles.hint}>광고그룹별로 광고가 노출될 시·도를 선택합니다. 인천·경기·서울처럼 출장 가능한 지역만 남기면 불필요한 지역 클릭을 줄일 수 있습니다.</p>
    <div className={styles.filters}><label>광고그룹<select disabled={busy} value={groupId} onChange={e=>load(e.target.value)}><option value=''>광고그룹 선택</option>{groups.filter(g=>!g.userLock&&g.status!=='DELETED').map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label></div>
    {busy&&<p role='status'>처리 중…</p>}
    {error&&<p role='alert' className={styles.error}>{error}</p>}
    {notice&&<p role='status' className={styles.notice}>{notice}</p>}
    {current&&<div>
      <p>현재 설정: {current.allRegions?'모든 지역':NAVER_REGIONS.filter(([code])=>current.codes.includes(code)).map(([,name])=>name).join(', ')}{current.foreign?' + 해외':''}</p>
      <div className={styles.filters}>{NAVER_REGIONS.map(([code,name])=><label key={code}><input type='checkbox' disabled={busy} checked={codes.includes(code)} onChange={()=>toggle(code)}/> {name}</label>)}
      <label><input type='checkbox' disabled={busy} checked={foreign} onChange={e=>setForeign(e.target.checked)}/> 해외</label></div>
      <div className={styles.actions}>
        <button type='button' className={styles.secondary} disabled={busy} onClick={()=>setCodes(['11','02','09'])}>인천·경기·서울만</button>
        <button type='button' className={styles.secondary} disabled={busy} onClick={()=>{setCodes(NAVER_REGIONS.map(([code])=>code));setForeign(true);}}>모든 지역</button>
        <button type='button' disabled={busy||!changed||!codes.length} onClick={save}>지역 설정 저장</button>
      </div>
      {!codes.length&&<p className={styles.error}>노출 지역을 1개 이상 선택해주세요.</p>}
    </div>}
  </section>;
}
