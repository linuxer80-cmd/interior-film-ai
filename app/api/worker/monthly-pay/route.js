import { settlementAmounts, settlementPeriod } from "../../../utils/workerSettlement.mjs";
import { workerReimbursements } from "../../../../lib/workerReimbursements";
import { loadLaborContracts } from '../../../../lib/laborContracts.mjs';
import { createClient } from "@supabase/supabase-js";
import {
  koreanDay,
  shiftMonth,
} from "../../../utils/workerCalendar";
import {
  companyMonthPay,
  payMonth,
  sumPay,
} from "../../../utils/workerPay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      Vary: "Authorization",
    },
  });

async function rows(query) {
  const result = [];

  for (
    let offset = 0;
    offset < 50000;
    offset += 500
  ) {
    const { data, error } = await query.range(
      offset,
      offset + 499
    );

    if (error) throw error;

    result.push(...(data || []));

    if (!data || data.length < 500) return result;
  }

  throw new Error("Too many pay records");
}

async function loadCompany(
  db,
  company,
  workerIds,
  month,
  today
) {
  const own = (table, fields) =>
    db
      .from(table)
      .select(fields)
      .eq("company_id", company.id)
      .in("worker_id", workerIds)
      .order("id");

  const [legacy, ownDaily, rates, allowanceRates] =
    await Promise.all([
      rows(
        own(
          "site_workers",
          "id,site_id,worker_id,role"
        )
      ),
      rows(
        own(
          "site_daily_assignments",
          "id,site_id,worker_id,work_date,role"
        )
      ),
      rows(
        own(
          "worker_pay_rates",
          "id,company_id,worker_id,effective_from,daily_wage"
        )
      ),
      rows(
        db
          .from("company_leader_allowance_rates")
          .select("company_id,effective_from,amount")
          .eq("company_id", company.id)
          .order("effective_from")
      ),
    ]);

  const ids = [
    ...new Set(
      [...legacy, ...ownDaily].map(
        (row) => row.site_id
      )
    ),
  ];

  const sites = [];
  const daily = [];

  for (
    let offset = 0;
    offset < ids.length;
    offset += 100
  ) {
    const batch = ids.slice(offset, offset + 100);

    const completed = await rows(
      db
        .from("sites")
        .select(
          "id,company_id,site_name,status,schedule_start,schedule_end,schedule_date,work_dates"
        )
        .eq("company_id", company.id)
        .in("status", [
          "scheduled",
          "in_progress",
          "completed",
        ])
        .in("id", batch)
        .order("id")
    );

    sites.push(...completed);

    if (completed.length) {
      daily.push(
        ...(await rows(
          db
            .from("site_daily_assignments")
            .select(
              "id,site_id,worker_id,work_date,role"
            )
            .eq("company_id", company.id)
            .in(
              "site_id",
              completed.map((site) => site.id)
            )
            .order("id")
        ))
      );
    }
  }

  const contracts = await loadLaborContracts(db, company.id, workerIds);
  const group = companyMonthPay({
    contracts,
    company,
    workerIds,
    sites,
    daily,
    legacy,
    rates,
    allowanceRates,
    month,
    today,
  });

  const overtime = await rows(
    own(
      "attendance_records",
      "id,work_day,overtime_amount,site_id"
    )
      .eq("review_status", "approved")
      .gte("work_day", `${month}-01`)
      .lte("work_day", today)
      .lt(
        "work_day",
        `${shiftMonth(month, 1)}-01`
      )
  );

  group.overtimeAmount = overtime.reduce(
    (sum, row) =>
      sum + Number(row.overtime_amount || 0),
    0
  );

  group.overtimeEntries = overtime.map((row) => ({
    id: row.id,
    date: row.work_day,
    amount: Number(row.overtime_amount || 0),
  }));

  group.totalAmount += group.overtimeAmount;

  const expenses = await workerReimbursements(db, company.id, month, workerIds, today);
  group.expenseEntries = expenses;
  group.expenseAmount = expenses.reduce((sum, row) => sum + Number(row.amount), 0);
  group.totalAmount += group.expenseAmount;
  const payments = workerIds.length ? await rows(db.from("labor_payment_records").select("id,amount").eq("company_id", company.id).in("worker_id",workerIds).eq("labor_month",`${month}-01`).is("cancelled_at",null).order("id")) : [];
  group.paidAmount = payments.reduce((sum,row) => sum + Number(row.amount),0);
  group.remainingAmount = Math.max(0, group.totalAmount-group.paidAmount);
  return group;
}

export function GET(request) {
  return handle(request);
}

export function POST(request) {
  return handle(request, true);
}

