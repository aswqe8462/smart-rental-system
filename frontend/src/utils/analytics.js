/**
 * 前端純計算資料分析工具（零後端變更，直接聚合現有 API 資料供 Recharts 圖表與進度牆使用）
 */

/**
 * 依計費月份聚合房東營收結構（租金、獨立電費、公電＋水費）
 */
export function buildMonthlyRevenueSeries(bills = [], limit = 6) {
  const byMonth = new Map();

  for (const b of bills) {
    const m = b.billing_month;
    if (!m) continue;
    if (!byMonth.has(m)) {
      byMonth.set(m, {
        month: m,
        label: m.slice(5) + '月',
        rent: 0,
        indElec: 0,
        sharedAndWater: 0,
        total: 0,
        paidTotal: 0,
      });
    }
    const row = byMonth.get(m);
    const rent = Number(b.rent_amount || 0);
    const ind = Number(b.ind_elec_amount || 0);
    const sharedWater = Number(b.shared_elec_amount || 0) + Number(b.water_amount || 0);
    const total = Number(b.total_amount || 0);

    row.rent += rent;
    row.indElec += ind;
    row.sharedAndWater += sharedWater;
    row.total += total;
    if (b.status === 'PAID') {
      row.paidTotal += total;
    }
  }

  return Array.from(byMonth.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-limit);
}

/**
 * 彙整帳單狀態筆數與總金額（供收款狀態環形圖使用）
 */
export function buildBillStatusBreakdown(bills = []) {
  const buckets = {
    PAID: { key: 'PAID', name: '已核銷', count: 0, amount: 0, color: '#163A32' },
    VERIFYING: { key: 'VERIFYING', name: '查核中', count: 0, amount: 0, color: '#D9A05B' },
    UNPAID: { key: 'UNPAID', name: '待繳費', count: 0, amount: 0, color: '#4F8473' },
    OVERDUE: { key: 'OVERDUE', name: '已逾期', count: 0, amount: 0, color: '#C86D3B' },
  };

  for (const b of bills) {
    const bucket = buckets[b.status];
    if (!bucket) continue;
    bucket.count += 1;
    bucket.amount += Number(b.total_amount || 0);
  }

  const list = Object.values(buckets);
  const totalAmount = list.reduce((sum, item) => sum + item.amount, 0);
  const paidAmount = buckets.PAID.amount;
  const collectionRate = totalAmount > 0 ? Math.round((paidAmount / totalAmount) * 100) : 0;

  return {
    items: list,
    nonEmpty: list.filter((i) => i.count > 0),
    totalAmount,
    paidAmount,
    collectionRate,
  };
}

/**
 * 彙整房客歷月用電度數與電費變化趨勢（折線 / 面積圖用）
 */
export function buildTenantElectricityTrend(bills = []) {
  const byMonth = new Map();

  for (const b of bills) {
    if (!b.billing_month) continue;
    const kwh = b.ind_kwh !== null && b.ind_kwh !== undefined ? Number(b.ind_kwh) : null;
    byMonth.set(b.billing_month, {
      month: b.billing_month,
      label: b.billing_month.slice(5) + '月',
      kwh: kwh !== null && Number.isFinite(kwh) ? Number(kwh.toFixed(1)) : 0,
      indElec: Number(b.ind_elec_amount || 0),
      sharedElec: Number(b.shared_elec_amount || 0),
      totalElec: Number(b.ind_elec_amount || 0) + Number(b.shared_elec_amount || 0),
    });
  }

  return Array.from(byMonth.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-6);
}

/**
 * 彙整單筆帳單費用結構（供房客費用佔比圓餅圖使用）
 */
export function buildBillCostPie(bill) {
  if (!bill) return [];
  const rows = [
    { name: '基本租金', value: Number(bill.rent_amount || 0), color: '#163A32' },
    { name: '獨立電費', value: Number(bill.ind_elec_amount || 0), color: '#C86D3B' },
    { name: '公電分攤', value: Number(bill.shared_elec_amount || 0), color: '#D9A05B' },
    { name: '固定水費', value: Number(bill.water_amount || 0), color: '#4F8473' },
  ];
  return rows.filter((r) => r.value > 0);
}

/**
 * 計算房東當月月結三階段作業進度（抄表 -> 出帳 -> 核銷）
 */
export function buildSettlementProgress(contracts = [], readings = [], bills = [], currentMonth) {
  const activeContracts = contracts.filter((c) => c.status === 'ACTIVE');
  const totalActive = activeContracts.length;

  const activeRoomIds = new Set(activeContracts.map((c) => c.room_id));
  const activeContractIds = new Set(activeContracts.map((c) => c.contract_id));

  const meteredRoomIds = new Set(
    readings
      .filter(
        (r) =>
          !r.is_initial &&
          r.billing_month === currentMonth &&
          activeRoomIds.has(r.room_id)
      )
      .map((r) => r.room_id)
  );

  const monthBills = bills.filter(
    (b) => b.billing_month === currentMonth && activeContractIds.has(b.contract_id)
  );
  const billedCount = monthBills.length;
  const paidThisMonthCount = monthBills.filter((b) => b.status === 'PAID').length;
  const verifyingCount = bills.filter((b) => b.status === 'VERIFYING').length;
  const overdueCount = bills.filter((b) => b.status === 'OVERDUE').length;

  return {
    totalActive,
    meteredCount: meteredRoomIds.size,
    billedCount,
    paidThisMonthCount,
    verifyingCount,
    overdueCount,
    meteredRoomIds,
    monthBillsByRoom: new Map(monthBills.map((b) => [b.room_id, b])),
  };
}

/**
 * 檢測本次試算用電度數是否相較該房歷史月均大幅突增（防呆提醒用）
 */
export function detectElectricitySpike(roomReadings = [], estimatedKwh) {
  if (estimatedKwh === null || estimatedKwh === undefined || estimatedKwh < 150) {
    return null;
  }

  const sorted = [...roomReadings].sort((a, b) => {
    if (a.billing_month !== b.billing_month) {
      return a.billing_month.localeCompare(b.billing_month);
    }
    return Number(b.is_initial) - Number(a.is_initial);
  });

  const monthlyDiffs = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = Number(sorted[i - 1].reading_value);
    const curr = Number(sorted[i].reading_value);
    const diff = curr - prev;
    if (Number.isFinite(diff) && diff > 0) {
      monthlyDiffs.push(diff);
    }
  }

  if (monthlyDiffs.length === 0) return null;
  const avg = monthlyDiffs.reduce((s, v) => s + v, 0) / monthlyDiffs.length;
  if (avg > 0 && estimatedKwh >= avg * 1.5 && estimatedKwh - avg >= 60) {
    return {
      averageKwh: Number(avg.toFixed(1)),
      ratioPercent: Math.round(((estimatedKwh - avg) / avg) * 100),
    };
  }
  return null;
}
