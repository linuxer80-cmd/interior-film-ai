"use client";
import { normalizeFilmBrand } from "../../lib/filmBrand.mjs";

import StockMovementHistory from "./StockMovementHistory";
import RollMovementHistory from "./RollMovementHistory";
import GuidedForm, {InputStep, InputFinal} from "./GuidedForm";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { reportRequest } from "../utils/reportClient";
import FilmThumbnail from "../worker/cutting/FilmThumbnail";
import DealerPriceImport from "./DealerPriceImport";
import { filmCodeInfo, inferFilmBrand, matchesFilmSearch, receiptSearchCode, receiptMatchesProduct } from "../../lib/hyundaiFilmCode";

const money = n =>
  Number(n || 0).toLocaleString("ko-KR", {
    maximumFractionDigits: 2,
  });

const number = n => Number(Number(n || 0).toFixed(3));

const valid = (n, max) =>
  String(n).trim() !== "" &&
  Number.isFinite(Number(n)) &&
  Number(n) >= 0 &&
  Number(n) <= max;

const statuses = {
  available: "보관 중",
  on_site: "현장 반출",
  supplier_returned: "대리점 반납",
  used_up: "전량 사용",
};

const actions = {
  receive: "입고",
  issue: "현장 반출",
  return: "현장 반입",
  supplier_return: "대리점 반납",
};

const types = {
  non_fire: "비방염",
  fire: "방염",
  unspecified: "기존 단가 · 구분 미지정",
};

const brandLabel = value => {
  const raw = normalizeFilmBrand(value);
  if (["LX", "LX하우시스베니프"].includes(raw.replace(/\s/g, "").toUpperCase())) return "LX 베니프";
  return raw || "브랜드 미등록";
};

const emptyProduct = {
  brand: "",
  productCode: "",
  productName: "",
  unitPrice: "",
};

const emptyDealer = {
  name: "",
  phone: "",
  brands: "",
};

