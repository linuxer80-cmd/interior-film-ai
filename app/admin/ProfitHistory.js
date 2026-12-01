"use client";

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { annualProfit, changeRate, monthRange } from '../../lib/profitPeriods.mjs';
import styles from './ProfitHistory.module.css';

const won = n => `${Number(n).toLocaleString('ko-KR')}원`;
const percent = (profit, revenue) => revenue > 0 ? `${(profit / revenue * 100).toFixed(1)}%` : '—';
const currentYear = () => Number(new Intl.DateTimeFormat('en', { timeZone:'Asia/Seoul', year:'numeric' }).format(new Date()));
async function getYear(year, signal) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('관리자로 다시 로그인해주세요.');
  const response = await fetch(`/api/admin/profit?from=${year}-01-01&to=${year}-12-31`, { headers:{ Authorization:`Bearer ${session.access_token}` }, cache:'no-store', signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '매출 정보를 불러오지 못했습니다.');
  if (!Array.isArray(result.sites)) throw new Error('매출 응답을 확인할 수 없습니다. 다시 조회해주세요.');
  return result;
}

export default function ProfitHistory({ excludedWorkerIds, onSelectRange, revision = 0 }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(currentYear);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true); setError(''); setResult(null);
    Promise.allSettled([getYear(year, controller.signal), getYear(year - 1, controller.signal)]).then(([now, before]) => {
      if (controller.signal.aborted) return;
      if (now.status === 'rejected') setError(now.reason?.message || '다시 조회해주세요.');
      else setResult({ year, now:now.value, before:before.status === 'fulfilled' ? before.value : null });
      setLoading(false);
    });
    return () => controller.abort();
  }, [open, year, retry, revision]);

  const report = result?.year === year ? annualProfit(result.now, year, excludedWorkerIds) : null;
  const previous = result?.year === year && result.before ? annualProfit(result.before, year - 1, excludedWorkerIds) : null;
  const change = report && previous ? changeRate(report.total.revenue, previous.total.revenue) : null;
  const maximum = Math.max(1, ...(report?.months || []).map(m => m.revenue));
  return <section className={styles.panel} aria-label="월별·연간 매출 분석">
    <div className={styles.heading}>
      <div><h3>월별·연간 매출</h3><div className={styles.muted}>한 해의 흐름과 월별 수익을 확인하세요.</div></div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '접기' : '상세 분석 보기'}</button>
    </div>
    {open && <>
      <div className={styles.controls} style={{marginTop:14}}>
        <button type="button" aria-label="이전 연도" disabled={year <= 2001} onClick={() => setYear(year - 1)}>‹</button>
        <label>조회 연도 <select value={year} onChange={e => setYear(Number(e.target.value))}>{Array.from({length:Math.max(currentYear() + 1, year) - 2000}, (_, i) => Math.max(currentYear() + 1, year) - i).map(y => <option key={y} value={y}>{y}년</option>)}</select></label>
        <button type="button" aria-label="다음 연도" disabled={year >= 2099} onClick={() => setYear(year + 1)}>›</button>
        <button type="button" disabled={loading} onClick={() => setRetry(retry + 1)}>새로고침</button>
      </div>
      <p className={styles.muted}>1월~12월 전체 비교 · 시공 시작일 기준이며 예정 현장도 포함합니다. 실제 입금액과는 다릅니다. 자재비에는 예상 부가세 10%를 반영합니다.</p>
      {loading && <p role="status">{year}년 매출을 조회하고 있습니다…</p>}
      {error && <p role="alert">{error} <button type="button" onClick={() => setRetry(retry + 1)}>다시 시도</button></p>}
      {report && <>
        <div className={styles.cards}>
          <div className={styles.card}><span>연간 등록 매출</span><strong>{won(report.total.revenue)}</strong><small>{previous ? `전년 ${won(previous.total.revenue)} · ${change == null ? '증감률 산정 불가' : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`}` : '전년 자료 조회 실패 · 비교 제외'}</small></div>
          <div className={styles.card}><span>전체 비용 · 자재 부가세 포함 예상</span><strong>{won(report.total.cost)}</strong></div>
          <div className={styles.card}><span>연간 예상 수익</span><strong className={report.total.profit < 0 ? styles.negative : ''}>{won(report.total.profit)}</strong><small>수익률 {percent(report.total.profit, report.total.revenue)}</small></div>
          <div className={styles.card}><span>합산 현장</span><strong>{report.total.count}건</strong><small>미확정 {report.total.pending}건 제외{excludedWorkerIds.length > 0 ? ' · 선택한 시공자 인건비 제외 적용' : ''}</small></div>
        </div>
        {!report.total.count && <p>합산 가능한 현장이 없습니다.{report.total.pending > 0 ? ' 미확정 금액을 확인해주세요.' : ''}</p>}
        <div className={styles.muted}>월별 매출 · 막대나 월을 누르면 해당 월 현장 내역으로 이동합니다.</div>
        <details className={styles.chartDetails}><summary>월별 매출 그래프 보기</summary><div className={styles.chartScroll}><div className={styles.chart}>
          {report.months.map(m => <button type="button" className={styles.bar} key={m.month} aria-label={`${m.month}월 매출 ${won(m.revenue)}, 현장 내역 보기`} onClick={() => onSelectRange(monthRange(year, m.month))}>
            <span>{Math.round(m.revenue / 10000).toLocaleString('ko-KR')}만</span><i style={{height:`${Math.max(0, m.revenue) / maximum * 120}px`}}/><span>{m.month}월</span>
          </button>)}
        </div></div></details>
        <div className={styles.monthList}>{report.months.filter(m => m.count || m.pending).length === 0 ? <p>등록된 현장이 없습니다.</p> : report.months.filter(m => m.count || m.pending).map(m => <div key={m.month} className={styles.monthCard}><button type="button" className={styles.monthButton} onClick={() => onSelectRange(monthRange(year, m.month))}><span><strong>{m.month}월</strong><small>현장 {m.count}건{m.pending ? ` · 미확정 ${m.pending}건 제외` : ""}</small></span><span><strong>{won(m.revenue)}</strong><small>매출 · 현장 보기 ›</small></span></button><div className={styles.monthProfit}>예상 수익 <strong>{won(m.profit)}</strong><span>수익률 {percent(m.profit,m.revenue)}</span></div><details><summary>비용 자세히</summary><div className={styles.costs}><span>인건비 {won(m.labor)}</span><span>자재비¹ {won(m.material)}</span><span>경비 {won(m.expense)}</span></div></details></div>)}</div>
        <details className={styles.fullTable}><summary>12개월 전체 표 보기</summary><div className={styles.tableScroll} tabIndex={0} role="region" aria-label="월별 상세 표, 가로 스크롤 가능"><table className={styles.table}>
          <caption>{year}년 월별 상세 · 금액 단위 원</caption>
          <thead><tr>{['월','매출','인건비','자재비¹','경비','예상 수익','수익률','현장 / 미확정'].map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{report.months.map(m => <tr key={m.month}>
            <th scope="row"><button type="button" onClick={() => onSelectRange(monthRange(year, m.month))}>{m.month}월 보기</button></th>
            {[m.revenue,m.labor,m.material,m.expense,m.profit].map((n,i) => <td key={i} className={n < 0 ? styles.negative : ''}>{n.toLocaleString('ko-KR')}</td>)}
            <td>{percent(m.profit,m.revenue)}</td><td>{m.count} / {m.pending}</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">연간 합계</th>{['revenue','labor','material','expense','profit'].map(k => <td key={k}>{report.total[k].toLocaleString('ko-KR')}</td>)}<td>{percent(report.total.profit,report.total.revenue)}</td><td>{report.total.count} / {report.total.pending}</td></tr></tfoot>
        </table></div></details>
        <p className={styles.muted}>¹ 자재비 부가세 포함 예상액. 검수금액 우선, 없으면 계약금액을 적용합니다. 미확정 현장은 매출·비용·수익 합계에서 제외합니다. 본사 공통비와 매출 부가세 정산은 별도입니다.</p>
        <button type="button" onClick={() => onSelectRange({from:`${year}-01-01`,to:`${year}-12-31`})}>{year}년 전체 현장 보기 →</button>
      </>}
    </>}
  </section>;
}
