import test from 'node:test';
import assert from 'node:assert/strict';
import { annualProfit, monthRange, siteMonth, changeRate } from '../lib/profitPeriods.mjs';

const site = (id, date, extra = {}) => ({ id, schedule_start:date, revenue:1000, labor:200, material:105, expense:50, profit:645, ...extra });
test('calendar periods include leap days and reject invalid months', () => {
  assert.deepEqual(monthRange(2024,2),{from:'2024-02-01',to:'2024-02-29'});
  assert.equal(monthRange(2025,2).to,'2025-02-28');
  assert.equal(monthRange(2026,12).to,'2026-12-31');
  assert.throws(() => monthRange(2026,13));
});
test('groups UTC boundary timestamps by Korean construction start date', () => {
  assert.equal(siteMonth('2025-12-31T15:00:00Z'),'2026-01');
  assert.equal(siteMonth('2026-01-31T15:00:00Z'),'2026-02');
  assert.equal(siteMonth('2026-01-31'),'2026-01');
  assert.equal(siteMonth('invalid'),'');
});
test('annual and monthly totals preserve per-site VAT rounding and labor exclusions', () => {
  const data={sites:[site('a','2026-01-01'),site('b','2026-02-01'),site('old','2025-01-01')],breakdown:{labor:[{siteId:'a',workerId:'owner',amount:100},{siteId:'b',workerId:'worker',amount:200}]}};
  const r=annualProfit(data,2026,['owner']);
  assert.equal(r.months.length,12);
  assert.equal(r.total.revenue,2000);
  assert.equal(r.total.material,232);
  assert.equal(r.total.labor,300);
  assert.equal(r.total.cost,632);
  assert.equal(r.total.profit,1368);
  assert.equal(r.total.revenue-r.total.cost,r.total.profit);
  assert.equal(r.months[0].profit,734);
  assert.equal(r.months[2].count,0);
});
test('pending sites excluded entirely, cancelled ignored, zero revenues and losses preserved', () => {
  const r=annualProfit({sites:[site('p','2026-01-01',{materialPending:true}),site('c','2026-01-02',{status:'cancelled'}),site('z','2026-01-03',{revenue:0,profit:-355})]},2026);
  assert.equal(r.total.pending,1);assert.equal(r.total.count,1);
  assert.equal(r.total.revenue,0);assert.equal(r.total.profit,-366);
  assert.equal(changeRate(100,0),null);assert.equal(changeRate(120,100),20);
  assert.equal(changeRate(0,100),-100);
});
