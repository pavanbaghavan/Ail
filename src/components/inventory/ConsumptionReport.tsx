import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { InventoryItem, StockTransaction } from '../../types';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  AlertTriangle,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  CalendarDays,
  CalendarRange,
  Calendar,
  FileSpreadsheet,
  X,
} from 'lucide-react';

export type ConsumptionPeriodMode = 'daily' | 'weekly' | 'monthly';

type SortKey =
  | 'materialName'
  | 'specification'
  | 'unit'
  | 'cost'
  | 'currentStorage'
  | 'periodQty'
  | 'costConsumed'
  | 'remarks';

interface ConsumptionRow {
  key: string;
  materialCode: string;
  materialName: string;
  specification: string;
  category: string;
  unit: string;
  cost: number;
  currentStorage: number;
  periodQty: number;
  costConsumed: number;
  remarks: string;
  isCostMissing: boolean;
  issueCount: number;
  isInMaster: boolean;
}

interface ConsumptionReportProps {
  inventory: InventoryItem[];
  transactions: StockTransaction[];
}

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const PLACEHOLDER_CODES = new Set([
  '', '-', '--', 'n/a', 'na', 'nil', 'none', 'null', 'undefined', '0',
]);

function normalizeText(value?: string): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isUsableCode(code?: string): boolean {
  const norm = normalizeText(code);
  return !PLACEHOLDER_CODES.has(norm);
}

function toLocalYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalYMD(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function getTodayYMD(): string {
  return toLocalYMD(new Date());
}

function getCurrentMonthYM(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftDays(ymd: string, delta: number): string {
  const dt = parseLocalYMD(ymd);
  dt.setDate(dt.getDate() + delta);
  return toLocalYMD(dt);
}

function shiftMonths(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

/** Returns Monday–Sunday bounds (inclusive) for the week containing `ymd`. */
function getWeekBounds(ymd: string): { start: string; end: string } {
  const dt = parseLocalYMD(ymd);
  const day = dt.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { start: toLocalYMD(monday), end: toLocalYMD(sunday) };
}

function formatDayColumnLabel(ymd: string): string {
  const dt = parseLocalYMD(ymd);
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dd}-${MONTHS_SHORT[dt.getMonth()]}`;
}

function formatWeekColumnLabel(start: string, end: string): string {
  const s = parseLocalYMD(start);
  const e = parseLocalYMD(end);
  const sStr = `${String(s.getDate()).padStart(2, '0')} ${MONTHS_SHORT[s.getMonth()]}`;
  const eStr = `${String(e.getDate()).padStart(2, '0')} ${MONTHS_SHORT[e.getMonth()]}`;
  return `${sStr} – ${eStr}`;
}

function formatMonthColumnLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS_SHORT[(m || 1) - 1]}-${y}`;
}

function extractTxDate(tx: StockTransaction): string {
  const raw = (tx.transactionDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  if (tx.timestamp) {
    if (/^\d{4}-\d{2}-\d{2}/.test(tx.timestamp)) {
      return tx.timestamp.slice(0, 10);
    }
    const parsed = new Date(tx.timestamp);
    if (!Number.isNaN(parsed.getTime())) {
      return toLocalYMD(parsed);
    }
  }
  return '';
}

function isOutwardTransaction(tx: StockTransaction): boolean {
  if (tx.movement === 'Out') return true;
  if (tx.movement === 'In' || tx.movement === 'Adjustment') return false;
  return tx.transactionType === 'Issue';
}

function formatINR(amount: number): string {
  return `₹ ${Math.round(amount).toLocaleString('en-IN')}`;
}

function formatQty(qty: number): string {
  if (Number.isInteger(qty)) return qty.toLocaleString('en-IN');
  return qty.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function formatCostCell(cost: number): string {
  if (!cost || cost <= 0) return '0';
  if (Number.isInteger(cost)) return cost.toLocaleString('en-IN');
  return cost.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export const ConsumptionReport: React.FC<ConsumptionReportProps> = ({
  inventory,
  transactions,
}) => {
  const [periodMode, setPeriodMode] = useState<ConsumptionPeriodMode>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayYMD);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthYM);
  const [search, setSearch] = useState('');
  const [showAllMaterials, setShowAllMaterials] = useState(false);
  const [onlyMissingCost, setOnlyMissingCost] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('costConsumed');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Date range & dynamic column header matching Excel screenshot format
  const periodInfo = useMemo(() => {
    if (periodMode === 'daily') {
      const label = formatDayColumnLabel(selectedDate);
      return {
        start: selectedDate,
        end: selectedDate,
        columnLabel: label,
        subtitle: `Daily outward consumption for ${parseLocalYMD(selectedDate).toLocaleDateString('en-IN', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })}`,
        fileTag: `Daily_${selectedDate}`,
      };
    }
    if (periodMode === 'weekly') {
      const bounds = getWeekBounds(selectedDate);
      const label = formatWeekColumnLabel(bounds.start, bounds.end);
      return {
        start: bounds.start,
        end: bounds.end,
        columnLabel: label,
        subtitle: `Weekly outward consumption (Mon–Sun): ${label} ${bounds.end.slice(0, 4)}`,
        fileTag: `Weekly_${bounds.start}_to_${bounds.end}`,
      };
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    const start = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    const label = formatMonthColumnLabel(selectedMonth);
    return {
      start,
      end,
      columnLabel: label,
      subtitle: `Monthly outward consumption for ${new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      })}`,
      fileTag: `Monthly_${label}`,
    };
  }, [periodMode, selectedDate, selectedMonth]);

  // Build lookups to safely match transactions to Stock Master items
  const allRows = useMemo<ConsumptionRow[]>(() => {
    const codeCounts = new Map<string, number>();
    const sapCounts = new Map<string, number>();
    const byUniqueCode = new Map<string, InventoryItem>();
    const byUniqueSap = new Map<string, InventoryItem>();
    const byName = new Map<string, InventoryItem>();
    const byCodeAndName = new Map<string, InventoryItem>();

    inventory.forEach((item) => {
      const nc = normalizeText(item.materialCode);
      const ns = normalizeText(item.sapCode);
      const nn = normalizeText(item.materialName);

      if (isUsableCode(item.materialCode)) {
        codeCounts.set(nc, (codeCounts.get(nc) || 0) + 1);
      }
      if (isUsableCode(item.sapCode)) {
        sapCounts.set(ns, (sapCounts.get(ns) || 0) + 1);
      }
      if (nn && !byName.has(nn)) byName.set(nn, item);
      if (nn && nc) byCodeAndName.set(`${nc}||${nn}`, item);
    });

    inventory.forEach((item) => {
      const nc = normalizeText(item.materialCode);
      const ns = normalizeText(item.sapCode);
      if (isUsableCode(item.materialCode) && codeCounts.get(nc) === 1) {
        byUniqueCode.set(nc, item);
      }
      if (isUsableCode(item.sapCode) && sapCounts.get(ns) === 1) {
        byUniqueSap.set(ns, item);
      }
    });

    const rowMap = new Map<string, ConsumptionRow>();

    // Seed all Stock Master items
    inventory.forEach((item) => {
      const cost = typeof item.unitCost === 'number' && Number.isFinite(item.unitCost) && item.unitCost > 0
        ? item.unitCost
        : 0;
      const isCostMissing = cost <= 0;
      rowMap.set(`inv:${item.id}`, {
        key: `inv:${item.id}`,
        materialCode: item.materialCode || '',
        materialName: item.materialName || '-',
        specification: item.specification?.trim() || '-',
        category: item.category || '',
        unit: item.unit?.trim() || 'Pcs',
        cost,
        currentStorage: Number.isFinite(item.currentStock) ? item.currentStock : 0,
        periodQty: 0,
        costConsumed: 0,
        remarks: isCostMissing ? 'COST NOT UPDATED' : '-',
        isCostMissing,
        issueCount: 0,
        isInMaster: true,
      });
    });

    // Track latest balanceAfter for ledger-only materials
    const orphanLatestTs = new Map<string, string>();

    transactions.forEach((tx) => {
      if (!isOutwardTransaction(tx)) return;
      const txDate = extractTxDate(tx);
      if (!txDate || txDate < periodInfo.start || txDate > periodInfo.end) return;

      const qty = Number(tx.quantity) || 0;
      if (qty <= 0) return;

      const nc = normalizeText(tx.materialCode);
      const nn = normalizeText(tx.materialName);

      // Resolve Stock Master item safely
      let matched: InventoryItem | undefined;
      if (nn && nc && byCodeAndName.has(`${nc}||${nn}`)) {
        matched = byCodeAndName.get(`${nc}||${nn}`);
      } else if (isUsableCode(tx.materialCode) && byUniqueCode.has(nc)) {
        matched = byUniqueCode.get(nc);
      } else if (isUsableCode(tx.materialCode) && byUniqueSap.has(nc)) {
        matched = byUniqueSap.get(nc);
      } else if (nn && byName.has(nn)) {
        matched = byName.get(nn);
      }

      if (matched) {
        const existing = rowMap.get(`inv:${matched.id}`);
        if (existing) {
          existing.periodQty += qty;
          existing.issueCount += 1;
          existing.costConsumed = existing.periodQty * existing.cost;
        }
      } else {
        const orphanKey = `tx:${isUsableCode(tx.materialCode) ? nc : ''}|${nn}`;
        const existing = rowMap.get(orphanKey);
        const txOrderKey = `${txDate}_${tx.timestamp || ''}`;
        if (existing) {
          existing.periodQty += qty;
          existing.issueCount += 1;
          existing.costConsumed = 0;
          const prevOrder = orphanLatestTs.get(orphanKey) || '';
          if (txOrderKey >= prevOrder && Number.isFinite(tx.balanceAfter)) {
            existing.currentStorage = tx.balanceAfter;
            orphanLatestTs.set(orphanKey, txOrderKey);
          }
          if (existing.specification === '-' && tx.specification?.trim()) {
            existing.specification = tx.specification.trim();
          }
        } else {
          orphanLatestTs.set(orphanKey, txOrderKey);
          rowMap.set(orphanKey, {
            key: orphanKey,
            materialCode: tx.materialCode || '',
            materialName: tx.materialName || tx.materialCode || 'Unnamed Material',
            specification: tx.specification?.trim() || '-',
            category: tx.classification || '',
            unit: tx.unit?.trim() || 'Pcs',
            cost: 0,
            currentStorage: Number.isFinite(tx.balanceAfter) ? tx.balanceAfter : 0,
            periodQty: qty,
            costConsumed: 0,
            remarks: 'COST NOT UPDATED',
            isCostMissing: true,
            issueCount: 1,
            isInMaster: false,
          });
        }
      }
    });

    return Array.from(rowMap.values());
  }, [inventory, transactions, periodInfo.start, periodInfo.end]);

  // Apply search / toggle filters & sort
  const filteredRows = useMemo(() => {
    const q = normalizeText(search);
    const list = allRows.filter((row) => {
      if (!showAllMaterials && row.periodQty <= 0) return false;
      if (onlyMissingCost && !row.isCostMissing) return false;
      if (q) {
        const hay = `${row.materialName} ${row.materialCode} ${row.specification} ${row.category} ${row.unit} ${row.remarks}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'materialName':
          cmp = a.materialName.localeCompare(b.materialName);
          break;
        case 'specification':
          cmp = a.specification.localeCompare(b.specification);
          break;
        case 'unit':
          cmp = a.unit.localeCompare(b.unit);
          break;
        case 'cost':
          cmp = a.cost - b.cost;
          break;
        case 'currentStorage':
          cmp = a.currentStorage - b.currentStorage;
          break;
        case 'periodQty':
          cmp = a.periodQty - b.periodQty;
          break;
        case 'costConsumed':
          cmp = a.costConsumed - b.costConsumed;
          break;
        case 'remarks':
          cmp = a.remarks.localeCompare(b.remarks);
          break;
      }
      if (cmp === 0) cmp = a.materialName.localeCompare(b.materialName);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [allRows, search, showAllMaterials, onlyMissingCost, sortKey, sortDir]);

  // Totals across currently displayed rows
  const summary = useMemo(() => {
    let totalQty = 0;
    let totalCost = 0;
    let consumedCount = 0;
    let missingCostCount = 0;

    filteredRows.forEach((r) => {
      totalQty += r.periodQty;
      totalCost += r.costConsumed;
      if (r.periodQty > 0) consumedCount += 1;
      if (r.isCostMissing) missingCostCount += 1;
    });

    return {
      rowCount: filteredRows.length,
      consumedCount,
      totalQty,
      totalCost,
      missingCostCount,
    };
  }, [filteredRows]);

  // Period-wide consumed item count (for pill badge)
  const totalPeriodConsumedCount = useMemo(
    () => allRows.filter((r) => r.periodQty > 0).length,
    [allRows]
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'materialName' || key === 'specification' || key === 'unit' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 opacity-45 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#006da3] dark:text-sky-300 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#006da3] dark:text-sky-300 shrink-0" />
    );
  };

  const handleStepPeriod = (direction: -1 | 1) => {
    if (periodMode === 'daily') {
      setSelectedDate((prev) => shiftDays(prev, direction));
    } else if (periodMode === 'weekly') {
      setSelectedDate((prev) => shiftDays(prev, direction * 7));
    } else {
      setSelectedMonth((prev) => shiftMonths(prev, direction));
    }
  };

  const handleResetToCurrent = () => {
    if (periodMode === 'monthly') {
      setSelectedMonth(getCurrentMonthYM());
    } else {
      setSelectedDate(getTodayYMD());
    }
  };

  const handleExportExcel = () => {
    const qtyHeader = periodInfo.columnLabel;
    const exportData = filteredRows.map((row) => ({
      'Material Name': row.materialName,
      Specification: row.specification,
      Unit: row.unit,
      Cost: row.cost > 0 ? row.cost : 0,
      'Current Storage': row.currentStorage,
      [qtyHeader]: row.periodQty,
      'Cost Consumed': Math.round(row.costConsumed),
      Remarks: row.remarks,
    }));

    exportData.push({
      'Material Name': `TOTAL (${summary.rowCount} items)`,
      Specification: '',
      Unit: '',
      Cost: 0,
      'Current Storage': 0,
      [qtyHeader]: summary.totalQty,
      'Cost Consumed': Math.round(summary.totalCost),
      Remarks: summary.missingCostCount > 0 ? `${summary.missingCostCount} COST NOT UPDATED` : '-',
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    worksheet['!cols'] = [
      { wch: 36 }, // Material Name
      { wch: 30 }, // Specification
      { wch: 10 }, // Unit
      { wch: 12 }, // Cost
      { wch: 16 }, // Current Storage
      { wch: 18 }, // Period Qty
      { wch: 16 }, // Cost Consumed
      { wch: 24 }, // Remarks
    ];

    // Format Cost Consumed cells as ₹ currency in Excel
    const rowCount = exportData.length + 1;
    for (let r = 2; r <= rowCount; r++) {
      const cellRef = `G${r}`;
      if (worksheet[cellRef]) {
        worksheet[cellRef].z = '₹ #,##0';
      }
    }

    const workbook = XLSX.utils.book_new();
    const safeSheetName = periodInfo.columnLabel.replace(/[\\/*?:[\]]/g, '-').slice(0, 31);
    XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName || 'Consumption');
    XLSX.writeFile(workbook, `Consumption_Report_${periodInfo.fileTag}.xlsx`);
  };

  const weekValueDisplay = useMemo(() => {
    const b = getWeekBounds(selectedDate);
    return `${formatWeekColumnLabel(b.start, b.end)}, ${b.end.slice(0, 4)}`;
  }, [selectedDate]);

  return (
    <div className="space-y-4">
      {/* Header & Period Mode Bar */}
      <div className="bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-[#0088cc]" />
              <h2 className="text-lg font-bold text-[#0f172a] dark:text-slate-100">
                Material Consumption Report
              </h2>
            </div>
            <p className="text-xs text-[#475569] dark:text-slate-400 mt-0.5">
              {periodInfo.subtitle} · Calculated live from Store Ledger outward issues & Stock Master costs
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Period Switcher: Daily | Weekly | Monthly */}
            <div className="inline-flex items-center p-1 rounded-lg bg-[#f1f5f9] dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700">
              {(
                [
                  { id: 'daily', label: 'Daily', icon: CalendarDays },
                  { id: 'weekly', label: 'Weekly', icon: CalendarRange },
                  { id: 'monthly', label: 'Monthly', icon: Calendar },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = periodMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPeriodMode(id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0088cc] text-white shadow-xs'
                        : 'text-[#334155] dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredRows.length === 0}
              className="px-3.5 py-2 rounded-lg bg-[#16a34a] hover:bg-[#15803d] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Period Navigator + Search + Filters */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          {/* Date / Week / Month Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#cbd5e1] dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => handleStepPeriod(-1)}
                title="Previous period"
                className="px-2.5 py-1.5 text-[#334155] dark:text-slate-300 hover:bg-[#f1f5f9] dark:hover:bg-slate-800 border-r border-[#cbd5e1] dark:border-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {periodMode === 'daily' && (
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 text-xs font-semibold bg-transparent text-[#0f172a] dark:text-slate-100 border-0 outline-none"
                />
              )}

              {periodMode === 'weekly' && (
                <div className="flex items-center gap-2 px-3 py-1">
                  <span className="text-xs font-semibold text-[#0f172a] dark:text-slate-100 whitespace-nowrap">
                    {weekValueDisplay}
                  </span>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    title="Pick any date inside the week"
                    className="w-6 py-0.5 text-xs bg-transparent border-0 outline-none cursor-pointer opacity-75 hover:opacity-100"
                  />
                </div>
              )}

              {periodMode === 'monthly' && (
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs font-semibold bg-transparent text-[#0f172a] dark:text-slate-100 border-0 outline-none"
                />
              )}

              <button
                type="button"
                onClick={() => handleStepPeriod(1)}
                title="Next period"
                className="px-2.5 py-1.5 text-[#334155] dark:text-slate-300 hover:bg-[#f1f5f9] dark:hover:bg-slate-800 border-l border-[#cbd5e1] dark:border-slate-700"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleResetToCurrent}
              className="px-2.5 py-1.5 rounded-lg border border-[#cbd5e1] dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-[#f1f5f9] dark:hover:bg-slate-800 text-xs font-medium text-[#0f172a] dark:text-slate-200 whitespace-nowrap"
            >
              {periodMode === 'daily'
                ? 'Today'
                : periodMode === 'weekly'
                ? 'This Week'
                : 'This Month'}
            </button>
          </div>

          {/* Search & View Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search material, spec, unit, remark..."
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-[#cbd5e1] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0f172a] dark:text-slate-100 placeholder:text-[#94a3b8]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748b] hover:text-[#0f172a]"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAllMaterials(false)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                !showAllMaterials
                  ? 'bg-[#e6f4fc] text-[#006da3] border-[#0088cc] dark:bg-sky-900/40 dark:text-sky-200 dark:border-sky-500'
                  : 'bg-white dark:bg-slate-900 text-[#475569] dark:text-slate-300 border-[#cbd5e1] dark:border-slate-700'
              }`}
            >
              Consumed Only ({totalPeriodConsumedCount})
            </button>

            <button
              type="button"
              onClick={() => setShowAllMaterials(true)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                showAllMaterials
                  ? 'bg-[#e6f4fc] text-[#006da3] border-[#0088cc] dark:bg-sky-900/40 dark:text-sky-200 dark:border-sky-500'
                  : 'bg-white dark:bg-slate-900 text-[#475569] dark:text-slate-300 border-[#cbd5e1] dark:border-slate-700'
              }`}
            >
              All Materials ({allRows.length})
            </button>

            <button
              type="button"
              onClick={() => setOnlyMissingCost((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1 transition-colors whitespace-nowrap ${
                onlyMissingCost
                  ? 'bg-[#fee2e2] text-[#991b1b] border-[#dc2626] dark:bg-rose-900/40 dark:text-rose-200 dark:border-rose-500'
                  : 'bg-white dark:bg-slate-900 text-[#475569] dark:text-slate-300 border-[#cbd5e1] dark:border-slate-700 hover:border-[#dc2626]/60'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Cost Not Updated</span>
            </button>
          </div>
        </div>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-[#64748b] dark:text-slate-400">
            Consumed Items ({periodInfo.columnLabel})
          </div>
          <div className="text-xl font-bold text-[#0f172a] dark:text-slate-100 mt-0.5 tabular-nums">
            {summary.consumedCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-[#64748b] dark:text-slate-400">
            Total Qty Consumed
          </div>
          <div className="text-xl font-bold text-[#006da3] dark:text-sky-300 mt-0.5 tabular-nums">
            {formatQty(summary.totalQty)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-[#64748b] dark:text-slate-400">
            Total Cost Consumed
          </div>
          <div className="text-xl font-bold text-[#14532d] dark:text-emerald-400 mt-0.5 tabular-nums">
            {formatINR(summary.totalCost)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3">
          <div className="text-[11px] font-medium text-[#64748b] dark:text-slate-400">
            Cost Not Updated
          </div>
          <div className={`text-xl font-bold mt-0.5 tabular-nums ${
            summary.missingCostCount > 0 ? 'text-[#dc2626] dark:text-rose-400' : 'text-[#0f172a] dark:text-slate-100'
          }`}>
            {summary.missingCostCount}
          </div>
        </div>
      </div>

      {/* Excel-Style 8-Column Consumption Table */}
      <div className="bg-white dark:bg-slate-850 border border-[#64748b] dark:border-slate-700 rounded-lg overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#c9dff5] dark:bg-[#1a2c47] text-[#0f172a] dark:text-slate-100">
                {(
                  [
                    { key: 'materialName', label: 'Material Name', align: 'text-center', minW: 'min-w-[210px]' },
                    { key: 'specification', label: 'Specification', align: 'text-center', minW: 'min-w-[190px]' },
                    { key: 'unit', label: 'Unit', align: 'text-center', minW: 'min-w-[70px]' },
                    { key: 'cost', label: 'Cost', align: 'text-center', minW: 'min-w-[85px]' },
                    { key: 'currentStorage', label: 'Current Storage', align: 'text-center', minW: 'min-w-[125px]' },
                    { key: 'periodQty', label: periodInfo.columnLabel, align: 'text-center', minW: 'min-w-[120px]' },
                    { key: 'costConsumed', label: 'Cost Consumed', align: 'text-center', minW: 'min-w-[130px]' },
                    { key: 'remarks', label: 'Remarks', align: 'text-center', minW: 'min-w-[155px]' },
                  ] as const
                ).map((col) => (
                  <th
                    key={col.key}
                    onClick={() => handleSort(col.key)}
                    className={`${col.minW} ${col.align} px-3 py-2.5 font-bold border border-[#475569] dark:border-slate-600 cursor-pointer select-none hover:bg-[#b7d3ef] dark:hover:bg-[#233b5e] transition-colors whitespace-nowrap`}
                  >
                    <div className="inline-flex items-center justify-center gap-1.5">
                      <span>{col.label}</span>
                      {renderSortIcon(col.key)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-6 py-12 text-center border border-[#cbd5e1] dark:border-slate-700"
                  >
                    <div className="max-w-md mx-auto space-y-2">
                      <FileSpreadsheet className="w-8 h-8 mx-auto text-[#94a3b8]" />
                      <div className="text-sm font-semibold text-[#0f172a] dark:text-slate-100">
                        No consumption recorded for {periodInfo.columnLabel}
                      </div>
                      <p className="text-xs text-[#64748b] dark:text-slate-400">
                        {transactions.length === 0
                          ? 'Outward issue entries logged in the Store Ledger or approved Material Requests will appear here automatically.'
                          : `Try another date/period, clear filters, or switch to "All Materials" to review your Stock Master items.`}
                      </p>
                      {!showAllMaterials && inventory.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowAllMaterials(true)}
                          className="mt-2 px-3 py-1.5 rounded-lg bg-[#0088cc] hover:bg-[#006da3] text-white text-xs font-semibold"
                        >
                          Show All Materials ({inventory.length})
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.key}
                    className="bg-white dark:bg-slate-900 hover:bg-[#f0f7fd] dark:hover:bg-slate-800/80 transition-colors"
                  >
                    <td className="px-3 py-2 font-semibold text-[#0f172a] dark:text-slate-100 border border-[#475569]/60 dark:border-slate-700 text-center">
                      <div>{row.materialName}</div>
                      {row.materialCode && isUsableCode(row.materialCode) && (
                        <div className="text-[10px] font-medium text-[#64748b] dark:text-slate-400 mt-0.5">
                          {row.materialCode}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 font-medium text-[#1e293b] dark:text-slate-200 border border-[#475569]/60 dark:border-slate-700 text-center">
                      {row.specification}
                    </td>
                    <td className="px-3 py-2 font-medium text-[#1e293b] dark:text-slate-200 border border-[#475569]/60 dark:border-slate-700 text-center">
                      {row.unit}
                    </td>
                    <td className="px-3 py-2 font-semibold text-[#0f172a] dark:text-slate-100 border border-[#475569]/60 dark:border-slate-700 text-center tabular-nums">
                      {formatCostCell(row.cost)}
                    </td>
                    <td className="px-3 py-2 font-semibold text-[#0f172a] dark:text-slate-100 border border-[#475569]/60 dark:border-slate-700 text-center tabular-nums">
                      {formatQty(row.currentStorage)}
                    </td>
                    <td className="px-3 py-2 font-bold text-[#006da3] dark:text-sky-300 border border-[#475569]/60 dark:border-slate-700 text-center tabular-nums">
                      {formatQty(row.periodQty)}
                    </td>
                    <td className="px-3 py-2 font-bold text-[#0f172a] dark:text-emerald-300 border border-[#475569]/60 dark:border-slate-700 text-center tabular-nums whitespace-nowrap">
                      {formatINR(row.costConsumed)}
                    </td>
                    <td
                      className={`px-3 py-2 font-bold border border-[#475569]/60 dark:border-slate-700 text-center whitespace-nowrap ${
                        row.isCostMissing
                          ? 'text-[#b91c1c] dark:text-rose-300 bg-[#fef2f2] dark:bg-rose-950/30'
                          : 'text-[#475569] dark:text-slate-400'
                      }`}
                    >
                      {row.remarks}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {filteredRows.length > 0 && (
              <tfoot>
                <tr className="bg-[#e6f4fc] dark:bg-[#162840] text-[#0f172a] dark:text-slate-100 font-bold">
                  <td
                    colSpan={5}
                    className="px-3 py-2.5 border border-[#475569] dark:border-slate-600 text-right uppercase tracking-wide text-[11px]"
                  >
                    Grand Total ({summary.rowCount} items · {summary.consumedCount} consumed)
                  </td>
                  <td className="px-3 py-2.5 border border-[#475569] dark:border-slate-600 text-center tabular-nums text-[#006da3] dark:text-sky-300">
                    {formatQty(summary.totalQty)}
                  </td>
                  <td className="px-3 py-2.5 border border-[#475569] dark:border-slate-600 text-center tabular-nums text-[#14532d] dark:text-emerald-300 whitespace-nowrap">
                    {formatINR(summary.totalCost)}
                  </td>
                  <td className="px-3 py-2.5 border border-[#475569] dark:border-slate-600 text-center text-[11px]">
                    {summary.missingCostCount > 0 ? (
                      <span className="text-[#b91c1c] dark:text-rose-300">
                        {summary.missingCostCount} COST NOT UPDATED
                      </span>
                    ) : (
                      <span className="text-[#14532d] dark:text-emerald-300">All Costs Updated</span>
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
