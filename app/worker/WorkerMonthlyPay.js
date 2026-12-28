"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import {
  koreanDay,
  shiftMonth,
} from "../utils/workerCalendar";
import styles from "./WorkerMonthlyPay.module.css";

function SettlementRequest({ today }) {
  const [cycle, setCycle] = useState("monthly");
  const [day, setDay] = useState(today);
  const [result, setResult] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(company) {
    setBusy(true);
    setNotice("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw Error("다시 로그인해주세요.");
      const query = new URLSearchParams({ cycle, day });
      const response = await fetch(`/api/worker/monthly-pay?${query}`, {
        method: company ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        ...(company ? { body: JSON.stringify({ cycle, day, companyId: company.companyId, amount: company.remaining }) } : {}),
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "정산을 확인하지 못했습니다.");
      if (company) {
        setResult(current => ({
          ...current,
          companies: current.companies.map(item =>
            item.companyId === company.companyId ? { ...item, requested: true } : item
          ),
        }));
        setNotice("관리자 지급 관리에 요청을 보냈습니다.");
      } else {
        setResult(data);
      }
    } catch (error) {
      setResult(null);
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={styles.calculation}>
      <summary>정산 요청 · 당일 / 주간 / 월간</summary>
      <p>
        <label>정산 주기{" "}
          <select disabled={busy} value={cycle} onChange={event => { setCycle(event.target.value); setResult(null); }}>
            <option value="daily">당일</option>
            <option value="weekly">주간</option>
            <option value="monthly">월간</option>
          </select>
        </label>{" "}
        <label>기준일{" "}
          <input type="date" min="2000-01-01" max={today} disabled={busy} value={day} onChange={event => { setDay(event.target.value); setResult(null); }} />
        </label>{" "}
        <button type="button" className={styles.refresh} disabled={busy || !day} onClick={() => run()}>조회</button>
      </p>
      <p className={styles.note}>주간은 월~일이며 오늘까지 집계합니다. 월 지급액은 해당 월의 오래된 내역부터 차감합니다.</p>
      {result && <>
        <p>{result.period.start} ~ {result.period.end}</p>
        {result.companies.map(company => (
          <div className={styles.company} key={company.companyId}>
            <strong>{company.companyName} · 받을 금액 {won(company.remaining)}</strong>
            <p className={styles.note}>총 정산 {won(company.total)} · 지급 반영 {won(company.paid)}</p>
            <button type="button" className={styles.refresh} disabled={busy || company.requested || company.remaining <= 0} onClick={() => run(company)}>
              {company.requested ? "요청 보냄" : "금액 확인 · 정산 요청"}
            </button>
          </div>
        ))}
      </>}
      {notice && <p role="status">{notice}</p>}
    </details>
  );
}

const won = (value) =>
  `${Number(value).toLocaleString("ko-KR")}원`;

export default function WorkerMonthlyPay({
  refreshKey,
}) {
  const currentMonth = koreanDay().slice(0, 7);

  const [month, setMonth] = useState(currentMonth);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState({
    loading: true,
  });

  useEffect(() => {
    setMonth(currentMonth);
  }, [currentMonth]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    setState({ loading: true });

    (async () => {
      try {
        const { data, error } =
          await supabase.auth.getSession();

        if (
          error ||
          !data?.session?.access_token
        ) {
          throw new Error(
            "로그인을 다시 해주세요."
          );
        }

        const response = await fetch(
          `/api/worker/monthly-pay?month=${encodeURIComponent(month)}`,
          {
            headers: {
              Authorization:
                `Bearer ${data.session.access_token}`,
            },
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error ||
              "근무 금액을 불러오지 못했습니다."
          );
        }

        if (active) {
          setState({
            loading: false,
            data: result,
          });
        }
      } catch (error) {
        if (active) {
          setState({
            loading: false,
            error:
              error.message ||
              "다시 확인해주세요.",
          });
        }
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [month, refreshKey, retry]);

  const data =
    state.data?.month === month
      ? state.data
      : null;

  const label =
    `${Number(month.slice(0, 4))}년 ` +
    `${Number(month.slice(5))}월`;

  return (
    <section
      className={styles.card}
      aria-labelledby="monthly-pay-title"
      aria-busy={state.loading}
    >
      <div className={styles.heading}>
        <h2 id="monthly-pay-title">
          {month === currentMonth
            ? "이번 달 정산"
            : "월별 정산"}
        </h2>

        <button
          type="button"
          className={styles.refresh}
          onClick={() =>
            setRetry((value) => value + 1)
          }
          disabled={state.loading}
        >
          새로고침
        </button>
      </div>

      <div className={styles.monthNav}>
        <button
          type="button"
          aria-label="이전 달 근무 금액"
          disabled={month <= "2000-01"}
          onClick={() =>
            setMonth(shiftMonth(month, -1))
          }
        >
          ‹
        </button>

        <strong>{label}</strong>

        <button
          type="button"
          aria-label="다음 달 근무 금액"
          disabled={month >= currentMonth}
          onClick={() =>
            setMonth(shiftMonth(month, 1))
          }
        >
          ›
        </button>
      </div>

      {state.loading && (
        <p className={styles.note} role="status">
          근무 금액을 계산하고 있습니다…
        </p>
      )}

      {state.error && (
        <p className={styles.error} role="alert">
          {state.error} 위 새로고침 버튼으로 다시
          확인해주세요.
        </p>
      )}

      {data && (
        <>
          <details className={styles.paySummary} key={month}>
            <summary className={styles.payToggle}>
              <span>아직 받을 금액</span>
              <strong>{won(data.totals.remainingAmount)}</strong>
            </summary>

            <dl className={styles.payAmounts}>
              <div>
                <dt>총 정산액</dt>
                <dd>{won(data.totals.totalAmount)}</dd>
              </div>
              <div>
                <dt>지급받은 금액</dt>
                <dd>{won(data.totals.paidAmount)}</dd>
              </div>
            </dl>
          </details>

          <SettlementRequest today={data.asOf} />

          <details className={styles.calculation}>
            <summary>정산 계산 내역</summary>
            <div className={styles.days}>
              <div>
                <span>팀장 근무</span>
                <strong>
                  {data.totals.leaderDays}일
                </strong>
              </div>

              <div>
                <span>일반 시공</span>
                <strong>
                  {data.totals.memberDays}일
                </strong>
              </div>
            </div>

            <dl className={styles.breakdown}>
              <div>
                <dt>기본 일당 합계</dt>
                <dd>
                  {won(data.totals.baseAmount)}
                </dd>
              </div>

              <div>
                <dt>팀장수당 합계</dt>
                <dd>
                  + {won(data.totals.allowanceAmount)}
                </dd>
              </div>

              <div>
                <dt>승인된 연장근무</dt>
                <dd>
                  +{" "}
                  {won(
                    data.totals.overtimeAmount || 0
                  )}
                </dd>
              </div>
              <div><dt>본인 지출 경비</dt><dd>+ {won(data.totals.expenseAmount)}</dd></div>
            </dl>
          </details>
          <details><summary>경비 내역 · {won(data.totals.expenseAmount)}</summary>
            {data.companies.map(company => <div key={company.companyId}><b>{company.companyName}</b>{(company.expenseEntries || []).map(row => <p key={row.id}>{row.expense_date} · {(row.description || "경비").replace(/^(?:수익관리\/경비: |완료보고\/)/, "")} · {won(row.amount)}</p>)}</div>)}
          </details>

          {data.totals.pendingDays > 0 && (
            <p
              className={styles.warning}
              role="status"
            >
              {data.totals.pendingDays}일은 단가 또는
              역할 확인이 필요해 금액 합계에서 제외했습니다.
              관리자에게 확인해주세요.
            </p>
          )}

          {!data.totals.leaderDays &&
            !data.totals.memberDays && (
              <p className={styles.note}>
                이 달에 오늘까지 집계할 배정일이
                없습니다.
              </p>
            )}

          {data.companies.map((company) => (
            <div
              className={styles.company}
              key={company.companyId}
            >
              <div className={styles.companyHeading}>
                <strong>{company.companyName}</strong>
                <div className={styles.companyBalance}>
                  <span>아직 받을 금액</span>
                  <strong>{won(company.remainingAmount)}</strong>
                </div>
              </div>

              <dl className={styles.companyAmounts}>
                <div><dt>총 정산액</dt><dd>{won(company.totalAmount)}</dd></div>
                <div><dt>지급받은 금액</dt><dd>{won(company.paidAmount)}</dd></div>
              </dl>

              {data.companies.length > 1 && (
                <p className={styles.note}>
                  팀장 {company.leaderDays}일 · 일반
                  시공 {company.memberDays}일
                </p>
              )}

              {company.undatedSites > 0 && (
                <p className={styles.warning}>
                  날짜가 없는 배정 현장{" "}
                  {company.undatedSites}건은 집계하지
                  못했습니다. 관리자에게 배정일을
                  확인해주세요.
                </p>
              )}

              {company.overtimeEntries?.length > 0 && (
                <details>
                  <summary>
                    승인된 연장근무 ·{" "}
                    {won(company.overtimeAmount)}
                  </summary>

                  <ul>
                    {company.overtimeEntries.map(
                      (entry) => (
                        <li key={entry.id}>
                          {entry.date} ·{" "}
                          {won(entry.amount)}
                        </li>
                      )
                    )}
                  </ul>
                </details>
              )}

              {company.entries.length > 0 && (
                <details>
                  <summary>
                    날짜별 금액 확인 ·{" "}
                    {company.entries.length}일
                  </summary>

                  <ul className={styles.entries}>
                    {company.entries.map((entry) => (
                      <li key={entry.date}>
                        <div
                          className={styles.entryHeading}
                        >
                          <strong>
                            {Number(
                              entry.date.slice(5, 7)
                            )}
                            /
                            {Number(
                              entry.date.slice(8)
                            )}
                            {" · "}
                            {entry.role === "leader"
                              ? "팀장"
                              : "일반 시공"}
                          </strong>

                          <strong>
                            {entry.pending
                              ? "확인 필요"
                              : won(entry.totalAmount)}
                          </strong>
                        </div>

                        <p>
                          {entry.sites
                            .map((site) => site.name)
                            .join(" · ")}
                        </p>

                        {!entry.pending && (
                          <p>
                            기본{" "}
                            {won(entry.baseAmount)}
                            {entry.role === "leader"
                              ? ` + 팀장수당 ${won(entry.allowanceAmount)}`
                              : ""}
                          </p>
                        )}

                        {entry.inferred && (
                          <p>
                            현장 전체 기간 기준 · 날짜별
                            배정 미등록
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ))}

          <p className={styles.note}>
            현장 완료 여부와 관계없이 본인 배정일 중
            {" "}{data.asOf}까지 집계합니다.
            미래 일정과 취소 현장은 제외합니다.
            배정일 기준이므로 실제로 일하지 않은 날짜는
            관리자에게 배정 수정을 요청해주세요.
            같은 업체·같은 날은 일당 1회, 팀장 배정이
            있으면 수당 1회를 더합니다. 연장비용은 현장
            완료 여부와 관계없이 실제 근무일이 이 달인
            승인 기록을 합산합니다. 관리자 지급 관리의
            현장 시작월 기준과는 다를 수 있습니다.
            경비는 사용월 기준으로 합산하며, 등록된 지급액을 차감해 받을 금액을 표시합니다.
          </p>

          {data.companies.length > 1 && (
            <p className={styles.note}>
              여러 업체의 근무일과 금액을 합산했습니다.
              같은 날 다른 업체에서 일한 내역은 업체별로
              계산합니다.
            </p>
          )}
        </>
      )}
    </section>
  );
            }
