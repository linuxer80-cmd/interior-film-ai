import { profitState } from './settlementFlow.mjs';
import { materialVatEstimate, profitAfterMaterialVat } from './materialVatEstimate.mjs';

export function monthRange(year, month) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) throw new Error('조회 기간을 확인해주세요.');
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  return { from: `${prefix}-01`, to: `${prefix}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}` };
}

// Match the API's Korea-time schedule-start boundaries, including UTC timestamps.
export function siteMonth(value) {
  if (!value) return '';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.slice(0, 7);
  const date = new Date(text);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 7);
}

const empty = () => ({ revenue: 0, labor: 0, material: 0, expense: 0, cost: 0, profit: 0, count: 0, pending: 0 });
export function annualProfit(source, year, excludedWorkerIds = []) {
  const months = Array.from({ length: 12 }, (_, i) => ({ ...empty(), month: i + 1 }));
  const excluded = new Set(excludedWorkerIds);
  const laborBySite = new Map();
  for (const row of source?.breakdown?.labor || []) {
    if (excluded.has(row.workerId)) laborBySite.set(row.siteId, (laborBySite.get(row.siteId) || 0) + (Number(row.amount) || 0));
  }
  for (const site of source?.sites || []) {
    if (site.status === 'cancelled') continue;
    const key = siteMonth(site.schedule_start);
    if (key.slice(0, 4) !== String(year)) continue;
    const month = months[Number(key.slice(5, 7)) - 1];
    if (!month) continue;
    if (profitState(site).pending) { month.pending++; continue; }
    const deduction = laborBySite.get(site.id) || 0;
    month.revenue += Number(site.revenue);
    month.labor += Number(site.labor) - deduction;
    month.material += materialVatEstimate(site.material)?.total ?? Number(site.material);
    month.expense += Number(site.expense);
    month.profit += profitAfterMaterialVat(Number(site.profit) + deduction, site.material) ?? Number(site.profit) + deduction;
    month.count++;
  }
  for (const month of months) month.cost = month.labor + month.material + month.expense;
  const total = months.reduce((sum, month) => {
    for (const key of Object.keys(sum)) sum[key] += month[key];
    return sum;
  }, empty());
  return { months, total };
}

export function changeRate(current, previous) {
  return previous > 0 ? (current - previous) / previous * 100 : null;
}
