"use client";

import { groupCostRows as group } from "../../lib/costBrandGroups.mjs";
import { revenueSourceLabel } from "../../lib/siteRevenue.mjs";
import { materialVatEstimate, profitAfterMaterialVat, allocateMaterialVatRows } from "../../lib/materialVatEstimate.mjs";
import { profitState } from "../../lib/settlementFlow.mjs";

import ProfitHistory from "./ProfitHistory";
import useProfitExclusions from "./useProfitExclusions";
import LaborPayments from "./LaborPayments";
import LaborCostSettings from "./LaborCostSettings";
import ToolIllustration from "../components/ui/ToolIllustration";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { tradeApi } from "../components/TradeClients";

const won = (value) =>
  `${Number(value || 0).toLocaleString("ko-KR")}원`;

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(
    date.getMonth() + 1
  ).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const monthStart = () => `${today().slice(0, 7)}-01`;

const kinds = {
  labor: "시공자 인건비",
  material: "추가 자재비",
  expense: "기타 경비",
};

const costLabels = kinds;

const colors = {
  labor: "#2563eb",
  material: "#7c3aed",
  expense: "#ea580c",
};

const MENUS = [
  { id: "summary", label: "요약", kind: "report" },
  { id: "cost", label: "비용분석", kind: "money" },
  { id: "sites", label: "현장별 수익", kind: "home" },
  { id: "payments", label: "인건비 지급", kind: "money" },
];

