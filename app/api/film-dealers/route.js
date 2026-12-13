import { normalizeFilmBrand } from "../../../lib/filmBrand.mjs";
import { matchingFilmProducts } from "../../../lib/matchingFilmProducts.mjs";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      Vary: "Authorization",
    },
  });

async function handle(request) {
  try {
    const token = request.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/i)?.[1];

    if (!token) {
      return reply({ error: "로그인이 필요합니다." }, 401);
    }

    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const { data, error } = await db.auth.getUser(token);

    if (error || !data.user) {
      return reply({ error: "다시 로그인해주세요." }, 401);
    }

    let body;

    if (request.method === "GET") {
      const view = new URL(request.url).searchParams.get("view");
      body = { action: "get" };
      if (view === "stock" || view === "details") body.inventoryView = view;
    } else {
      const raw = await request.text();

      if (raw.length > 12000) {
        return reply({ error: "입력 내용이 너무 깁니다." }, 400);
      }

      try {
        body = JSON.parse(raw);
      } catch {
        return reply({ error: "입력 형식을 확인해주세요." }, 400);
      }
    }

    if (
      !body ||
      ![
        "get",
        "search",
        "dealer",
        "price",
        "receive",
        "supplier_return",
        "register_product",
      ].includes(body.action)
    ) {
      return reply({ error: "지원하지 않는 요청입니다." }, 400);
    }

    if (typeof body.brand === "string") body.brand = normalizeFilmBrand(body.brand);
    // Reuse the exact catalog row even when its historical brand label differs.
    if (body.action === "register_product") {
      const products = await matchingFilmProducts(db,body.brand,String(body.productCode || "").trim());
      if(products.length>1)return reply({error:"동일 브랜드·제품번호의 기존 제품이 여러 개입니다. 검색 결과에서 사용할 제품을 선택해주세요."},409);
      if(products.length===1){body.brand=products[0].brand;if(products[0].aliases)body.productCode=products[0].product_code;}
    }

    const result =
      body.action === "register_product"
        ? await db.rpc("register_dealer_film", {
            p_user: data.user.id,
            p_body: body,
          })
        : await db.rpc("film_dealers", {
            p_user: data.user.id,
            p_action: body.action,
            p_body: body,
          });

    if (result.error) {
      const code = result.error.code || "";

      if (code === "23505") {
        return reply({ error: "이미 등록된 이름입니다." }, 409);
      }

      if (
        ["42501", "40001", "P0001"].includes(code) ||
        code.startsWith("22")
      ) {
        return reply(
          { error: result.error.message },
          code === "42501" ? 403 : code === "40001" ? 409 : 400
        );
      }

      throw result.error;
    }

    if(body.action === "search"){
      const aliasSearch=await db.rpc("search_film_catalog",{p_query:String(body.query||"").trim()});
      if(aliasSearch.error)throw aliasSearch.error;
      const products=new Map((result.data?.products||[]).map(p=>[p.id,p]));
      for(const p of aliasSearch.data||[])products.set(p.id,{...(products.get(p.id)||{}),...p});
      result.data={...result.data,products:[...products.values()]};
    }
    if(["get","receive","supplier_return"].includes(body.action) && result.data?.purchases?.length){
      const ids=[...new Set(result.data.purchases.map(p=>p.product_id).filter(Boolean))];
      const aliases=new Map();
      for(let offset=0;offset<ids.length;offset+=200){
        const r=await db.from("film_products").select("id,aliases").in("id",ids.slice(offset,offset+200));
        if(r.error)throw r.error;
        for(const p of r.data||[])aliases.set(p.id,p.aliases||[]);
      }
      result.data={...result.data,purchases:result.data.purchases.map(p=>({...p,aliases:aliases.get(p.product_id)||[]}))};
    }
    return reply(result.data);
  } catch (error) {
    console.error("film-dealers", error.code || "request failed");
    if (request.method === "GET" && error.code === "57014") {
      return reply({ error: "필름 재고 조회 시간이 초과되었습니다. 새로고침으로 다시 시도해주세요." }, 504);
    }

    return reply(
      {
        error:
          "처리하지 못했습니다. 대리점 SQL 적용 여부와 연결을 확인해주세요.",
      },
      500
    );
  }
}

export const GET = handle;
export const POST = handle;

