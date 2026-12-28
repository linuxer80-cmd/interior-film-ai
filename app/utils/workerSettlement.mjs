export function settlementPeriod(cycle, day) {
  if (!["daily", "weekly", "monthly"].includes(cycle) || !/^\d{4}-\d{2}-\d{2}$/.test(day || "")) return null;
  const anchor = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(anchor.getTime()) || anchor.toISOString().slice(0, 10) !== day) return null;
  const date = (offset) => new Date(anchor.getTime() + offset * 86400000).toISOString().slice(0, 10);
  if (cycle === "daily") return { start: day, end: day };
  if (cycle === "weekly") {
    const elapsed = (anchor.getUTCDay() + 6) % 7;
    return { start: date(-elapsed), end: date(6 - elapsed) };
  }
  return {
    start: day.slice(0, 7) + "-01",
    end: new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0)).toISOString().slice(0, 10),
  };
}

export function settlementAmounts(group, start, end) {
  const byDate = new Map();
  const add = (day, amount) => byDate.set(day, (byDate.get(day) || 0) + Number(amount || 0));
  for (const row of group.entries) add(row.date, row.totalAmount);
  for (const row of group.overtimeEntries) add(row.date, row.amount);
  for (const row of group.expenseEntries) add(row.expense_date, row.amount);

  let payment = group.paidAmount;
  let total = 0;
  let paid = 0;
  for (const [day, amount] of [...byDate].sort(([a], [b]) => a.localeCompare(b))) {
    const applied = Math.min(payment, Math.max(0, amount));
    payment -= applied;
    if (day >= start && day <= end) {
      total += amount;
      paid += applied;
    }
  }
  return { total, paid, remaining: Math.max(0, total - paid) };
}