function Breakdown({ data, type, title, itemKey, vatSummary }) {
  const [open, setOpen] = useState("");
  const [productOpen, setProductOpen] = useState("");

  const rows = type === "material" ? allocateMaterialVatRows(data.breakdown?.[type]) : data.breakdown?.[type];
  const list = group(rows, itemKey);
  const total = Number(data.totals[type] || 0);

  return (
    <section
      style={{
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: 22,
        padding: 16,
        boxShadow: "var(--film-shadow)",
      }}
    >
      <h3 style={{ margin: "0 0 4px" }}>{title}</h3>
      <strong style={{ color: colors[type], fontSize: 20 }}>
        {won(total)}
      </strong>

      {type === "material" && vatSummary && <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.7, color: "#475569" }}>
        <div>예상 부가세 {won(vatSummary.tax)}</div>
        <div><strong>부가세 포함 예상 {won(vatSummary.total)}</strong></div>
        <div style={{ color: "#64748b", fontSize: 12 }}>위 자재비가 모두 부가세 별도일 때의 예상 금액입니다.</div>
      </div>}

      {!list.length && (
        <p style={{ color: "#64748b", fontSize: 13 }}>
          등록된 비용이 없습니다.
        </p>
      )}

      <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
        {list.map((entry) => (
          <div key={entry.label}>
            <button
              type="button"
              aria-expanded={open === entry.label}
              onClick={() => {
                setOpen(open === entry.label ? "" : entry.label);
                setProductOpen("");
              }}
              style={{
                display: "flex",
                width: "100%",
                minHeight: 44,
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                border: 0,
                background: "transparent",
                textAlign: "left",
                padding: "4px 0",
                cursor: "pointer",
                fontSize: 14,
              }}
            >
              <span>
                {entry.label} <small>({entry.rows.length}건)</small>
              </span>
              <strong>
                {won(entry.amount)} {open === entry.label ? "⌃" : "⌄"}
              </strong>
            </button>

            {type === "material" && <p style={{ margin: "0 0 8px", color: "#64748b", fontSize: 12, lineHeight: 1.6 }}>
              예상 부가세 {won(entry.rows.reduce((sum, row) => sum + row.vatEstimate, 0))}
              {" · "}포함 예상 {won(entry.amount + entry.rows.reduce((sum, row) => sum + row.vatEstimate, 0))}
            </p>}

            <div
              role="img"
              aria-label={`${entry.label} ${won(entry.amount)}, 전체 ${title}의 ${
                total ? Math.round((entry.amount / total) * 100) : 0
              }%`}
              style={{
                height: 10,
                borderRadius: 10,
                background: "#f1f5f9",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${
                    total ? Math.min(100, (entry.amount / total) * 100) : 0
                  }%`,
                  background: colors[type],
                  borderRadius: 10,
                }}
              />
            </div>

            {open === entry.label && (
              <div
                style={{
                  padding: "8px 4px 8px 12px",
                  borderLeft: `3px solid ${colors[type]}`,
                  fontSize: 13,
                }}
              >
                {type === "material"
                  ? group(entry.rows, "product").map((product) => (
                      <div
                        key={product.label}
                        style={{
                          padding: "5px 0",
                          borderBottom: "1px solid #f1f5f9",
                        }}
                      >
                        <button
                          type="button"
                          aria-expanded={productOpen === product.label}
                          onClick={() =>
                            setProductOpen(
                              productOpen === product.label
                                ? ""
                                : product.label
                            )
                          }
                          style={{
                            width: "100%",
                            minHeight: 44,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            border: 0,
                            padding: 0,
                            background: "transparent",
                            textAlign: "left",
                            cursor: "pointer",
                          }}
                        >
                          <span>
                            {product.label} ({product.rows.length}건)
                          </span>
                          <strong>
                            {won(product.amount)}{" "}
                            {productOpen === product.label ? "⌃" : "⌄"}
                          </strong>
                        </button>

                        {productOpen === product.label &&
                          product.rows.map((row, index) => (
                            <div
                              key={index}
                              style={{
                                padding: "5px 0 0 10px",
                                color: "#475569",
                              }}
                            >
                              {row.siteName} ·{" "}
                              {row.quantityPending
                                ? "반납량 미확정"
                                : row.quantity == null
                                ? "수기 입력"
                                : `${row.quantity.toLocaleString("ko-KR")}${row.unit}`}
                              {" · "}
                              {row.pricePending ? "단가 미확정" : won(row.amount)}{row.provisional ? " · 잠정" : ""}{row.dealerAllocated ? " · 소모량 비례 배분" : ""}
                            </div>
                          ))}
                      </div>
                    ))
                  : entry.rows.map((row, index) => (
                      <div
                        key={index}
                        style={{
                          padding: "5px 0",
                          borderBottom: "1px solid #f1f5f9",
                          color: "#475569",
                        }}
                      >
                        {row.siteName} · {row.description} · {won(row.amount)}
                      </div>
                    ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function profitView(source, excludedWorkerIds) {
  if (!source || !excludedWorkerIds.length) return source;

  const ownerIds = new Set(excludedWorkerIds);
  if (!ownerIds.size) return source;

  const sites = source.sites.map((site) => {
    const excluded = (source.breakdown.labor || [])
      .filter((row) => row.siteId === site.id)
      .reduce(
        (sum, row) =>
          sum +
          (ownerIds.has(row.workerId) ? Number(row.amount) || 0 : 0),
        0
      );

    return {
      ...site,
      excludedOwnerLabor: excluded,
      labor: site.labor - excluded,
      profit: site.profit + excluded,
    };
  });

  const excluded = sites.reduce(
    (sum, site) => sum + site.excludedOwnerLabor,
    0
  );

  return {
    ...source,
    sites,
    excludedOwnerLabor: excluded,
    totals: {
      ...source.totals,
      labor: source.totals.labor - excluded,
      profit: source.totals.profit + excluded,
    },
    breakdown: {
      ...source.breakdown,
      labor: source.breakdown.labor.filter(
        (row) => !ownerIds.has(row.workerId)
      ),
    },
  };
}

export default function ProfitTab() {
  const loadSequence = useRef(0);
  const [view, setView] = useState("summary");
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [rawData, setData] = useState(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [loadedRange, setLoadedRange] = useState(null);

  const [tradeData, setTradeData] = useState(null);
  const [tradeError, setTradeError] = useState("");
  const [siteScope, setSiteScope] = useState("all");
  const [clientFilter, setClientFilter] = useState("all");
  const [sitePage, setSitePage] = useState(0);

  const {
    ids: excludedWorkerIds,
    ready: exclusionStorageKey,
    message: exclusionMessage,
    change: changeExcludedWorker,
  } = useProfitExclusions();

  const data = profitView(rawData, excludedWorkerIds);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const [kind, setKind] = useState("labor");
  const [worker, setWorker] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  async function request(method, payload, query = "") {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      throw new Error("관리자로 다시 로그인해주세요.");
    }

    const response = await fetch(`/api/admin/profit${query}`, {
      method,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(payload ? { "Content-Type": "application/json" } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      cache: "no-store",
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "요청에 실패했습니다.");
    }

    return result;
  }

  async function load(range = { from, to }) {
    const sequence = ++loadSequence.current;
    const { from: start, to: end } = range;
    if (!start || !end || start > end) {
      setError("조회 기간을 확인해주세요.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [profitResult, tradeResult] = await Promise.allSettled([
        request(
          "GET",
          null,
          `?from=${encodeURIComponent(start)}&to=${encodeURIComponent(end)}`
        ),
        tradeApi(),
      ]);

      if (sequence !== loadSequence.current) return;

      if (profitResult.status === "rejected") {
        throw profitResult.reason;
      }

      setData(profitResult.value);
      setLoadedRange({ from: start, to: end });
      setSitePage(0);

      if (tradeResult.status === "fulfilled") {
        setTradeData(tradeResult.value);
        setTradeError("");
      } else {
        setTradeData(null);
        setTradeError(
          tradeResult.reason?.message ||
            "거래처 정보를 불러오지 못했습니다."
        );
      }
    } catch (cause) {
      if (sequence !== loadSequence.current) return;
      setError(cause.message);
      setData(null);
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    load();
    return () => { loadSequence.current++; };
  }, []);

  const tradeLookup = new Map(
    (tradeData?.sites || []).map((site) => [site.id, site])
  );

  const pendingSites = (data?.sites || []).filter(site => profitState(site).pending);
  const profitSites = (data?.sites || []).filter(site => !profitState(site).pending);
  const confirmedTotals = profitSites.reduce((sum, site) => {
    for (const key of ["revenue", "labor", "material", "expense"]) sum[key] += Number(site[key] || 0);
    sum.profit += profitAfterMaterialVat(site.profit, site.material) ?? Number(site.profit || 0);
    return sum;
  }, {revenue:0,labor:0,material:0,expense:0,profit:0});
  const materialVat = profitSites.reduce((sum, site) => {
    const item = materialVatEstimate(site.material);
    if (item) { sum.base += item.base; sum.tax += item.tax; sum.total += item.total; }
    return sum;
  }, {base:0,tax:0,total:0});
  const confirmedIds = new Set(profitSites.map(site => site.id));
  const confirmedData = data && {...data, sites:profitSites, totals:confirmedTotals,
    breakdown:Object.fromEntries(Object.entries(data.breakdown || {}).map(([key,rows]) => [key,(rows || []).filter(row => confirmedIds.has(row.siteId))]))};

  const businessSites = profitSites.filter(
    (site) => tradeLookup.get(site.id)?.client_id
  );

  const personalSites = profitSites.filter(
    (site) =>
      tradeLookup.has(site.id) &&
      !tradeLookup.get(site.id).client_id
  );

  const filteredSites =
    siteScope === "all"
      ? profitSites
      : siteScope === "personal"
        ? personalSites
        : businessSites.filter(
            (site) =>
              clientFilter === "all" ||
              tradeLookup.get(site.id).client_id === clientFilter
          );

  const scopedTotals = filteredSites.reduce(
    (sum, site) => ({
      revenue: sum.revenue + Number(site.revenue || 0),
      profit: sum.profit + (profitAfterMaterialVat(site.profit, site.material) ?? Number(site.profit || 0)),
    }),
    { revenue: 0, profit: 0 }
  );

  const profitPage = Math.min(
    sitePage,
    Math.max(0, Math.ceil(filteredSites.length / 5) - 1)
  );

  const availableClients = (tradeData?.clients || []).filter((client) =>
    businessSites.some(
      (site) => tradeLookup.get(site.id).client_id === client.id
    )
  );

  const current = data?.sites.find((site) => site.id === selected);

  const assigned = (current?.site_workers || [])
    .map((row) => row.workers)
    .filter(Boolean);

  function chooseWorker(id) {
    setWorker(id);

    const person = assigned.find((item) => item.id === id);

    if (person) {
      setDescription(`${person.name} 인건비`);
      setAmount(person.daily_wage ? String(person.daily_wage) : "");
    }
  }

  async function save(event) {
    event.preventDefault();
    if (!current) return;

    setSaving(true);
    setError("");

    try {
      await request("POST", {
        siteId: current.id,
        type: kind,
        amount: Number(String(amount).replaceAll(",", "")),
        description,
      });

      setAmount("");
      setDescription("");
      setWorker("");
      setHistoryRevision(value => value + 1);
      await load();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(id) {
    if (!window.confirm("이 비용 내역을 삭제하시겠습니까?")) return;

    setSaving(true);
    setError("");

    try {
      await request("DELETE", { id });
      setHistoryRevision(value => value + 1);
      await load();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSaving(false);
    }
  }

  const card = {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 22,
    padding: 16,
    boxShadow: "var(--film-shadow)",
  };

  const field = {
    width: "100%",
    minHeight: 44,
    padding: 10,
    border: "1px solid #cbd5e1",
    borderRadius: 12,
    boxSizing: "border-box",
    fontSize: 14,
  };

  const laborWorkers = [
    ...new Map(
      (rawData?.breakdown?.labor || [])
        .filter((row) => row.workerId)
        .map((row) => [row.workerId, row])
    ).values(),
  ];

  return (
    <section style={{ display: "grid", gap: 14 }}>
      <div style={card}>
        <h2 style={{ margin: "0 0 8px" }}>📊 현장 수익</h2>
        <ProfitHistory excludedWorkerIds={excludedWorkerIds} revision={historyRevision} onSelectRange={range => {
          setFrom(range.from); setTo(range.to); setView("sites"); setSiteScope("all"); setClientFilter("all"); setSelected(""); load(range);
          setTimeout(() => document.getElementById("profit-period-details")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
        }} />

        <details style={{marginTop:14}}><summary style={{cursor:"pointer",fontSize:13}}>매출·수익 계산 기준</summary><p
          style={{
            color: "#475569",
            fontSize: 13,
            lineHeight: 1.5,
          }}
        >
          시공 시작일 기준 등록 매출에서 인건비·자재비·경비를 뺀 예상 수익입니다. 자재비는 부가세 별도로 가정해 10%를 더합니다.
          최신 완료보고서의 검수금액을 최종 매출로 적용하고, 검수금액이 없으면 계약금액을 적용합니다.
          검수 대기·반려 보고서의 금액은 반영하지 않습니다. 매출과 자재 단가의 부가세 포함 여부에 따라 실제 수익은 다를 수 있으며, 입금·매출 부가세 정산·본사 공통비는 별도입니다.
        </p></details>

        <div id="profit-period-details" style={{scrollMarginTop:100,marginTop:16}}>
          <strong>기간별 상세 조회</strong>
          {loadedRange && <p style={{fontSize:12,color:"#64748b"}}>표시 중인 기간: {loadedRange.from} ~ {loadedRange.to}{loading ? " · 새 기간 조회 중" : ""}</p>}
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            alignItems: "end",
          }}
        >
          <label>
            시작일
            <input
              aria-label="수익 조회 시작일"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              style={field}
            />
          </label>

          <label>
            종료일
            <input
              aria-label="수익 조회 종료일"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              style={field}
            />
          </label>

          <button
            type="button"
            onClick={() => load()}
            disabled={loading}
            style={{
              ...field,
              width: "auto",
              background: "var(--film-blue, #347fec)",
              color: "#fff",
            }}
          >
            {loading ? "조회 중..." : "조회"}
          </button>
        </div>

        <details
          style={{
            marginTop: 14,
            padding: 12,
            borderRadius: 14,
            background: "#f8fafc",
          }}
        >
          <summary style={{ fontWeight: 800, cursor: "pointer" }}>
            수익 계산에서 제외할 시공자{" "}
            {excludedWorkerIds.length > 0
              ? `· ${excludedWorkerIds.length}명 선택`
              : "선택"}
          </summary>

          <p
            style={{
              fontSize: 12,
              color: "#64748b",
              lineHeight: 1.6,
            }}
          >
            관리자 본인의 인건비를 빼려면 해당 시공자를 체크해주세요.
            일당·팀장수당·승인 연장비용을 수익 계산에서만 제외하며,
            급여·보고서 기록은 유지됩니다. 선택은 관리자 계정에
            저장되어 다른 기기에서도 적용됩니다.
          </p>

          {exclusionMessage && (
            <p
              role="status"
              style={{ fontSize: 12, color: "#475569" }}
            >
              {exclusionMessage}
            </p>
          )}

          {laborWorkers.map((row) => (
            <label
              key={row.workerId}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                minHeight: 44,
                padding: "8px 0",
              }}
            >
              <input
                type="checkbox"
                checked={excludedWorkerIds.includes(row.workerId)}
                disabled={loading || saving || !exclusionStorageKey}
                onChange={(event) =>
                  changeExcludedWorker(
                    row.workerId,
                    event.target.checked
                  )
                }
              />
              {row.name} ·{" "}
              {won(
                (rawData.breakdown.labor || [])
                  .filter((item) => item.workerId === row.workerId)
                  .reduce(
                    (sum, item) => sum + Number(item.amount || 0),
                    0
                  )
              )}
            </label>
          ))}

          {!laborWorkers.length && (
            <p style={{ fontSize: 12, color: "#64748b" }}>
              조회된 시공자별 인건비가 없습니다.
            </p>
          )}

          {excludedWorkerIds.length > 0 && (
            <strong
              style={{
                display: "block",
                marginTop: 8,
                color: "#1d4ed8",
              }}
            >
              제외한 인건비 {won(data?.excludedOwnerLabor || 0)}
            </strong>
          )}

          <p style={{ fontSize: 12, color: "#64748b" }}>
            시공자를 특정하지 않은 현장 인건비는 제외하지 않습니다.
          </p>
        </details>

        <LaborCostSettings onClose={() => { setHistoryRevision(value => value + 1); load(); }} />

        {error && (
          <p role="alert" style={{ color: "#b91c1c" }}>
            ❌ {error}
          </p>
        )}
      </div>

      {data && (
        <>
          <nav
            aria-label="화면 메뉴"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 6,
              padding: "8px 0",
              marginBottom: 12,
            }}
          >
            {MENUS.map((menu) => (
              <button
                key={menu.id}
                type="button"
                aria-pressed={view === menu.id}
                disabled={saving}
                onClick={() => setView(menu.id)}
                style={{
                  minWidth: 0,
                  padding: "12px 8px",
                  borderRadius: 15,
                  border:
                    view === menu.id
                      ? "1px solid #81b4f7"
                      : "1px solid #e2e8f0",
                  background: view === menu.id ? "#edf5ff" : "#fff",
                  color: view === menu.id ? "#1d4ed8" : "#475569",
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                <ToolIllustration kind={menu.kind} size={34} />
                <span>{menu.label}</span>
              </button>
            ))}
          </nav>

          <div hidden={view !== "summary"}>
            <p style={{color:"#64748b",fontSize:13}}>확정 현장 {profitSites.length}건 기준 · 미확정 {pendingSites.length}개 현장 제외</p>
            <div
              style={{
                ...card,
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: 12,
              }}
            >
              {[
                ["기준 매출", confirmedTotals.revenue],
                ["인건비", confirmedTotals.labor],
                ["자재비 (부가세 포함 예상)", materialVat.total],
                ["기타 경비", confirmedTotals.expense],
                ["예상 수익", confirmedTotals.profit],
              ].map(([label, value]) => (
                <div key={label}>
                  <div style={{ color: "#64748b", fontSize: 12 }}>
                    {label}
                  </div>
                  <strong
                    style={{
                      color:
                        label === "예상 수익"
                          ? Number(value) < 0
                            ? "#b91c1c"
                            : "#166534"
                          : "#182c47",
                    }}
                  >
                    {won(value)}
                  </strong>

                </div>
              ))}
            </div>

            {materialVat && <div style={{...card, marginTop:14}}>
              <h3 style={{margin:"0 0 10px"}}>자재비 부가세 확인</h3>
              <p style={{margin:"0 0 10px",fontSize:13,color:"#64748b",lineHeight:1.5}}>등록된 자재비가 모두 부가세 별도일 때의 예상 금액입니다.</p>
              <dl style={{display:"grid",gridTemplateColumns:"1fr auto",gap:"8px 12px",margin:0,fontSize:14}}>
                <dt>등록 자재비</dt><dd style={{margin:0,textAlign:"right"}}>{won(materialVat.base)}</dd>
                <dt>부가세 예상 (10%)</dt><dd style={{margin:0,textAlign:"right"}}>{won(materialVat.tax)}</dd>
                <dt><strong>부가세 포함 예상 자재비</strong></dt><dd style={{margin:0,textAlign:"right"}}><strong>{won(materialVat.total)}</strong></dd>
              </dl>
              <p style={{margin:"10px 0 0",fontSize:12,color:"#92400e",lineHeight:1.5}}>예상 수익은 등록 매출에서 부가세 포함 예상 자재비를 빼서 계산합니다. 자재 단가와 매출 금액의 부가세 포함 여부가 확인되지 않았으므로 실제 수익과 다를 수 있습니다. 창고 재고 구매액은 포함되지 않습니다.</p>
            </div>}

            <div style={{ ...card, marginTop: 14 }}>
              <h3 style={{ margin: "0 0 10px" }}>등록 금액 기준 비용 구성</h3>

              {confirmedTotals.labor +
                confirmedTotals.material +
                confirmedTotals.expense >
              0 ? (
                <>
                  <div
                    role="img"
                    aria-label="인건비, 자재비, 경비 비율"
                    style={{
                      display: "flex",
                      height: 22,
                      borderRadius: 9,
                      overflow: "hidden",
                    }}
                  >
                    {["labor", "material", "expense"].map((type) => (
                      <div
                        key={type}
                        style={{
                          width: `${
                            (100 * confirmedTotals[type]) /
                            (confirmedTotals.labor +
                              confirmedTotals.material +
                              confirmedTotals.expense)
                          }%`,
                          background: colors[type],
                        }}
                      />
                    ))}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 12,
                      marginTop: 8,
                      fontSize: 12,
                    }}
                  >
                    {[
                      ["labor", "인건비"],
                      ["material", "자재비"],
                      ["expense", "경비"],
                    ].map(([key, label]) => (
                      <span key={key}>
                        <i
                          style={{
                            display: "inline-block",
                            width: 9,
                            height: 9,
                            borderRadius: 2,
                            background: colors[key],
                            marginRight: 4,
                          }}
                        />
                        {label} {won(confirmedTotals[key])}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <span>등록된 비용이 없습니다.</span>
              )}
            </div>
          </div>

          {view !== "payments" && pendingSites.length > 0 && <details style={{...card,marginTop:14,marginBottom:14}}>
            <summary style={{cursor:"pointer",fontWeight:800}}>미확정 현장 {pendingSites.length}건 · 펼쳐보기</summary>
            <p style={{fontSize:13,color:"#92400e"}}>아래 현장은 매출·인건비·자재비·경비 모두 상단 합계와 비용분석에서 제외됩니다. 금액 확인이 끝나면 자동으로 포함됩니다.</p>
            {pendingSites.map(site => <div key={site.id} style={{borderTop:"1px solid #e2e8f0",padding:"14px 0"}}>
              <strong>{site.site_name || site.customer_name || "이름 없는 현장"}</strong>
              <p style={{fontSize:13,lineHeight:1.7}}>현재 입력 금액: 매출 {won(site.revenue)} · 인건비 {won(site.labor)} · 자재비 {won(site.material)} · 경비 {won(site.expense)}<br/>자재비 부가세 반영 예상 수익 {won(profitAfterMaterialVat(site.profit, site.material) ?? site.profit)} (미확정)</p>
              <p style={{fontSize:13,color:"#92400e"}}>{profitState(site).reasons.join(" · ")}</p>
              <a href={`/admin?tab=sites&site=${encodeURIComponent(site.id)}&section=${site.missingContract ? "info" : site.materialPending || site.materialProvisional ? "material-prices" : site.laborPending ? "assignment" : "settlement"}`} style={{display:"inline-block",padding:"10px 14px",border:"1px solid #cbd5e1",borderRadius:10,color:"#285542",fontWeight:700,textDecoration:"none"}}>금액 확인하기 →</a>
            </div>)}
          </details>}

          {view === "payments" && <LaborPayments excludedWorkerIds={excludedWorkerIds} />}

          <div hidden={view !== "cost"}>
            <Breakdown
              data={confirmedData}
              type="labor"
              title="시공자별 인건비"
              itemKey="name"
            />

            <div style={{ marginTop: 14 }}>
              <Breakdown
                data={confirmedData}
                type="material"
                title="브랜드별 자재비"
                itemKey="brand"
                vatSummary={materialVat}
              />
            </div>

            <div style={{ marginTop: 14 }}>
              <Breakdown
                data={{...confirmedData,breakdown:{...confirmedData.breakdown,material:confirmedData.breakdown?.dealerMaterial || []}}}
                type="material"
                title="대리점별 자재비"
                itemKey="dealer"
                vatSummary={materialVat}
              />
              <p style={{fontSize:12,color:"#64748b",lineHeight:1.6}}>조회 기간에 해당하는 현장의 사용 자재비입니다. 롤 입고처 기준이며, 여러 입고처를 함께 사용한 자재는 소모량 비율로 배분합니다. 연결 기록이 없는 비용은 대리점 미확인으로 표시합니다.</p>
            </div>

            <div style={{ marginTop: 14 }}>
              <Breakdown
                data={confirmedData}
                type="expense"
                title="품목별 경비"
                itemKey="category"
              />
            </div>
          </div>

          <div hidden={view !== "sites"}>
            <p style={{ margin: "0 0 10px", fontSize: 13, color: "#64748b" }}>시공 시작일 최신순</p>
            <div style={{ ...card, marginBottom: 14 }}>
              <nav
                aria-label="현장 고객 구분"
                style={{
                  display: "flex",
                  gap: 6,
                  flexWrap: "wrap",
                }}
              >
                {[
                  ["all", "전체", profitSites.length],
                  ["business", "거래처 현장", businessSites.length],
                  ["personal", "개인 현장", personalSites.length],
                ].map(([id, label, count]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={siteScope === id}
                    disabled={
                      saving ||
                      loading ||
                      (id !== "all" && !tradeData)
                    }
                    onClick={() => {
                      setSiteScope(id);
                      setSitePage(0);
                    }}
                    style={{
                      ...field,
                      width: "auto",
                      flex: "1 1 auto",
                      background:
                        siteScope === id ? "#243648" : "#fff",
                      color:
                        siteScope === id ? "white" : "#243648",
                    }}
                  >
                    {label}{" "}
                    {id === "all" || tradeData ? `(${count})` : ""}
                  </button>
                ))}
              </nav>

              {tradeError && (
                <p
                  role="alert"
                  style={{ color: "#b91c1c", fontSize: 13 }}
                >
                  {tradeError} 상단 조회 버튼으로 다시 불러와주세요.
                  거래처 정보가 없으면 개인 현장으로 임의 분류하지
                  않습니다.
                </p>
              )}

              {siteScope === "business" && (
                <label
                  style={{ display: "block", marginTop: 12 }}
                >
                  거래처 선택
                  <select
                    value={clientFilter}
                    disabled={saving || loading}
                    onChange={(event) => {
                      setClientFilter(event.target.value);
                      setSitePage(0);
                    }}
                    style={field}
                  >
                    <option value="all">모든 거래처</option>
                    {availableClients.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <p
                style={{
                  fontSize: 13,
                  lineHeight: 1.7,
                  marginBottom: 0,
                }}
              >
                선택 결과 {filteredSites.length}현장 · 계약{" "}
                {won(scopedTotals.revenue)}
                <br />
                자재비 부가세 반영 예상 수익 <strong>{won(scopedTotals.profit)}</strong>
                {filteredSites.some(site=>profitState(site).pending) && <span style={{ color: "#92400e" }}> · 미확정 포함</span>}
              </p>

              {tradeData &&
                profitSites.length >
                  businessSites.length + personalSites.length && (
                  <p style={{ fontSize: 12, color: "#64748b" }}>
                    거래처 연결 확인이 필요한 현장은 전체 메뉴에서
                    확인할 수 있습니다.
                  </p>
                )}
            </div>

            {filteredSites.length === 0 && (
              <div style={card}>
                선택한 기간과 고객 구분에 맞는 현장이 없습니다.
              </div>
            )}

            {filteredSites
              .slice(profitPage * 5, profitPage * 5 + 5)
              .map((site) => (
                <div
                  key={site.id}
                  style={{ ...card, marginBottom: 14 }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <strong>
                      {site.site_name ||
                        site.customer_name ||
                        "이름 없는 현장"}
                    </strong>
                    <span>
                      {String(site.schedule_start).slice(0, 10)}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: 13,
                      lineHeight: 1.7,
                      marginTop: 8,
                    }}
                  >
                    <div
                      style={{ color: "#64748b", marginBottom: 4 }}
                    >
                      {tradeLookup.has(site.id)
                        ? tradeLookup.get(site.id).client_id
                          ? `${
                              tradeLookup.get(site.id).client_name ||
                              "거래처"
                            }${
                              tradeLookup.get(site.id).contact_name
                                ? ` · ${
                                    tradeLookup.get(site.id).contact_name
                                  }`
                                : ""
                            }`
                          : "개인 현장"
                        : "고객 구분 확인 필요"}
                    </div>
                    {revenueSourceLabel(site.revenueSource)} {site.missingContract ? "확인 필요" : won(site.revenue)}
                    {" · "}인건비 {won(site.labor)}
                    {" · "}자재 (부가세 포함 예상) {won(materialVatEstimate(site.material)?.total ?? site.material)}
                    {" · "}경비 {won(site.expense)}
                  </div>

                  <strong
                    style={{
                      color: (profitAfterMaterialVat(site.profit, site.material) ?? site.profit) < 0 ? "#b91c1c" : "#166534",
                    }}
                  >
                    자재비 부가세 반영 예상 수익 {won(profitAfterMaterialVat(site.profit, site.material) ?? site.profit)}
                    {profitState(site).pending && <span style={{ color: "#92400e" }}> · 미확정 포함</span>}
                  </strong>

                  {site.materialProvisional && <p style={{fontSize:12,color:'#b45309'}}>
                    자재비 잠정 반영 · 반납 완료 소모량 × 등록 단가 기준입니다. 실제 정산 저장 후 해당 자재 금액으로 대체됩니다.
                    {site.materialPending && ' 반납량 또는 단가 미확정 자재가 있어 일부 비용은 아직 합산되지 않았습니다.'}
                  </p>}

                  {site.excludedOwnerLabor > 0 && (
                    <p style={{ fontSize: 12, color: "#1d4ed8" }}>
                      선택한 시공자 인건비{" "}
                      {won(site.excludedOwnerLabor)} 제외 적용
                    </p>
                  )}

                  {site.missingContract && (
                    <p style={{ color: "#b45309", fontSize: 12 }}>
                      ⚠️ 계약금액과 최신 완료보고서의 관리자 승인금액이 없어 매출이 미확정입니다. 합계에는 임시로 0원 반영됩니다.
                    </p>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(
                          selected === site.id ? "" : site.id
                        );
                        setWorker("");
                      }}
                      style={{
                        marginTop: 10,
                        ...field,
                        width: "auto",
                      }}
                    >
                      {selected === site.id
                        ? "비용 입력 닫기"
                        : "인건비·추가 비용 입력"}
                    </button>
                  </div>

                  {selected === site.id && (
                    <div
                      style={{
                        borderTop: "1px solid #e2e8f0",
                        marginTop: 12,
                        paddingTop: 12,
                      }}
                    >
                      <p style={{ fontSize: 12, color: "#64748b" }}>
                        날짜별 팀장·팀원 배정으로 일당과 팀장수당을
                        자동 계산합니다. 시공자를 선택해 인건비를 직접
                        저장하면 해당 시공자의 자동 계산 대신 입력한
                        총액을 사용합니다. 시공자를 특정하지 않은
                        인건비는 현장 전체 합계로 적용됩니다.
                        완료보고의 실제 자재와 경비도 자동 합산됩니다.
                      </p>

                      <form
                        onSubmit={save}
                        style={{ display: "grid", gap: 8 }}
                      >
                        <select
                          aria-label="비용 구분"
                          value={kind}
                          onChange={(event) => {
                            setKind(event.target.value);
                            setWorker("");
                            setAmount("");
                            setDescription("");
                          }}
                          style={field}
                        >
                          {Object.entries(kinds).map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </select>

                        {kind === "labor" && (
                          <select
                            aria-label="담당 시공자"
                            value={worker}
                            onChange={(event) =>
                              chooseWorker(event.target.value)
                            }
                            style={field}
                          >
                            <option value="">
                              시공자 선택 (또는 직접 입력)
                            </option>
                            {assigned.map((person) => (
                              <option key={person.id} value={person.id}>
                                {person.name} · 일당{" "}
                                {won(person.daily_wage)}
                              </option>
                            ))}
                          </select>
                        )}

                        <input
                          aria-label="비용 내용"
                          placeholder="내용 (예: 정근호 2일 인건비)"
                          value={description}
                          maxLength={120}
                          onChange={(event) =>
                            setDescription(event.target.value)
                          }
                          style={field}
                          required
                        />

                        <input
                          aria-label="비용 금액"
                          inputMode="numeric"
                          placeholder="금액 (원)"
                          value={amount}
                          onChange={(event) =>
                            setAmount(
                              event.target.value.replace(/[^\d]/g, "")
                            )
                          }
                          style={field}
                          required
                        />

                        <button
                          type="submit"
                          disabled={saving}
                          style={{
                            ...field,
                            background: "var(--film-blue, #347fec)",
                            color: "#fff",
                          }}
                        >
                          {saving ? "저장 중..." : "비용 저장"}
                        </button>
                      </form>

                      {site.entries.map((entry) => (
                        <div
                          key={entry.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 8,
                            alignItems: "center",
                            borderBottom: "1px solid #f1f5f9",
                            padding: "8px 0",
                            fontSize: 13,
                          }}
                        >
                          <span>
                            {costLabels[entry.category] || "비용"}
                            {" · "}
                            {entry.description}
                            {" · "}
                            {won(entry.amount)}
                          </span>

                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => remove(entry.id)}
                          >
                            삭제
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}

            {filteredSites.length > 5 && (
              <nav
                aria-label="현장별 수익 페이지"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 12,
                }}
              >
                <button
                  type="button"
                  disabled={profitPage === 0 || saving}
                  onClick={() => setSitePage(profitPage - 1)}
                  style={{ ...field, width: "auto" }}
                >
                  이전
                </button>

                <span>
                  {profitPage + 1} /{" "}
                  {Math.ceil(filteredSites.length / 5)}
                </span>

                <button
                  type="button"
                  disabled={
                    (profitPage + 1) * 5 >= filteredSites.length ||
                    saving
                  }
                  onClick={() => setSitePage(profitPage + 1)}
                  style={{ ...field, width: "auto" }}
                >
                  다음
                </button>
              </nav>
            )}
          </div>
        </>
      )}
    </section>
  );
                }