export default function FilmDealerInventory() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("stock");
  const [priceType, setPriceType] = useState("");
  const [dealerId, setDealerId] = useState("");
  const [dealer, setDealer] = useState(emptyDealer);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [newProduct, setNewProduct] = useState(emptyProduct);
  const [registering, setRegistering] = useState(false);
  const [price, setPrice] = useState("");
  const [editingProduct, setEditingProduct] = useState(false);
  const [editingSource, setEditingSource] = useState(false);

  const lengthInputs = useRef([]);
  const focusIndex = useRef(null);

  const [lengths, setLengths] = useState([""]);
  const [receiveReview, setReceiveReview] = useState(false);
  const [receiptPending, setReceiptPending] = useState(false);
  const receipt = useRef(null);

  const [location, setLocation] = useState("창고");
  const [memo, setMemo] = useState("");
  const [showDispatched, setShowDispatched] = useState(false);
  const [filter, setFilter] = useState("available");
  const [stockQuery, setStockQuery] = useState("");
  const [stockBrand, setStockBrand] = useState("");
  const [stockPage, setStockPage] = useState(1);
  const [returnId, setReturnId] = useState("");
  const [credit, setCredit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const gate = useRef(false);
  const epoch = useRef(0);
  const searchEpoch = useRef(0);
  const mounted = useRef(false);
  const retryConnection = useRef(null);
  const pending = useRef(null);

  const [draftKey, setDraftKey] = useState("");
  const [draftWarning, setDraftWarning] = useState("");

  const userRef = useRef(undefined);
  const keyRef = useRef("");
  const draftRef = useRef(null);

  useLayoutEffect(() => {
    if (
      focusIndex.current !== null &&
      tab === "receive" &&
      selected &&
      !editingProduct
    ) {
      const input = lengthInputs.current[focusIndex.current];

      if (input) {
        input.focus();
        focusIndex.current = null;
      }
    }
  }, [lengths, selected, editingProduct, tab]);

  function persistDraft() {
    if (!keyRef.current || !draftRef.current) return;

    try {
      sessionStorage.setItem(
        keyRef.current,
        JSON.stringify({
          ...draftRef.current,
          receipt: receipt.current,
          pending: pending.current,
        })
      );
    } catch {
      setDraftWarning(
        "이 브라우저에서 임시저장이 차단되었습니다. 화면을 이동하기 전에 입고를 저장해주세요."
      );
    }
  }

  useLayoutEffect(() => {
    draftRef.current = {
      tab,
      priceType,
      dealerId,
      dealer,
      selected,
      query,
      price,
      lengths,
      location,
      memo,
      filter,
      stockQuery,
      returnId,
      credit,
      newProduct,
      registering,
    };

    if (draftKey) persistDraft();
  }, [
    draftKey,
    tab,
    priceType,
    dealerId,
    dealer,
    selected,
    query,
    price,
    lengths,
    location,
    memo,
    filter,
    stockQuery,
    returnId,
    credit,
    receiptPending,
    newProduct,
    registering,
  ]);

  const needsPrices = tab === "receive" || tab === "dealers";
  const hasPrices = Array.isArray(data?.prices);

  async function refresh(view = needsPrices ? "details" : "stock") {
    const version = ++epoch.current;

    try {
      setError("");
      const result = await reportRequest(`/api/film-dealers?view=${view}`, undefined, {
        signal: AbortSignal.timeout(15000),
      });

      if (mounted.current && epoch.current === version) {
        setData(current => view === "details"
          ? { ...current, dealers: result.dealers, prices: result.prices }
          : { ...current, ...result, prices: current?.prices });
        setError("");
      }
    } catch (e) {
      if (mounted.current && epoch.current === version) {
        setError(e.name === "TimeoutError"
          ? "필름 재고 조회 시간이 초과되었습니다. 새로고침으로 다시 시도해주세요."
          : e.message);
      }
    }
  }

  useEffect(() => {
    if (draftKey && needsPrices && !hasPrices) refresh("details");
  }, [draftKey, needsPrices, hasPrices]);

  useEffect(() => {
    mounted.current = true;

    async function connect(userId) {
      if (!mounted.current || userRef.current === userId) return;

      persistDraft();
      userRef.current = userId;

      const version = ++epoch.current;
      searchEpoch.current++;

      keyRef.current = "";
      setDraftKey("");
      receipt.current = null;
      pending.current = null;

      setReceiptPending(false);
      setData(null);
      setTab("stock");
      setDealerId("");
      setDealer(emptyDealer);
      setSelected(null);
      setQuery("");
      setResults([]);
      setSearched(false);
      setPriceType("");
      setPrice("");
      setLengths([""]);
      setLocation("창고");
      setMemo("");
      setReturnId("");
      setStockBrand("");
      setStockPage(1);
      setCredit("");
      setFilter("available");
      setStockQuery("");
      setMessage("");
      setError("");
      setDraftWarning("");
      setNewProduct(emptyProduct);
      setRegistering(false);

      if (!userId) {
        setError("다시 로그인해주세요.");
        return;
      }

      try {
        const {
          data: membership,
          error: membershipError,
        } = await supabase.rpc("get_my_company");

        if (membershipError) throw membershipError;

        const company = Array.isArray(membership)
          ? membership[0]
          : membership;

        if (
          !company?.company_id ||
          company.role !== "owner" ||
          company.is_active === false
        ) {
          throw Error("활성 관리자 계정의 회사 정보를 확인해주세요.");
        }

        const result = await reportRequest("/api/film-dealers?view=stock", undefined, {
          signal: AbortSignal.timeout(15000),
        });

        if (!mounted.current || version !== epoch.current) return;

        const key =
          `film-inventory-draft:v1:${userId}:${company.company_id}`;

        let draft = null;

        try {
          draft = JSON.parse(sessionStorage.getItem(key) || "null");
        } catch {
          setDraftWarning("이전 임시저장을 읽지 못했습니다.");
        }

        if (draft && typeof draft === "object") {
          setTab(
            ["stock", "receive", "dealers", "history"].includes(draft.tab)
              ? draft.tab
              : "receive"
          );

          setPriceType(
            types[draft.priceType] ? draft.priceType : ""
          );

          const dealerExists = result.dealers.some(
            d => d.id === draft.dealerId
          );

          setDealerId(dealerExists ? draft.dealerId : "");
          setDealer(draft.dealer || emptyDealer);
          setSelected(
            dealerExists ? draft.selected || null : null
          );
          setQuery(draft.query || "");
          setPrice(draft.price || "");

          setLengths(
            Array.isArray(draft.lengths) &&
            draft.lengths.length > 0 &&
            draft.lengths.length <= 50
              ? draft.lengths.map(String)
              : [""]
          );

          setLocation(draft.location ?? "창고");
          setMemo(draft.memo || "");
          setFilter(draft.filter || "available");
          setStockQuery(draft.stockQuery || "");
          setReturnId(draft.returnId || "");
          setCredit(draft.credit || "");
          setNewProduct(draft.newProduct || emptyProduct);
          setRegistering(!!draft.registering);
          setEditingProduct(!!draft.registering);

          pending.current = draft.pending || null;

          if (
            draft.receipt &&
            Array.isArray(draft.receipt.jobs) &&
            draft.receipt.jobs.length <= 50 &&
            Number.isInteger(draft.receipt.index) &&
            draft.receipt.index >= 0 &&
            draft.receipt.index <= draft.receipt.jobs.length
          ) {
            receipt.current = draft.receipt;
            setReceiptPending(true);
            setTab("receive");
            setMessage(
              "진행 중이던 입고가 있습니다. 아래 버튼으로 결과를 확인하고 이어서 저장해주세요."
            );
          } else {
            setMessage("이전에 입력하던 내용을 복원했습니다.");
          }
        }

        keyRef.current = key;
        setDraftKey(key);
        setData(result);
      } catch (e) {
        if (mounted.current && version === epoch.current) {
          setError(e.name === "TimeoutError"
            ? "필름 재고 조회 시간이 초과되었습니다. 새로고침으로 다시 시도해주세요."
            : e.message);
          userRef.current = undefined;
        }
      }
    }

    retryConnection.current = () => supabase.auth.getSession().then(
      ({ data: authData, error: authError }) => {
        if (!mounted.current) return;
        if (authError) setError(authError.message);
        else connect(authData.session?.user?.id || null);
      }
    );

    const { data: auth } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (
          [
            "INITIAL_SESSION",
            "SIGNED_IN",
            "SIGNED_OUT",
            "USER_UPDATED",
          ].includes(event)
        ) {
          const id = session?.user?.id || null;

          setTimeout(() => {
            if (mounted.current) connect(id);
          }, 0);
        }
      }
    );

    retryConnection.current();

    const flush = () => persistDraft();

    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);

    return () => {
      persistDraft();
      mounted.current = false;
      userRef.current = undefined;
      epoch.current++;
      searchEpoch.current++;
      auth.subscription.unsubscribe();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, []);

  const prices = (data?.prices || []).filter(
    p => p.dealer_id === dealerId && p.price_type === priceType
  );

  const savedPrice = prices.find(
    p => p.product_id === selected?.id
  );

  const priceTypeControl = (
    <label>
      3. 방염·비방염
      <select value={priceType} onChange={e => {
        const next = e.target.value;
        setPriceType(next);
        setPrice(String((data?.prices || []).find(p =>
          p.dealer_id === dealerId && p.product_id === selected?.id && p.price_type === next
        )?.unit_price ?? ""));
        focusIndex.current = null;
      }}>
        <option value="">방염 구분 선택</option>
        <option value="non_fire">비방염</option>
        <option value="fire">방염</option>
        {priceType === "unspecified" && <option value="unspecified">기존 단가 · 구분 미지정</option>}
      </select>
    </label>
  );

  const purchases = new Map(
    (data?.purchases || []).map(p => [p.roll_id, p])
  );

  const allRolls = data?.stock?.rolls || [];
  const dispatched = allRolls.filter(r => r.status === "on_site");
  const stored = allRolls.filter(r => r.status === "available");

  const inventoryValue = stored.reduce(
    (sum, r) =>
      sum +
      Number(r.remaining) *
        Number(purchases.get(r.id)?.unit_price || 0),
    0
  );

  const unknown = stored.filter(
    r => !purchases.has(r.id)
  ).length;

  const normalize = value =>
    String(value || "").replace(/\s/g, "").toUpperCase();

  const q = normalize(stockQuery);

  const brands = [
    ...new Set(allRolls.map(r => brandLabel(r.brand))),
  ].sort((a, b) => a.localeCompare(b, "ko"));

  const rolls = allRolls.filter(
    r =>
      (filter === "all" || r.status === filter) &&
      (!stockBrand || brandLabel(r.brand) === stockBrand) &&
      normalize(
        `${r.brand} ${brandLabel(r.brand)} ${r.product_code} ` +
        `${r.supplier} ${r.location} ` +
        `${r.site_name || ""} ` +
        `${purchases.get(r.id)?.product_name || ""} ${(purchases.get(r.id)?.aliases||[]).join(" ")}`
      ).includes(q)
  );

  const grouped = new Map();

  rolls.forEach(r => {
    const purchase = purchases.get(r.id);
    const kind = purchase?.price_type || "unspecified";
    const key = JSON.stringify([
      r.brand,
      normalize(r.product_code),
      kind,
      r.status,
    ]);

    if (!grouped.has(key)) {
      grouped.set(key, {
        key,
        brand: r.brand,
        code: r.product_code,
        name: purchase?.product_name || "",
        kind,
        status: r.status,
        metres: 0,
        rolls: [],
      });
    }

    const group = grouped.get(key);
    group.metres += Number(r.remaining);
    group.rolls.push(r);
  });

  const groups = [...grouped.values()].sort(
    (a, b) =>
      brandLabel(a.brand).localeCompare(
        brandLabel(b.brand),
        "ko"
      ) ||
      String(a.code).localeCompare(
        String(b.code),
        "ko",
        { numeric: true }
      ) ||
      a.key.localeCompare(b.key)
  );

  const pageCount = Math.max(1, Math.ceil(groups.length / 5));
  const currentPage = Math.min(stockPage, pageCount);
  const pageGroups = groups.slice(
    (currentPage - 1) * 5,
    currentPage * 5
  );

  const filteredStored = rolls.filter(
    r => r.status === "available"
  );

  function chooseDealer(value) {
    setRegistering(false);
    searchEpoch.current++;
    setDealerId(value);
    setPriceType("");
    setEditingSource(false);
    setSelected(null);
    setQuery("");
    setResults([]);
    setSearched(false);
    setPrice("");
  }

  function chooseProduct(p, registeredType = "") {
    const queryInfo = filmCodeInfo("", query);
    const productInfo = filmCodeInfo(p.brand, p.product_code);
    const nextType = registeredType || (queryInfo.priceType !== "unknown" && receiptMatchesProduct({ brand: queryInfo.brand, code: query }, p)
      ? queryInfo.priceType
      : productInfo.priceType !== "unknown" ? productInfo.priceType : "");
    setPriceType(nextType);
    setRegistering(false);
    searchEpoch.current++;
    setResults([]);
    setSearched(false);
    setEditingProduct(false);
    setEditingSource(false);
    focusIndex.current = null;
    setSelected(p);
    setPrice(
      String(
        (data?.prices || []).find(x => x.product_id === p.id && x.dealer_id === dealerId && x.price_type === nextType)?.unit_price ?? ""
      )
    );
  }

  async function search() {
    const version = ++searchEpoch.current;
    const authVersion = epoch.current;

    setError("");
    setSearched(false);

    try {
      const result = await reportRequest("/api/film-dealers", {
        action: "search",
        query: receiptSearchCode(query),
      });

      if (
        mounted.current &&
        searchEpoch.current === version &&
        epoch.current === authVersion
      ) {
        setResults((result.products || []).filter(product => matchesFilmSearch(product, query)));
        setSearched(true);
      }
    } catch (e) {
      if (
        mounted.current &&
        searchEpoch.current === version &&
        epoch.current === authVersion
      ) {
        setError(e.message);
      }
    }
  }

  async function save(action, fields) {
    if (gate.current) return;

    const body = { action, ...fields };
    const signature = JSON.stringify(body);

    if (pending.current?.signature !== signature) {
      pending.current = {
        signature,
        id: crypto.randomUUID(),
      };
    }

    persistDraft();
    gate.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    const version = ++epoch.current;

    try {
      const result = await reportRequest("/api/film-dealers", {
        ...body,
        requestId: pending.current.id,
      });

      if (!mounted.current || version !== epoch.current) return;

      setData(result);
      pending.current = null;
      persistDraft();
      setMessage("저장되었습니다.");

      if (
        action === "register_product" &&
        result.registeredProduct
      ) {
        chooseProduct(result.registeredProduct, priceType);
        setNewProduct(emptyProduct);

        setPrice(
          String(
            result.prices.find(
              p =>
                p.product_id === result.registeredProduct.id &&
                p.dealer_id === dealerId &&
                p.price_type === priceType
            )?.unit_price ?? ""
          )
        );

        setMessage(
          "제품과 공급가를 저장했습니다. 입고할 롤 길이를 입력해주세요."
        );
        setTab("receive");
      }

      if (action === "dealer") setDealer(emptyDealer);

      if (action === "receive") {
        setMemo("");
        setTab("stock");
      }

      if (action === "supplier_return") setReturnId("");
    } catch (e) {
      if (mounted.current && version === epoch.current) {
        setError(e.message);
      }
    } finally {
      gate.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const totalLength = lengths.reduce(
    (sum, value) => sum + (Number(value) || 0),
    0
  );

  const lengthsValid =
    lengths.length > 0 &&
    lengths.length <= 50 &&
    lengths.every(
      value => valid(value, 1000000) && Number(value) > 0
    );

  useEffect(() => { setReceiveReview(false); }, [dealerId, selected?.id, priceType, lengths, location, memo, savedPrice?.revision]);

  async function receiveRolls() {
    if (gate.current) return;

    if (!receipt.current) {
      if (!savedPrice || !selected || !lengthsValid) return;

      if (!receiveReview) return;

      receipt.current = {
        index: 0,
        jobs: lengths.map(length => ({
          action: "receive",
          requestId: crypto.randomUUID(),
          dealerId,
          productId: selected.id,
          priceType,
          priceRevision: savedPrice.revision,
          length,
          count: 1,
          location,
          memo,
        })),
      };
    }

    persistDraft();

    const batch = receipt.current;
    gate.current = true;
    setBusy(true);
    setReceiptPending(true);
    setError("");

    const version = ++epoch.current;

    try {
      while (batch.index < batch.jobs.length) {
        if (!mounted.current || version !== epoch.current) return;

        const result = await reportRequest(
          "/api/film-dealers",
          batch.jobs[batch.index]
        );

        if (!mounted.current || version !== epoch.current) return;

        batch.index++;
        persistDraft();
        setData(result);
        setMessage(
          `${batch.jobs.length}롤 중 ${batch.index}롤 입고 확인`
        );
      }

      receipt.current = null;
      draftRef.current = {
        ...draftRef.current,
        lengths: [""],
        memo: "",
      };
      persistDraft();

      setReceiptPending(false);
      setLengths([""]);
      setReceiveReview(false);
      setMemo("");
      setMessage(
        `${batch.jobs.length}롤 입고가 완료되었습니다. 다음 롤을 입력할 수 있습니다.`
      );
    } catch (e) {
      if (mounted.current && version === epoch.current) {
        setError(
          `${batch.index}롤까지 입고 확인했습니다. ${e.message} ` +
          "아래 버튼으로 나머지 입고를 다시 확인해주세요."
        );
      }
    } finally {
      gate.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const returnRoll = allRolls.find(r => r.id === returnId);
  const returnPurchase = purchases.get(returnId);

  return (
    <section className="inventory">
      <header>
        <h1>필름 재고</h1>
        <button
          disabled={busy || receiptPending}
          onClick={() => draftKey ? refresh() : retryConnection.current?.()}
        >
          새로고침
        </button>
      </header>

      <p>
        우리 업체의 대리점·공급가·롤 재고를 관리합니다.
        공급가는 관리자만 확인합니다.
      </p>

      <nav>
        {[
          ["stock", "재고 현황"],
          ["history", "입출고 이력"],
          ["receive", "입고 등록"],
          ["dealers", "대리점 관리"],
        ].map(([key, title]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            disabled={!draftKey || busy || receiptPending}
            onClick={() => {
              setTab(key);
              setReturnId("");
            }}
          >
            {title}
          </button>
        ))}
      </nav>

      {error && <p role="alert" className="error">{error}</p>}
      {message && (
        <p role="status" className="success">{message}</p>
      )}

      {draftKey && (
        <p>입력 내용은 이 브라우저 탭에 자동 임시저장됩니다.</p>
      )}

      {draftWarning && (
        <p role="alert" className="error">{draftWarning}</p>
      )}

      {(!data || (needsPrices && !hasPrices)) && !error && <p>불러오는 중…</p>}

      {data && (!needsPrices || hasPrices) && (
        <fieldset disabled={busy || receiptPending}>
          {tab === "dealers" && (
            <article>
              <h2>
                {dealer.dealerId ? "대리점 수정" : "대리점 등록"}
              </h2>

              {[
                ["name", "대리점 이름"],
                ["phone", "연락처"],
                ["brands", "취급 브랜드 (예: 영림, 현대보닥)"],
              ].map(([key, title]) => (
                <label key={key}>
                  {title}
                  <input
                    value={dealer[key]}
                    maxLength={key === "brands" ? 200 : 100}
                    onChange={e =>
                      setDealer(d => ({
                        ...d,
                        [key]: e.target.value,
                      }))
                    }
                  />
                </label>
              ))}

              <button
                disabled={!dealer.name.trim()}
                onClick={() => save("dealer", dealer)}
              >
                대리점 저장
              </button>

              {dealer.dealerId && (
                <button onClick={() => setDealer(emptyDealer)}>
                  수정 취소
                </button>
              )}

              {data.dealers.map(d => (
                <p key={d.id}>
                  <strong>{d.name}</strong>
                  {" · "}{d.phone || "연락처 미등록"}
                  {" · "}{d.brands}
                  <button
                    onClick={() => {
                      setDealer({
                        dealerId: d.id,
                        revision: d.revision,
                        name: d.name,
                        phone: d.phone,
                        brands: d.brands,
                      });
                      chooseDealer(d.id);
                    }}
                  >
                    수정
                  </button>
                </p>
              ))}
            </article>
          )}

          {(tab === "receive" || tab === "dealers") && (
            <article>
              <h2>
                {tab === "receive"
                  ? "필름 입고"
                  : "대리점 제품별 공급가"}
              </h2>

              {dealerId && !editingSource ? (
                <div className="source-summary">
                  <strong>
                    {data.dealers.find(d => d.id === dealerId)?.name}

                  </strong>
                  <button onClick={() => setEditingSource(true)}>
                    변경
                  </button>
                </div>
              ) : (
                <div className="source-fields">
                  <label>
                    1. 대리점
                    <select
                      value={dealerId}
                      onChange={e => chooseDealer(e.target.value)}
                    >
                      <option value="">선택</option>
                      {data.dealers.map(d => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>



                  {editingSource && (
                    <button onClick={() => setEditingSource(false)}>
                      확인
                    </button>
                  )}
                </div>
              )}

              {!data.dealers.length && (
                <p>대리점 관리에서 대리점을 먼저 등록해주세요.</p>
              )}

              {dealerId && (
                <>
                  {tab === "dealers" && <DealerPriceImport key={dealerId} dealerId={dealerId} onSaved={refresh} />}
                  {(!selected || editingProduct) && (
                    <div className="search-box">
                      <label>
                        2. 필름 넘버 또는 제품명
                        <input
                          value={query}
                          maxLength={80}
                          placeholder="예: GS115, FS115, ES89, RS89"
                          onChange={e => {
                            searchEpoch.current++;
                            setQuery(e.target.value);
                            const info = filmCodeInfo("", e.target.value);
                            if (info.priceType !== "unknown") setPriceType(info.priceType);
                            setResults([]);
                            setSearched(false);
                          }}
                        />
                      </label>

                      {query.trim() && (
                        <>
                          <div className="products">
                            {(() => {
                              const candidates = new Map();

                              (data.prices || []).filter(p => p.dealer_id === dealerId && matchesFilmSearch(p, query)).forEach(p => {
                                candidates.set(p.product_id, {
                                  ...p,
                                  id: p.product_id,
                                });
                              });

                              if (searched) {
                                results.forEach(p => {
                                  if (!candidates.has(p.id)) {
                                    candidates.set(p.id, p);
                                  }
                                });
                              }

                              const list = [...candidates.values()];

                              return (
                                <>
                                  {list.slice(0, 20).map(p => (
                                    <button
                                      key={p.id}
                                      disabled={p.is_active === false}
                                      onClick={() => chooseProduct(p)}
                                    >
                                      <FilmThumbnail
                                        material={{
                                          ...p,
                                          film_product_id: p.id,
                                        }}
                                        size={36}
                                      />
                                      <span>
                                        <strong>
                                          {p.brand} / {p.product_code}
                                        </strong>
                                        <small>
                                          {p.product_name}
                                          {" · 제품 선택 후 방염 구분·단가 확인"}
                                        </small>
                                      </span>
                                    </button>
                                  ))}

                                  {!list.length && (
                                    <p>
                                      {searched
                                        ? "일치하는 제품이 없습니다."
                                        : "등록 제품에 없습니다. 전체 검색을 이용해주세요."}
                                    </p>
                                  )}

                                  {list.length > 20 && (
                                    <small>
                                      20개까지 표시합니다.
                                      제품번호를 더 입력해주세요.
                                    </small>
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          <button onClick={search}>
                            전체 제품에서 더 찾기
                          </button>
                        </>
                      )}

                      <button
                        onClick={() => {
                          setRegistering(true);
                          setNewProduct(p => ({
                            ...p,
                            productCode: filmCodeInfo("", query).baseCode,
                            brand: inferFilmBrand(query) || p.brand,
                          }));
                        }}
                      >
                        ＋ 새 제품·가격 등록
                      </button>

                      {registering && (
                        <GuidedForm className="selected" titles={["새 필름 정보", "방염 구분·공급가"]} busy={busy || receiptPending} validateStep={index=>index===0&&(!newProduct.brand.trim()||!newProduct.productCode.trim())?"브랜드와 제품번호를 입력해주세요.":index===1&&(!priceType||!valid(newProduct.unitPrice,10000000))?"방염 구분과 공급가를 확인해주세요.":""} onSubmit={event=>{event.preventDefault();save("register_product",{...newProduct,dealerId,priceType});}}>
                          <h3>새 제품·대리점 공급가</h3>
                          <p>
                            {data.dealers.find(
                              d => d.id === dealerId
                            )?.name}
                            {" · "}{types[priceType]} · 1m 기준
                          </p>
                          <p>
                            같은 브랜드·제품번호가 있으면 기존 제품을
                            사용합니다. 이미 등록된 공급가는 덮어쓰지
                            않습니다.
                          </p>

                          <p>현대·현대&C는 현대보닥, 영림필름·영림 인테리어필름은 영림으로 저장됩니다.</p>
                          <InputStep index={0}>{[
                            ["brand", "브랜드", 100],
                            ["productCode", "제품번호", 80],
                            ["productName", "제품명 / 색상 (선택)", 200],
                          ].map(([key, title, max]) => (
                            <label key={key}>
                              {title}
                              <input
                                maxLength={max}
                                value={newProduct[key]}
                                onBlur={key === "brand" ? () => setNewProduct(p => ({...p,brand:normalizeFilmBrand(p.brand)})) : undefined}
                                onChange={e =>
                                  setNewProduct(p => ({
                                    ...p,
                                    [key]: e.target.value,
                                  }))
                                }
                              />
                            </label>
                          ))}

                          </InputStep><InputStep index={1}>{priceTypeControl}
                          <label>
                            1m당 입고 단가 (원)
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              max="10000000"
                              step="any"
                              value={newProduct.unitPrice}
                              onChange={e =>
                                setNewProduct(p => ({
                                  ...p,
                                  unitPrice: e.target.value,
                                }))
                              }
                            />
                          </label>

                          </InputStep>{error && (
                            <p role="alert" className="error">
                              {error}
                            </p>
                          )}

                          <InputFinal><button type="submit"
                            disabled={
                              !priceType ||
                              !newProduct.brand.trim() ||
                              !newProduct.productCode.trim() ||
                              !valid(newProduct.unitPrice, 10000000)
                            }

                          >
                            {busy ? "저장 중…" : "등록하고 선택"}
                          </button></InputFinal>

                          <button type="button" onClick={() => setRegistering(false)}>
                            등록 취소
                          </button>
                        </GuidedForm>
                      )}

                      {selected && (
                        <button
                          onClick={() => {
                            setEditingProduct(false);
                            setRegistering(false);
                          }}
                        >
                          제품 변경 취소
                        </button>
                      )}
                    </div>
                  )}

                  {selected && !editingProduct && (
                    <>
                      <div className="product-summary">
                        <FilmThumbnail
                          material={{
                            ...selected,
                            film_product_id: selected.id,
                          }}
                          size={42}
                        />
                        <div>
                          <strong>
                            {selected.brand} / {selected.product_code}
                          </strong>
                          <small>{selected.product_name}</small>
                          <small>
                            {savedPrice
                              ? `${money(savedPrice.unit_price)}원/m`
                              : "공급가 미등록"}
                          </small>
                        </div>
                        <button
                          onClick={() => {
                            setEditingProduct(true);
                            setQuery("");
                            setResults([]);
                            setSearched(false);
                          }}
                        >
                          제품 변경
                        </button>
                      </div>

                      {priceTypeControl}

                      {tab === "dealers" ? (
                        <>
                          <label>
                            1m당 공급가 (원)
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={price}
                              onChange={e => setPrice(e.target.value)}
                            />
                          </label>
                          <button
                            disabled={!priceType || !valid(price, 10000000)}
                            onClick={() =>
                              save("price", {
                                dealerId,
                                productId: selected.id,
                                priceType,
                                unitPrice: price,
                                priceRevision: savedPrice?.revision || 0,
                              })
                            }
                          >
                            제품·공급가 저장
                          </button>
                        </>
                      ) : !priceType ? (
                        <p>방염 또는 비방염을 선택하면 단가와 롤 길이 입력란이 표시됩니다.</p>
                      ) : savedPrice ? (
                        <>
                          <h3>4. 롤 길이 입력</h3>
                          {lengths.map((value, index) => (
                            <div className="roll-row" key={index}>
                              <label htmlFor={`roll-length-${index}`}>
                                {index + 1}번 롤
                              </label>
                              <input
                                id={`roll-length-${index}`}
                                ref={node => {
                                  lengthInputs.current[index] = node;
                                }}
                                type="number"
                                inputMode="decimal"
                                min="0.001"
                                step="any"
                                placeholder="길이"
                                value={value}
                                onChange={e =>
                                  setLengths(rows =>
                                    rows.map((old, i) =>
                                      i === index ? e.target.value : old
                                    )
                                  )
                                }
                              />
                              <span>m</span>
                              <button
                                aria-label={`${index + 1}번 롤 삭제`}
                                disabled={lengths.length === 1}
                                onClick={() =>
                                  setLengths(rows =>
                                    rows.filter((_, i) => i !== index)
                                  )
                                }
                              >
                                삭제
                              </button>
                            </div>
                          ))}

                          <button
                            className="add-roll"
                            disabled={lengths.length >= 50}
                            onClick={() => {
                              focusIndex.current = lengths.length;
                              setLengths(rows => [...rows, ""]);
                            }}
                          >
                            ＋ 롤 추가
                          </button>

                          <details className="extra">
                            <summary>
                              추가 정보 · {location || "보관 위치"}
                              {memo ? " · 메모 있음" : ""}
                            </summary>
                            <label>
                              보관 위치
                              <input
                                value={location}
                                maxLength={100}
                                onChange={e => setLocation(e.target.value)}
                              />
                            </label>
                            <label>
                              메모
                              <input
                                value={memo}
                                maxLength={1000}
                                placeholder="기존 보유분이면 시작 재고"
                                onChange={e => setMemo(e.target.value)}
                              />
                            </label>
                          </details>
                        </>
                      ) : (
                        <p>
                          공급가를 먼저 등록해주세요.
                          <button onClick={() => setTab("dealers")}>
                            공급가 등록하기
                          </button>
                        </p>
                      )}
                    </>
                  )}
                </>
              )}
            </article>
          )}

          {tab === "history" && <StockMovementHistory />}

          {tab === "stock" && (
            <>
              <article className="stock-overview">
                <div className="stock-stats">
                  <div>
                    <small>전체 창고 재고</small>
                    <strong>
                      {number(
                        stored.reduce(
                          (s, r) => s + Number(r.remaining),
                          0
                        )
                      )}m
                    </strong>
                    <span>{stored.length}롤 보관 중</span>
                  </div>
                  <button type="button" className="stock-dispatched-toggle"
                    aria-expanded={showDispatched} aria-controls="dispatched-stock-list"
                    onClick={() => setShowDispatched(value => !value)}>
                    <small>현장 반출 중</small>
                    <strong>{dispatched.length}롤</strong>
                    <span>{showDispatched ? "반출 현장 접기 ▴" : "반출 현장 보기 ›"}</span>
                  </button>
                </div>

                {showDispatched && (
                  <section id="dispatched-stock-list" className="dispatched-stock-list" aria-label="반출 중인 현장 재고">
                    <h3>반출 중인 현장 · {dispatched.length}롤</h3>
                    <p>반납 시 실제 잔량이 확정됩니다.</p>
                    {dispatched.length ? dispatched.map(roll => (
                      <div className="dispatched-stock-item" key={roll.id}>
                        <strong>{roll.site_name || "현장명 확인 필요"}</strong>
                        <span>{roll.brand} · {roll.product_code}</span>
                        <small>롤 번호: {roll.label || "미등록"} · 반출 기록 {number(roll.remaining)}m</small>
                      </div>
                    )) : <p>현재 현장에 반출 중인 재고가 없습니다.</p>}
                  </section>
                )}

                <details>
                  <summary>
                    재고금액 확인 · {money(inventoryValue)}원
                  </summary>
                  <p>단가가 등록된 창고 재고 기준입니다.</p>
                  {!!unknown && (
                    <p>
                      입고단가 미등록 {unknown}롤은 금액에서 제외됩니다.
                    </p>
                  )}
                </details>
              </article>

              <article className="stock-controls">
                <label>
                  재고 검색
                  <input
                    type="search"
                    value={stockQuery}
                    placeholder="제품번호 · 제품명 · 대리점 · 위치"
                    onChange={e => {
                      setStockQuery(e.target.value);
                      setStockPage(1);
                      setReturnId("");
                    }}
                  />
                </label>

                <div
                  className="brand-menu"
                  role="group"
                  aria-label="브랜드 선택"
                >
                  {["", ...brands].map(brand => (
                    <button
                      type="button"
                      key={brand}
                      aria-pressed={stockBrand === brand}
                      onClick={() => {
                        setStockBrand(brand);
                        setStockPage(1);
                        setReturnId("");
                      }}
                    >
                      {brand || "전체 브랜드"}
                    </button>
                  ))}
                </div>

                <label>
                  재고 상태
                  <select
                    value={filter}
                    onChange={e => {
                      setFilter(e.target.value);
                      setStockPage(1);
                      setReturnId("");
                    }}
                  >
                    <option value="all">전체 상태</option>
                    {Object.entries(statuses).map(([key, title]) => (
                      <option key={key} value={key}>
                        {title}
                      </option>
                    ))}
                  </select>
                </label>

                <p className="stock-result" role="status">
                  검색 결과 {groups.length}개 품목 · {rolls.length}롤
                  <br />
                  창고 보관분{" "}
                  {number(
                    filteredStored.reduce(
                      (sum, r) => sum + Number(r.remaining),
                      0
                    )
                  )}m
                </p>

                {(stockQuery || stockBrand || filter !== "available") && (
                  <button
                    type="button"
                    onClick={() => {
                      setStockQuery("");
                      setStockBrand("");
                      setFilter("available");
                      setStockPage(1);
                      setReturnId("");
                    }}
                  >
                    검색 초기화
                  </button>
                )}
              </article>

              {!groups.length && (
                <p>
                  조건에 맞는 재고가 없습니다.
                  브랜드나 검색어를 변경해주세요.
                </p>
              )}

              {pageGroups.map(g => (
                <details className="stock-group" key={g.key}>
                  <summary className="stock-group-summary">
                    <div>
                      <small>
                        {brandLabel(g.brand)}
                        {" · "}{types[g.kind] || "구분 미지정"}
                      </small>
                      <strong>
                        {g.code || "제품번호 미등록"}
                      </strong>
                      {g.name && <span>{g.name}</span>}
                      <small>
                        {statuses[g.status] || g.status}
                        {" · "}{g.rolls.length}롤
                      </small>
                    </div>

                    <div className="stock-length">
                      <strong>{number(g.metres)}m</strong>
                      <small>
                        {g.status === "on_site"
                          ? "반출 당시 길이"
                          : g.status === "supplier_returned"
                            ? "대리점 반납 길이"
                            : "기록된 잔량"}
                      </small>
                      <span>롤 상세 ▾</span>
                    </div>
                  </summary>

                  {g.rolls.map(r => {
                    const p = purchases.get(r.id);

                    return (
                      <article key={r.id}>
                        <header>
                          <FilmThumbnail
                            material={{
                              ...r,
                              film_product_id: p?.product_id,
                            }}
                            size={60}
                          />
                          <h2>
                            {r.brand} / {r.product_code}
                          </h2>
                          <strong>{r.remaining}m</strong>
                        </header>

                        <p>
                          {p?.product_name} · {statuses[r.status]}
                        </p>

                        <small>롤 번호: {r.label}</small>

                        <p>
                          입고처 {r.supplier} ·{" "}
                          {r.status === "on_site"
                            ? r.site_name || "현장"
                            : r.location}
                        </p>

                        {p ? (
                          <p>
                            {types[p.price_type] || "구분 미지정"}
                            {" · "}입고단가 {money(p.unit_price)}원/m
                            {r.status === "available" &&
                              ` · 잔량금액 ${money(
                                Number(r.remaining) *
                                Number(p.unit_price)
                              )}원`}
                            {r.status === "supplier_returned" &&
                              ` · 반납 정산 ${
                                p.return_credit == null
                                  ? "미입력"
                                  : `${money(p.return_credit)}원`
                              }`}
                          </p>
                        ) : (
                          <p>기존 재고 · 입고단가 미등록</p>
                        )}

                        <RollMovementHistory key={`${r.id}:${r.revision || r.remaining}:${r.status}`} rollId={r.id} />

                        {r.status === "available" && (
                          <button
                            onClick={() => {
                              setReturnId(r.id);
                              setCredit(
                                p
                                  ? String(
                                      Number(r.remaining) *
                                      Number(p.unit_price)
                                    )
                                  : ""
                              );
                            }}
                          >
                            남은 롤 전체를 대리점에 반납
                          </button>
                        )}

                        {returnId === r.id && returnRoll && (
                          <div className="selected">
                            <p>
                              {r.supplier}에 {r.remaining}m 롤 전체 반납
                            </p>

                            {returnPurchase && (
                              <label>
                                반납 정산금액
                                (원, 수정 가능·공란이면 미확정)
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={credit}
                                  onChange={e => setCredit(e.target.value)}
                                />
                              </label>
                            )}

                            <button
                              disabled={
                                credit !== "" &&
                                !valid(credit, 1000000000000)
                              }
                              onClick={() => {
                                if (
                                  confirm("남은 롤 전체를 반납 처리할까요?")
                                ) {
                                  save("supplier_return", {
                                    rollId: r.id,
                                    revision: r.revision,
                                    credit,
                                  });
                                }
                              }}
                            >
                              반납 확정
                            </button>
                            <button onClick={() => setReturnId("")}>
                              취소
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </details>
              ))}

              {groups.length > 0 && (
                <div className="stock-pages">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => {
                      setStockPage(currentPage - 1);
                      setReturnId("");
                    }}
                  >
                    이전
                  </button>
                  <span>
                    {currentPage} / {pageCount} · 5개씩 보기
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= pageCount}
                    onClick={() => {
                      setStockPage(currentPage + 1);
                      setReturnId("");
                    }}
                  >
                    다음
                  </button>
                </div>
              )}

              <details>
                <summary>최근 입출고 이력 (최대 100건)</summary>
                {data.stock.events.map(e => (
                  <p key={e.id}>
                    {new Date(e.created_at).toLocaleString(
                      "ko-KR",
                      { timeZone: "Asia/Seoul" }
                    )}
                    {" · "}{e.product_code}
                    {" · "}{actions[e.action]}
                    {" · "}{e.after_qty}m
                    {" · "}{e.memo || ""}
                  </p>
                ))}
              </details>
            </>
          )}
        </fieldset>
      )}

      {data && hasPrices &&
        tab === "receive" &&
        selected &&
        savedPrice &&
        !editingProduct &&
        !receiptPending && (
          <div className={receiveReview ? "receive-review" : "save-bar"}>
            {receiveReview && <><h3>입고 물량이 맞습니까?</h3><p>{data.dealers.find(d=>d.id===dealerId)?.name} · {selected.brand} {selected.product_code} · {types[priceType]}</p><p>{lengths.map((length,index)=>`${index+1}번 롤 ${number(length)}m`).join(" / ")}</p><p>보관 위치: {location || "미입력"} · 메모: {memo || "없음"}</p></>}
            <div>
              <strong>
                총 {lengths.length}롤 · {number(totalLength)}m
              </strong>
              <small>
                {money(
                  totalLength * Number(savedPrice.unit_price)
                )}원
              </small>
              {receiveReview && <button type="button" disabled={busy} onClick={()=>setReceiveReview(false)}>아니오 · 수정</button>}
          </div>
            <button
              disabled={busy || !lengthsValid}
              onClick={()=>receiveReview?receiveRolls():setReceiveReview(true)}
            >
              {busy ? "저장 중…" : receiveReview ? "예 · 입고 저장" : "입고 내용 확인"}
            </button>
          </div>
        )}

      {receiptPending && (
        <p role="status">
          입고가 진행 중이거나 결과 확인이 필요합니다.
          이 화면에서 이어서 처리해주세요.
          <button disabled={busy} onClick={receiveRolls}>
            {busy ? "입고 처리 중…" : "남은 입고 확인 · 다시 시도"}
          </button>
        </p>
      )}

      <style jsx>{`
        .receive-review { padding: 18px; margin: 16px 0; border: 1px solid #bfdbfe; border-radius: 16px; background: #eff6ff; overflow-wrap: anywhere; }
        .stock-stats {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }
        .stock-stats > div,
        .stock-stats > .stock-dispatched-toggle {
          padding: 14px;
          background: #f1f5f9;
          border-radius: 12px;
        }
        .stock-dispatched-toggle { width: 100%; border: 0; text-align: left; color: inherit; font: inherit; cursor: pointer; }
        .stock-dispatched-toggle:focus-visible { outline: 2px solid #2563eb; outline-offset: 3px; }
        .stock-dispatched-toggle[aria-expanded="true"] { box-shadow: inset 0 0 0 2px #94a3b8; }
        .dispatched-stock-list { margin-top: 16px; }
        .dispatched-stock-list h3 { font-size: 17px; }
        .dispatched-stock-list > p { font-size: 13px; color: #64748b; }
        .dispatched-stock-item { display: grid; gap: 7px; padding: 14px 0; border-top: 1px solid #e2e8f0; overflow-wrap: anywhere; }
        .dispatched-stock-item span { font-size: 14px; }
        .stock-stats strong {
          display: block;
          font-size: 25px;
          margin: 8px 0;
        }
        .stock-stats span {
          font-size: 12px;
        }
        .stock-overview small,
        .stock-group small {
          display: block;
          color: #64748b;
          font-size: 12px;
        }
        .stock-overview details {
          margin-top: 16px;
        }
        .stock-controls label:first-child {
          margin-top: 0;
        }
        .brand-menu {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .brand-menu button {
          margin: 0;
          font-size: 13px;
        }
        .stock-result {
          background: #edf5ff;
          padding: 12px;
          border-radius: 10px;
        }
        .stock-group {
          border: 1px solid #dfd4c4;
          border-radius: 16px;
          background: #fffdfa;
          margin: 12px 0;
          overflow: hidden;
        }
        .stock-group-summary {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding: 18px;
          list-style: none;
        }
        .stock-group-summary::-webkit-details-marker {
          display: none;
        }
        .stock-group-summary > div {
          min-width: 0;
        }
        .stock-group-summary strong {
          display: block;
          font-size: 22px;
          margin: 5px 0;
        }
        .stock-group-summary span {
          display: block;
          font-size: 12px;
          font-weight: 400;
        }
        .stock-length {
          text-align: right;
          flex-shrink: 0;
        }
        .stock-length strong {
          color: #166534;
        }
        .stock-group[open] > .stock-group-summary {
          background: #edf5ff;
          border-bottom: 1px solid #dfd4c4;
        }
        .stock-group article {
          margin: 10px;
          padding: 14px;
        }
        .stock-pages {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 8px;
          font-size: 13px;
        }
        .inventory {
          padding-bottom: 120px;
          color: #243648;
          margin-top: 20px;
          overflow-wrap: anywhere;
        }
        header,
        nav {
          display: flex;
          align-items: center;
          gap: 10px;
          justify-content: space-between;
        }
        nav {
          justify-content: flex-start;
          flex-wrap: wrap;
        }
        h1 {
          font-size: 25px;
        }
        h2 {
          font-size: 18px;
        }
        p {
          font-size: 14px;
          line-height: 1.7;
        }
        fieldset {
          border: 0;
          padding: 0;
          min-width: 0;
        }
        article {
          background: #fffdfa;
          border: 1px solid #dfd4c4;
          border-radius: 18px;
          padding: 18px;
          margin: 16px 0;
        }
        label {
          display: block;
          font-size: 14px;
          margin: 12px 0;
        }
        input,
        select {
          display: block;
          box-sizing: border-box;
          width: 100%;
          padding: 12px;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          font-size: 16px;
          background: white;
          margin-top: 6px;
        }
        button {
          cursor: pointer;
          padding: 11px;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          background: #edf5ff;
          color: #243648;
          font-weight: 700;
          margin: 4px;
        }
        button[aria-pressed=true] {
          background: #243648;
          color: white;
        }
        button:disabled {
          opacity: .5;
          cursor: default;
        }
        .products {
          max-height: 320px;
          overflow: auto;
        }
        .products button {
          display: flex;
          align-items: center;
          gap: 8px;
          width: calc(100% - 8px);
          text-align: left;
        }
        .selected {
          padding: 14px;
          background: #f3f6f9;
          border-radius: 12px;
          margin-top: 14px;
        }
        .grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }
        .error {
          color: #b91c1c;
        }
        .success {
          color: #166534;
        }
        small {
          font-size: 11px;
        }
        summary {
          cursor: pointer;
          font-weight: 700;
        }
        .source-summary,
        .product-summary {
          display: flex;
          align-items: center;
          gap: 8px;
          justify-content: space-between;
          margin: 8px 0 14px;
        }
        .source-summary {
          padding: 8px 10px;
          background: #f5f1e9;
          border-radius: 10px;
          font-size: 14px;
        }
        .source-fields {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .product-summary {
          padding: 10px 0;
          border-bottom: 1px solid #e5e7eb;
        }
        .product-summary > div {
          flex: 1;
          min-width: 0;
        }
        .product-summary strong {
          font-size: 14px;
        }
        .product-summary button {
          white-space: nowrap;
          font-size: 12px;
          padding: 8px;
        }
        .product-summary small,
        .products small,
        .save-bar small {
          display: block;
          font-size: 12px;
          color: #64748b;
          margin-top: 3px;
        }
        .roll-row {
          display: grid;
          grid-template-columns: 58px minmax(0, 1fr) 18px 52px;
          align-items: center;
          gap: 6px;
          margin: 10px 0;
        }
        .roll-row input {
          margin: 0;
        }
        .roll-row label {
          margin: 0;
        }
        .roll-row button {
          padding: 9px 4px;
          margin: 0;
        }
        .add-roll {
          width: 100%;
          margin: 8px 0;
        }
        .extra {
          margin-top: 16px;
          padding-top: 12px;
          border-top: 1px solid #e5e7eb;
        }
        .save-bar {
          position: fixed;
          bottom: 12px;
          left: 12px;
          right: 12px;
          max-width: 660px;
          margin: auto;
          z-index: 30;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 12px 16px;
          padding-bottom: calc(12px + env(safe-area-inset-bottom));
          background: #fffdfa;
          border: 1px solid #dfd4c4;
          border-radius: 16px;
          box-shadow: 0 4px 22px #0002;
        }
        .save-bar button {
          background: #243648;
          color: white;
          min-width: 110px;
        }
        .save-bar strong {
          font-size: 15px;
        }
      `}</style>
    </section>
  );
                  }