async function handle(request, submit = false) {
  try {
    const token = request.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/i)?.[1];

    if (!token) {
      return json(
        { error: "시공자 로그인이 필요합니다." },
        401
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {
      return json(
        { error: "서버 설정을 확인해주세요." },
        503
      );
    }

    const db = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const {
      data: auth,
      error: authError,
    } = await db.auth.getUser(token);

    if (authError || !auth?.user) {
      return json(
        {
          error:
            "로그인이 만료되었습니다. 다시 로그인해주세요.",
        },
        401
      );
    }

    const today = koreanDay();

    const params = new URL(request.url).searchParams;
    const body = submit ? await request.json().catch(() => null) : null;
    const cycle = submit ? body?.cycle : params.get("cycle");
    const day = submit ? body?.day : params.get("day");
    const period = cycle ? settlementPeriod(cycle, day) : null;
    if ((submit || cycle) && (!period || day > today || day < "2000-01-01")) {
      return json({ error: "정산 주기와 날짜를 확인해주세요." }, 400);
    }
    const requestedMonth = period ? day.slice(0, 7) : params.get("month");

    const month =
      requestedMonth === null
        ? today.slice(0, 7)
        : payMonth(requestedMonth);

    if (!month || month > today.slice(0, 7)) {
      return json(
        { error: "조회할 월을 확인해주세요." },
        400
      );
    }

    const [linked, profile] = await Promise.all([
      rows(
        db
          .from("workers")
          .select("id,company_id")
          .eq("user_id", auth.user.id)
          .eq("is_active", true)
          .order("id")
      ),
      db
        .from("profiles")
        .select("is_active")
        .eq("id", auth.user.id)
        .maybeSingle(),
    ]);

    if (profile.error) throw profile.error;

    if (
      profile.data?.is_active === false
    ) {
      return json(
        {
          error:
            "연결된 활성 시공자 계정이 없습니다.",
        },
        403
      );
    }

    if (!linked.length && period) return json({ error: "연결된 업체가 없습니다." }, 403);

    if (!linked.length) {
      return json({ month, asOf: today, totals: { ...sumPay([]), overtimeAmount: 0 }, companies: [] });
    }

    const companies = (
      await rows(
        db
          .from("companies")
          .select("id,company_name,is_active")
          .in(
            "id",
            [
              ...new Set(
                linked.map(
                  (worker) => worker.company_id
                )
              ),
            ]
          )
          .order("id")
      )
    ).filter(
      (company) => company.is_active !== false
    );


    if (period) {
      const selected = submit ? companies.filter(company => company.id === body?.companyId) : companies;
      if (submit && !selected.length) return json({ error: "소속 업체를 확인해주세요." }, 403);
      const first = period.start.slice(0, 7);
      const last = (period.end < today ? period.end : today).slice(0, 7);
      const months = first === last ? [first] : [first, last];
      const summaries = await Promise.all(selected.map(async company => {
        const workerIds = linked.filter(worker => worker.company_id === company.id).map(worker => worker.id);
        const groups = await Promise.all(months.map(m => loadCompany(db, company, workerIds, m, today)));
        const amounts = groups.map(group => settlementAmounts(group, period.start, period.end));
        return {
          companyId: company.id,
          companyName: company.company_name,
          total: amounts.reduce((sum, item) => sum + item.total, 0),
          paid: amounts.reduce((sum, item) => sum + item.paid, 0),
          remaining: amounts.reduce((sum, item) => sum + item.remaining, 0),
        };
      }));

      if (!submit) return json({ period, companies: summaries });

      const [summary] = summaries;
      if (!Number.isFinite(body.amount) || body.amount !== summary.remaining || summary.remaining <= 0) {
        return json({ error: "받을 금액이 변경됐습니다. 다시 조회한 뒤 확인해주세요." }, 409);
      }
      const { error } = await db.from("worker_settlement_requests").insert({
        company_id: summary.companyId,
        worker_user_id: auth.user.id,
        cycle,
        period_start: period.start,
        period_end: period.end,
        amount: summary.remaining,
      });
      if (error?.code === "23P01") return json({ error: "겹치는 기간에 이미 정산을 요청했습니다." }, 409);
      if (error) throw error;
      return json({ success: true });
    }

    const groups = await Promise.all(
      companies.map((company) =>
        loadCompany(
          db,
          company,
          linked
            .filter(
              (worker) =>
                worker.company_id === company.id
            )
            .map((worker) => worker.id),
          month,
          today
        )
      )
    );

    return json({
      month,
      asOf: today,
      totals: {
        ...sumPay(groups),
        expenseAmount: groups.reduce((sum,g) => sum+g.expenseAmount,0),
        paidAmount: groups.reduce((sum,g) => sum+g.paidAmount,0),
        remainingAmount: groups.reduce((sum,g) => sum+g.remainingAmount,0),
        overtimeAmount: groups.reduce(
          (sum, group) =>
            sum + group.overtimeAmount,
          0
        ),
      },
      companies: groups,
    });
  } catch (error) {
    console.error("worker monthly-pay GET", error);

    return json(
      {
        error:
          "근무 금액을 불러오지 못했습니다. 잠시 후 다시 확인해주세요.",
      },
      500
    );
  }
}
