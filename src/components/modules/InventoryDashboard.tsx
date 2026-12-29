import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  InventoryItem,
  MaterialRequest,
  StockTransaction,
} from '../../types';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Download,
  Flame,
  PackagePlus,
  Search,
  TrendingDown,
} from 'lucide-react';

type TimeframeKey = 'all' | 'this_month' | 'last_30' | 'last_7';
type SectionFocus = 'all' | 'most_consumed' | 'low_consumed' | 'low_stock' | 'most_required';

interface InventoryDashboardProps {
  inventory: InventoryItem[];
  transactions: StockTransaction[];
  requests: MaterialRequest[];
  inventoryCategories: string[];
  canEditLedger: boolean;
  onQuickRestock: (item: {
    inventoryId?: string;
    materialCode: string;
    materialName: string;
    category: string;
    unit: string;
    currentStock: number;
    reorderLevel: number;
    suggestedRestockQty: number;
    rackLocation: string;
  }) => void;
  onInspectInLedger: (materialCode: string) => void;
  onInspectInMaster: (materialCode: string) => void;
  onNotify: (message: string) => void;
}

interface MaterialAnalyticsRow {
  key: string;
  inventoryId?: string;
  materialCode: string;
  sapCode?: string;
  materialName: string;
  specification?: string;
  category: string;
  unit: string;
  unitCost: number;
  currentStock: number;
  minimumStock: number;
  openingStock: number;
  receivedStock: number;
  rackLocation: string;
  consumedQty: number;
  issueCount: number;
  consumedValue: number;
  requestedQty: number;
  pendingRequestQty: number;
  requestCount: number;
  openRequestCount: number;
  shortfall: number;
  netRequiredQty: number;
  suggestedRestockQty: number;
  stockValue: number;
  stockHealthRatio: number;
  isOutOfStock: boolean;
  isLowStock: boolean;
}

const getTodayIso = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const isDateInTimeframe = (isoOrDate: string | undefined, timeframe: TimeframeKey): boolean => {
  if (timeframe === 'all') return true;
  if (!isoOrDate) return false;
  const datePart = isoOrDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return true;

  const now = new Date();
  const todayStr = getTodayIso();

  if (timeframe === 'this_month') {
    return datePart.slice(0, 7) === todayStr.slice(0, 7);
  }

  const parsed = new Date(`${datePart}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return true;
  const diffDays = (now.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24);
  if (timeframe === 'last_7') return diffDays <= 7;
  if (timeframe === 'last_30') return diffDays <= 30;
  return true;
};

export const InventoryDashboard: React.FC<InventoryDashboardProps> = ({
  inventory,
  transactions,
  requests,
  inventoryCategories,
  canEditLedger,
  onQuickRestock,
  onInspectInLedger,
  onInspectInMaster,
  onNotify,
}) => {
  const [timeframe, setTimeframe] = useState<TimeframeKey>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sectionFocus, setSectionFocus] = useState<SectionFocus>('all');

  const analytics = useMemo<MaterialAnalyticsRow[]>(() => {
    const map = new Map<string, MaterialAnalyticsRow>();

    // 1. Seed from Stock Master
    inventory.forEach((item) => {
      const key = item.materialCode.trim().toLowerCase();
      const cost = item.unitCost !== undefined && Number.isFinite(item.unitCost) ? item.unitCost : 0;
      const shortfall = Math.max(0, item.minimumStock - item.currentStock);
      map.set(key, {
        key,
        inventoryId: item.id,
        materialCode: item.materialCode,
        sapCode: item.sapCode,
        materialName: item.materialName,
        specification: item.specification,
        category: item.category || 'Uncategorized',
        unit: item.unit || 'PCS',
        unitCost: cost,
        currentStock: item.currentStock,
        minimumStock: item.minimumStock,
        openingStock: item.openingStock,
        receivedStock: item.receivedStock,
        rackLocation: item.rackLocation || 'Central Store',
        consumedQty: timeframe === 'all' ? Math.max(0, item.issuedStock || 0) : 0,
        issueCount: 0,
        consumedValue: 0,
        requestedQty: 0,
        pendingRequestQty: 0,
        requestCount: 0,
        openRequestCount: 0,
        shortfall,
        netRequiredQty: 0,
        suggestedRestockQty: 0,
        stockValue: cost * item.currentStock,
        stockHealthRatio:
          item.minimumStock > 0 ? item.currentStock / item.minimumStock : item.currentStock > 0 ? 2 : 0,
        isOutOfStock: item.currentStock <= 0,
        isLowStock: item.currentStock <= item.minimumStock,
      });
    });

    // 2. Aggregate outward consumption from Store Ledger
    const ledgerOutByKey = new Map<string, { qty: number; count: number }>();
    transactions.forEach((tx) => {
      const txDate = tx.transactionDate || tx.timestamp;
      if (!isDateInTimeframe(txDate, timeframe)) return;

      const isOut =
        tx.movement === 'Out' ||
        (!tx.movement && tx.transactionType === 'Issue');
      if (!isOut) return;
      if (tx.status === 'Pending EQ Manager' || tx.status === 'Rejected') return;

      const key = tx.materialCode.trim().toLowerCase();
      if (!key) return;

      const qty = Math.max(0, Number(tx.quantity) || 0);
      const prev = ledgerOutByKey.get(key) || { qty: 0, count: 0 };
      ledgerOutByKey.set(key, { qty: prev.qty + qty, count: prev.count + 1 });

      if (!map.has(key)) {
        const balance = Math.max(0, Number(tx.balanceAfter) || 0);
        map.set(key, {
          key,
          materialCode: tx.materialCode,
          materialName: tx.materialName || tx.materialCode,
          specification: tx.specification && tx.specification !== '-' ? tx.specification : undefined,
          category: tx.classification && tx.classification !== '-' ? tx.classification : 'Uncategorized',
          unit: tx.unit || 'PCS',
          unitCost: 0,
          currentStock: balance,
          minimumStock: 10,
          openingStock: balance + qty,
          receivedStock: 0,
          rackLocation: tx.area || 'Central Store',
          consumedQty: 0,
          issueCount: 0,
          consumedValue: 0,
          requestedQty: 0,
          pendingRequestQty: 0,
          requestCount: 0,
          openRequestCount: 0,
          shortfall: Math.max(0, 10 - balance),
          netRequiredQty: 0,
          suggestedRestockQty: 0,
          stockValue: 0,
          stockHealthRatio: balance / 10,
          isOutOfStock: balance <= 0,
          isLowStock: balance <= 10,
        });
      }
    });

    ledgerOutByKey.forEach((stats, key) => {
      const row = map.get(key);
      if (!row) return;
      row.issueCount = stats.count;
      row.consumedQty =
        timeframe === 'all' ? Math.max(row.consumedQty, stats.qty) : stats.qty;
    });

    // 3. Aggregate Material Requests demand (total requested + open/pending demand)
    requests.forEach((req) => {
      if (req.status === 'Rejected') return;
      if (!isDateInTimeframe(req.createdAt, timeframe)) return;

      const isOpen =
        req.status === 'Pending Store Review' ||
        req.status === 'Pending Equipment Incharge Approval' ||
        req.status === 'Pending Manager Approval' ||
        req.status === 'Approved';

      const reqItems =
        Array.isArray(req.items) && req.items.length > 0
          ? req.items
          : req.materialCode
          ? [
              {
                id: req.id,
                materialCode: req.materialCode,
                materialName: req.materialName || req.materialCode,
                requestedQty: req.requestedQty || 0,
                issuedQty: req.issuedQty || 0,
                unit: 'PCS',
              },
            ]
          : [];

      reqItems.forEach((ri) => {
        const key = (ri.materialCode || '').trim().toLowerCase();
        if (!key) return;
        const reqQty = Math.max(0, Number(ri.requestedQty) || 0);
        const pendingQty = isOpen
          ? Math.max(0, reqQty - Math.max(0, Number(ri.issuedQty) || 0))
          : 0;

        let row = map.get(key);
        if (!row) {
          row = {
            key,
            materialCode: ri.materialCode,
            materialName: ri.materialName || ri.materialCode,
            category: ri.category || 'Uncategorized',
            unit: ri.unit || 'PCS',
            unitCost: 0,
            currentStock: 0,
            minimumStock: 10,
            openingStock: 0,
            receivedStock: 0,
            rackLocation: 'Central Store',
            consumedQty: 0,
            issueCount: 0,
            consumedValue: 0,
            requestedQty: 0,
            pendingRequestQty: 0,
            requestCount: 0,
            openRequestCount: 0,
            shortfall: 10,
            netRequiredQty: 0,
            suggestedRestockQty: 0,
            stockValue: 0,
            stockHealthRatio: 0,
            isOutOfStock: true,
            isLowStock: true,
          };
          map.set(key, row);
        }

        row.requestedQty += reqQty;
        row.requestCount += 1;
        if (isOpen && pendingQty > 0) {
          row.pendingRequestQty += pendingQty;
          row.openRequestCount += 1;
        }
      });
    });

    // 4. Finalize derived values (consumed value, net required qty, restock qty)
    const rows = Array.from(map.values());
    rows.forEach((row) => {
      row.consumedValue = row.unitCost * row.consumedQty;
      const safetyBuffer = Math.max(5, Math.ceil(row.minimumStock * 0.5));
      const pendingDeficit = Math.max(0, row.pendingRequestQty - row.currentStock);
      row.suggestedRestockQty = Math.max(
        row.shortfall > 0 || pendingDeficit > 0 ? Math.max(row.shortfall, pendingDeficit) + safetyBuffer : 0,
        row.isLowStock ? 1 : 0
      );
      // Net Requirement: combines direct request demand, pending unfulfilled orders, and stock shortfall
      row.netRequiredQty = Math.max(
        row.requestedQty + row.shortfall,
        row.pendingRequestQty + row.shortfall
      );
    });

    return rows;
  }, [inventory, transactions, requests, timeframe]);

  // Apply category + search filters
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return analytics.filter((row) => {
      if (categoryFilter !== 'All' && row.category !== categoryFilter) return false;
      if (q) {
        const hay = `${row.materialCode} ${row.sapCode || ''} ${row.materialName} ${
          row.specification || ''
        } ${row.category} ${row.rackLocation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analytics, categoryFilter, searchQuery]);

  // 1. Most Consumed Materials (descending by consumedQty, only items with consumption > 0)
  const mostConsumed = useMemo(() => {
    return [...filteredRows]
      .filter((r) => r.consumedQty > 0)
      .sort((a, b) => {
        if (b.consumedQty !== a.consumedQty) return b.consumedQty - a.consumedQty;
        return b.issueCount - a.issueCount;
      });
  }, [filteredRows]);

  // 2. Low / Least Consumed Materials (ascending by consumedQty, zero-consumed & slow-moving first; tie-break by highest idle shelf stock)
  const lowConsumed = useMemo(() => {
    const avgConsumption =
      filteredRows.length > 0
        ? filteredRows.reduce((s, r) => s + r.consumedQty, 0) / filteredRows.length
        : 0;
    const threshold = Math.max(5, Math.floor(avgConsumption * 0.4));
    const candidates = filteredRows.filter(
      (r) => r.consumedQty === 0 || r.consumedQty <= threshold
    );
    const base = candidates.length > 0 ? candidates : filteredRows;
    return [...base].sort((a, b) => {
      if (a.consumedQty !== b.consumedQty) return a.consumedQty - b.consumedQty;
      return b.currentStock - a.currentStock;
    });
  }, [filteredRows]);

  // 3. Low Stock Materials (at or below reorder level, out-of-stock first, then lowest ratio)
  const lowStockItems = useMemo(() => {
    return [...filteredRows]
      .filter((r) => r.isLowStock)
      .sort((a, b) => {
        if (a.isOutOfStock !== b.isOutOfStock) return a.isOutOfStock ? -1 : 1;
        if (a.stockHealthRatio !== b.stockHealthRatio) return a.stockHealthRatio - b.stockHealthRatio;
        return b.shortfall - a.shortfall;
      });
  }, [filteredRows]);

  // 4. Most Required Materials (highest request demand + pending urgency + reorder shortfall + fast burn)
  const mostRequired = useMemo(() => {
    return [...filteredRows]
      .filter(
        (r) =>
          r.requestedQty > 0 ||
          r.pendingRequestQty > 0 ||
          r.shortfall > 0 ||
          r.consumedQty > 0
      )
      .sort((a, b) => {
        const scoreA =
          a.pendingRequestQty * 3 +
          a.requestedQty * 2 +
          a.shortfall * 2 +
          a.consumedQty;
        const scoreB =
          b.pendingRequestQty * 3 +
          b.requestedQty * 2 +
          b.shortfall * 2 +
          b.consumedQty;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return b.requestCount - a.requestCount;
      });
  }, [filteredRows]);

  // Category Consumption vs Stock Summary
  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        category: string;
        skuCount: number;
        totalConsumed: number;
        totalStock: number;
        lowStockCount: number;
        totalRequested: number;
      }
    >();

    filteredRows.forEach((r) => {
      const cat = r.category || 'Uncategorized';
      const entry = map.get(cat) || {
        category: cat,
        skuCount: 0,
        totalConsumed: 0,
        totalStock: 0,
        lowStockCount: 0,
        totalRequested: 0,
      };
      entry.skuCount += 1;
      entry.totalConsumed += r.consumedQty;
      entry.totalStock += r.currentStock;
      if (r.isLowStock) entry.lowStockCount += 1;
      entry.totalRequested += r.requestedQty;
      map.set(cat, entry);
    });

    return Array.from(map.values()).sort((a, b) => b.totalConsumed - a.totalConsumed);
  }, [filteredRows]);

  const totalConsumedUnits = useMemo(
    () => filteredRows.reduce((sum, r) => sum + r.consumedQty, 0),
    [filteredRows]
  );
  const zeroConsumedCount = useMemo(
    () => filteredRows.filter((r) => r.consumedQty === 0).length,
    [filteredRows]
  );
  const idleShelfValue = useMemo(
    () => lowConsumed.reduce((sum, r) => sum + r.stockValue, 0),
    [lowConsumed]
  );
  const totalShortfallUnits = useMemo(
    () => lowStockItems.reduce((sum, r) => sum + r.shortfall, 0),
    [lowStockItems]
  );
  const totalPendingRequestedUnits = useMemo(
    () => filteredRows.reduce((sum, r) => sum + r.pendingRequestQty, 0),
    [filteredRows]
  );
  const totalRequestedUnits = useMemo(
    () => filteredRows.reduce((sum, r) => sum + r.requestedQty, 0),
    [filteredRows]
  );

  const topConsumedItem = mostConsumed[0];
  const topRequiredItem = mostRequired[0];
  const maxConsumedVal = mostConsumed[0]?.consumedQty || 1;
  const maxRequiredVal =
    mostRequired.reduce(
      (max, r) => Math.max(max, Math.max(r.requestedQty, r.shortfall, r.consumedQty)),
      1
    ) || 1;
  const maxCatConsumed = categoryBreakdown[0]?.totalConsumed || 1;

  const availableCategories = useMemo(() => {
    const set = new Set<string>(inventoryCategories);
    analytics.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return Array.from(set).sort();
  }, [inventoryCategories, analytics]);

  const handleExportDashboardExcel = () => {
    const wb = XLSX.utils.book_new();

    const summarySheet = XLSX.utils.json_to_sheet([
      { Metric: 'Total Cataloged Materials (Filtered)', Value: filteredRows.length },
      { Metric: 'Total Consumed Units', Value: totalConsumedUnits },
      { Metric: 'Top Most Consumed Material', Value: topConsumedItem ? `${topConsumedItem.materialCode} - ${topConsumedItem.materialName} (${topConsumedItem.consumedQty} ${topConsumedItem.unit})` : 'None' },
      { Metric: 'Low / Slow-Moving Materials', Value: lowConsumed.length },
      { Metric: 'Zero Consumed (Non-Moving) SKUs', Value: zeroConsumedCount },
      { Metric: 'Low Stock / Out-of-Stock SKUs', Value: lowStockItems.length },
      { Metric: 'Total Reorder Shortfall Units', Value: totalShortfallUnits },
      { Metric: 'Total Requested Units', Value: totalRequestedUnits },
      { Metric: 'Open / Pending Requested Units', Value: totalPendingRequestedUnits },
      { Metric: 'Top Most Required Material', Value: topRequiredItem ? `${topRequiredItem.materialCode} - ${topRequiredItem.materialName}` : 'None' },
    ]);
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Dashboard_Summary');

    const mapRow = (r: MaterialAnalyticsRow) => ({
      'Material Code': r.materialCode,
      'SAP Code': r.sapCode || '-',
      'Material Name': r.materialName,
      Category: r.category,
      Unit: r.unit,
      'Current Stock': r.currentStock,
      'Min / Reorder Level': r.minimumStock,
      Shortfall: r.shortfall,
      'Consumed Qty': r.consumedQty,
      'Issue Count': r.issueCount,
      'Requested Qty': r.requestedQty,
      'Pending Request Qty': r.pendingRequestQty,
      'Request Count': r.requestCount,
      'Suggested Restock Qty': r.suggestedRestockQty,
      'Unit Cost (INR)': r.unitCost || '',
      'Shelf Value (INR)': Number(r.stockValue.toFixed(2)),
      'Rack Location': r.rackLocation,
    });

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(mostConsumed.map(mapRow)),
      'Most_Consumed'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(lowConsumed.map(mapRow)),
      'Low_Consumed'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(lowStockItems.map(mapRow)),
      'Low_Stock'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(mostRequired.map(mapRow)),
      'Most_Required'
    );

    XLSX.writeFile(wb, `Store_Inventory_Dashboard_${getTodayIso()}.xlsx`);
    onNotify('Exported Store & Inventory Dashboard report (5 sheets) to Excel.');
  };

  const rowLimit = sectionFocus === 'all' ? 8 : 100;

  return (
    <div className="space-y-5">
      {/* Filter & Focus Control Bar */}
      <div className="bg-slate-850 p-3.5 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Timeframe Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-md border border-slate-800">
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'this_month', label: 'This Month' },
                { id: 'last_30', label: 'Last 30d' },
                { id: 'last_7', label: 'Last 7d' },
              ] as { id: TimeframeKey; label: string }[]
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  timeframe === tf.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {/* Section Focus Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-md border border-slate-800">
            {(
              [
                { id: 'all', label: 'All 4 Views' },
                { id: 'most_consumed', label: `Most Consumed (${mostConsumed.length})` },
                { id: 'low_consumed', label: `Low Consumed (${lowConsumed.length})` },
                { id: 'low_stock', label: `Low Stock (${lowStockItems.length})` },
                { id: 'most_required', label: `Most Required (${mostRequired.length})` },
              ] as { id: SectionFocus; label: string }[]
            ).map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSectionFocus(sec.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  sectionFocus === sec.id
                    ? 'bg-slate-800 text-white border border-slate-600'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {sec.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search material, SAP, rack..."
              className="pl-8 pr-3 py-1.5 w-52 bg-slate-900 border border-slate-700 rounded text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-amber-500"
          >
            <option value="All">All Categories ({availableCategories.length})</option>
            {availableCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportDashboardExcel}
            className="px-3 py-1.5 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/40 font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {/* 4 Executive Summary Highlights (Clicking any card focuses that view) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() =>
            setSectionFocus((prev) => (prev === 'most_consumed' ? 'all' : 'most_consumed'))
          }
          className={`text-left bg-slate-850 p-4 rounded-lg border transition-colors ${
            sectionFocus === 'most_consumed'
              ? 'border-amber-400/70 bg-slate-900'
              : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="font-semibold text-amber-300">Most Consumed Material</span>
            <Flame className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          {topConsumedItem ? (
            <>
              <div className="text-base font-bold text-white mt-1.5 truncate" title={topConsumedItem.materialName}>
                {topConsumedItem.materialName}
              </div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                <span className="text-xl font-bold text-amber-400">
                  {topConsumedItem.consumedQty.toLocaleString()} {topConsumedItem.unit}
                </span>
                <span className="text-[11px] text-slate-400">
                  {totalConsumedUnits > 0
                    ? `${Math.round((topConsumedItem.consumedQty / totalConsumedUnits) * 100)}% of total usage`
                    : ''}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 truncate">
                {topConsumedItem.materialCode} · {mostConsumed.length} active consuming SKU(s)
              </div>
            </>
          ) : (
            <div className="text-slate-500 mt-2">No outward consumption in selected period</div>
          )}
        </button>

        <button
          type="button"
          onClick={() =>
            setSectionFocus((prev) => (prev === 'low_consumed' ? 'all' : 'low_consumed'))
          }
          className={`text-left bg-slate-850 p-4 rounded-lg border transition-colors ${
            sectionFocus === 'low_consumed'
              ? 'border-cyan-400/70 bg-slate-900'
              : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="font-semibold text-cyan-300">Low / Non-Moving Materials</span>
            <TrendingDown className="w-4 h-4 text-cyan-400 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-cyan-300">{lowConsumed.length}</span>
            <span className="text-xs text-slate-400">slow-moving SKUs</span>
          </div>
          <div className="text-[11px] text-slate-300 mt-1 tabular-nums">
            {zeroConsumedCount} with zero consumption
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            Shelf Value Held: ₹{idleShelfValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setSectionFocus((prev) => (prev === 'low_stock' ? 'all' : 'low_stock'))
          }
          className={`text-left bg-slate-850 p-4 rounded-lg border transition-colors ${
            sectionFocus === 'low_stock'
              ? 'border-rose-400/70 bg-slate-900'
              : lowStockItems.length > 0
              ? 'border-rose-500/40 hover:border-rose-400/70'
              : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="font-semibold text-rose-300">Low Stock Materials</span>
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-rose-400">{lowStockItems.length}</span>
            <span className="text-xs text-slate-400">below reorder level</span>
          </div>
          <div className="text-[11px] text-rose-300 mt-1 tabular-nums">
            {lowStockItems.filter((i) => i.isOutOfStock).length} out of stock · Shortfall:{' '}
            {totalShortfallUnits.toLocaleString()} units
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Immediate replenishment recommended
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setSectionFocus((prev) => (prev === 'most_required' ? 'all' : 'most_required'))
          }
          className={`text-left bg-slate-850 p-4 rounded-lg border transition-colors ${
            sectionFocus === 'most_required'
              ? 'border-emerald-400/70 bg-slate-900'
              : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400">
            <span className="font-semibold text-emerald-300">Most Required Material</span>
            <BarChart3 className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          {topRequiredItem ? (
            <>
              <div className="text-base font-bold text-white mt-1.5 truncate" title={topRequiredItem.materialName}>
                {topRequiredItem.materialName}
              </div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                <span className="text-xl font-bold text-emerald-400">
                  {(topRequiredItem.requestedQty || topRequiredItem.shortfall || topRequiredItem.consumedQty).toLocaleString()}{' '}
                  {topRequiredItem.unit}
                </span>
                <span className="text-[11px] text-slate-400">
                  {topRequiredItem.requestCount > 0
                    ? `${topRequiredItem.requestCount} request(s)`
                    : 'high shop-floor demand'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                Open Pending: {totalPendingRequestedUnits.toLocaleString()} units across store
              </div>
            </>
          ) : (
            <div className="text-slate-500 mt-2">No material requests recorded yet</div>
          )}
        </button>
      </div>

      {/* Main 4 Analytics Quadrants */}
      <div
        className={`grid gap-5 ${
          sectionFocus === 'all' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {/* 1. MOST CONSUMED MATERIALS */}
        {(sectionFocus === 'all' || sectionFocus === 'most_consumed') && (
          <section className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">Most Consumed Materials</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Fast-moving spares &amp; consumables ranked by highest outward issues · Total:{' '}
                  <span className="text-amber-300 font-semibold tabular-nums">
                    {totalConsumedUnits.toLocaleString()} units
                  </span>
                </p>
              </div>
              {sectionFocus === 'all' && mostConsumed.length > rowLimit && (
                <button
                  type="button"
                  onClick={() => setSectionFocus('most_consumed')}
                  className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold whitespace-nowrap shrink-0"
                >
                  View all {mostConsumed.length}
                </button>
              )}
            </div>

            {mostConsumed.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                No outward material consumption recorded for the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3 w-10">#</th>
                      <th className="py-2.5 px-3">Material</th>
                      <th className="py-2.5 px-3 w-44">Consumption Volume</th>
                      <th className="py-2.5 px-3 text-right">Consumed</th>
                      <th className="py-2.5 px-3 text-right">On Shelf</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {mostConsumed.slice(0, rowLimit).map((row, idx) => {
                      const pctOfMax = Math.max(4, Math.round((row.consumedQty / maxConsumedVal) * 100));
                      const pctOfTotal =
                        totalConsumedUnits > 0
                          ? ((row.consumedQty / totalConsumedUnits) * 100).toFixed(1)
                          : '0.0';
                      return (
                        <tr key={row.key} className="hover:bg-slate-900/60">
                          <td className="py-2.5 px-3 text-slate-500 font-semibold tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-100">{row.materialName}</div>
                            <div className="text-[11px] text-slate-400">
                              <span className="text-amber-400/90">{row.materialCode}</span>
                              <span className="mx-1.5 text-slate-600">·</span>
                              <span>{row.category}</span>
                              {row.issueCount > 0 && (
                                <>
                                  <span className="mx-1.5 text-slate-600">·</span>
                                  <span className="tabular-nums">{row.issueCount} issues</span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-900 rounded-sm overflow-hidden">
                                <div
                                  className="h-full bg-amber-400 rounded-sm"
                                  style={{ width: `${pctOfMax}%` }}
                                />
                              </div>
                              <span className="text-[10px] text-slate-400 w-10 text-right tabular-nums">
                                {pctOfTotal}%
                              </span>
                            </div>
                            {row.consumedValue > 0 && (
                              <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                                Value: ₹{row.consumedValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            {row.consumedQty.toLocaleString()} {row.unit}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                              row.isLowStock ? 'text-rose-400' : 'text-slate-300'
                            }`}
                          >
                            {row.currentStock.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectInLedger(row.materialCode)}
                              className="text-[11px] text-slate-300 hover:text-amber-300 font-semibold inline-flex items-center gap-1"
                              title="View outward history in Store Ledger"
                            >
                              <span>Ledger</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* 2. LOW / LEAST CONSUMED MATERIALS */}
        {(sectionFocus === 'all' || sectionFocus === 'low_consumed') && (
          <section className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">Low &amp; Non-Moving Materials</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Zero-consumed and slow-moving items ·{' '}
                  <span className="text-cyan-300 font-semibold tabular-nums">
                    {zeroConsumedCount} zero usage
                  </span>{' '}
                  · Shelf value ₹{idleShelfValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </p>
              </div>
              {sectionFocus === 'all' && lowConsumed.length > rowLimit && (
                <button
                  type="button"
                  onClick={() => setSectionFocus('low_consumed')}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold whitespace-nowrap shrink-0"
                >
                  View all {lowConsumed.length}
                </button>
              )}
            </div>

            {lowConsumed.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                No slow-moving or non-moving materials match the active filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3">Material</th>
                      <th className="py-2.5 px-3">Movement State</th>
                      <th className="py-2.5 px-3 text-right">Consumed</th>
                      <th className="py-2.5 px-3 text-right">Idle Stock</th>
                      <th className="py-2.5 px-3 text-right">Shelf Value</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {lowConsumed.slice(0, rowLimit).map((row) => (
                      <tr key={row.key} className="hover:bg-slate-900/60">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-100">{row.materialName}</div>
                          <div className="text-[11px] text-slate-400">
                            <span className="text-cyan-300">{row.materialCode}</span>
                            <span className="mx-1.5 text-slate-600">·</span>
                            <span>{row.category}</span>
                            <span className="mx-1.5 text-slate-600">·</span>
                            <span>{row.rackLocation}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {row.consumedQty === 0 ? (
                            <span className="text-slate-400 font-semibold inline-flex items-center gap-1">
                              <ArrowDownRight className="w-3.5 h-3.5 text-slate-500" />
                              Non-Moving (0)
                            </span>
                          ) : (
                            <span className="text-cyan-300 font-semibold inline-flex items-center gap-1">
                              <TrendingDown className="w-3.5 h-3.5 text-cyan-400" />
                              Slow Moving
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-slate-300 tabular-nums whitespace-nowrap">
                          {row.consumedQty.toLocaleString()} {row.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-100 tabular-nums whitespace-nowrap">
                          {row.currentStock.toLocaleString()} {row.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300 tabular-nums whitespace-nowrap">
                          {row.stockValue > 0
                            ? `₹${row.stockValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onInspectInMaster(row.materialCode)}
                            className="text-[11px] text-slate-300 hover:text-cyan-300 font-semibold inline-flex items-center gap-1"
                            title="Inspect item in Stock Master"
                          >
                            <span>Master</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* 3. LOW STOCK MATERIALS */}
        {(sectionFocus === 'all' || sectionFocus === 'low_stock') && (
          <section className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">Low Stock &amp; Reorder Priority</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Materials at or below minimum stock level ·{' '}
                  <span className="text-rose-400 font-semibold tabular-nums">
                    {lowStockItems.length} item(s) flagged
                  </span>
                </p>
              </div>
              {sectionFocus === 'all' && lowStockItems.length > rowLimit && (
                <button
                  type="button"
                  onClick={() => setSectionFocus('low_stock')}
                  className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold whitespace-nowrap shrink-0"
                >
                  View all {lowStockItems.length}
                </button>
              )}
            </div>

            {lowStockItems.length === 0 ? (
              <div className="p-8 text-center text-emerald-400/90">
                All materials are currently above their configured minimum stock levels.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3">Material</th>
                      <th className="py-2.5 px-3 w-40">Stock vs Min</th>
                      <th className="py-2.5 px-3 text-right">Shortfall</th>
                      <th className="py-2.5 px-3 text-right">Order Qty</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {lowStockItems.slice(0, rowLimit).map((row) => {
                      const fillPct =
                        row.minimumStock > 0
                          ? Math.min(100, Math.max(0, Math.round((row.currentStock / row.minimumStock) * 100)))
                          : 0;
                      return (
                        <tr key={row.key} className="hover:bg-slate-900/60">
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-100">{row.materialName}</div>
                            <div className="text-[11px] text-slate-400">
                              <span className="text-rose-300 font-semibold">
                                {row.isOutOfStock ? 'OUT OF STOCK' : 'LOW STOCK'}
                              </span>
                              <span className="mx-1.5 text-slate-600">·</span>
                              <span>{row.materialCode}</span>
                              <span className="mx-1.5 text-slate-600">·</span>
                              <span>{row.rackLocation}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                              <span className="font-bold text-rose-400">
                                {row.currentStock} {row.unit}
                              </span>
                              <span className="text-slate-400">Min {row.minimumStock}</span>
                            </div>
                            <div className="h-2 bg-slate-900 rounded-sm overflow-hidden">
                              <div
                                className={`h-full rounded-sm ${
                                  row.isOutOfStock ? 'bg-rose-500' : 'bg-amber-400'
                                }`}
                                style={{ width: `${Math.max(row.isOutOfStock ? 0 : 6, fillPct)}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-rose-400 tabular-nums whitespace-nowrap">
                            {row.shortfall > 0 ? `-${row.shortfall}` : 'At Min'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
                            +{row.suggestedRestockQty} {row.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {canEditLedger ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onQuickRestock({
                                    inventoryId: row.inventoryId,
                                    materialCode: row.materialCode,
                                    materialName: row.materialName,
                                    category: row.category,
                                    unit: row.unit,
                                    currentStock: row.currentStock,
                                    reorderLevel: row.minimumStock,
                                    suggestedRestockQty: Math.max(1, row.suggestedRestockQty),
                                    rackLocation: row.rackLocation,
                                  })
                                }
                                className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-semibold inline-flex items-center gap-1 transition-colors"
                              >
                                <PackagePlus className="w-3 h-3" />
                                <span>Restock</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onInspectInMaster(row.materialCode)}
                                className="text-[11px] text-slate-300 hover:text-white font-semibold"
                              >
                                View
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* 4. MOST REQUIRED MATERIALS */}
        {(sectionFocus === 'all' || sectionFocus === 'most_required') && (
          <section className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">Most Required Materials (Highest Demand)</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Ranked by Material Request volume, pending open demand &amp; reorder shortfall ·{' '}
                  <span className="text-emerald-300 font-semibold tabular-nums">
                    {totalRequestedUnits.toLocaleString()} requested
                  </span>
                </p>
              </div>
              {sectionFocus === 'all' && mostRequired.length > rowLimit && (
                <button
                  type="button"
                  onClick={() => setSectionFocus('most_required')}
                  className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold whitespace-nowrap shrink-0"
                >
                  View all {mostRequired.length}
                </button>
              )}
            </div>

            {mostRequired.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                No material demand or requests recorded yet for the selected period.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3 w-10">#</th>
                      <th className="py-2.5 px-3">Material &amp; Demand Driver</th>
                      <th className="py-2.5 px-3 text-right">Requested</th>
                      <th className="py-2.5 px-3 text-right">Pending</th>
                      <th className="py-2.5 px-3 text-right">On Shelf</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {mostRequired.slice(0, rowLimit).map((row, idx) => {
                      const demandSignal = Math.max(row.requestedQty, row.shortfall, row.consumedQty);
                      const barPct = Math.max(6, Math.round((demandSignal / maxRequiredVal) * 100));
                      const driverLabel =
                        row.pendingRequestQty > 0
                          ? `${row.openRequestCount} open request(s)`
                          : row.requestCount > 0
                          ? `${row.requestCount} material request(s)`
                          : row.shortfall > 0
                          ? `Reorder shortfall (-${row.shortfall})`
                          : `High line consumption (${row.consumedQty})`;
                      return (
                        <tr key={row.key} className="hover:bg-slate-900/60">
                          <td className="py-2.5 px-3 text-slate-500 font-semibold tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-100">{row.materialName}</div>
                            <div className="text-[11px] text-slate-400">
                              <span className="text-emerald-300">{row.materialCode}</span>
                              <span className="mx-1.5 text-slate-600">·</span>
                              <span>{driverLabel}</span>
                            </div>
                            <div className="mt-1.5 h-1.5 bg-slate-900 rounded-sm overflow-hidden max-w-[220px]">
                              <div
                                className="h-full bg-emerald-400 rounded-sm"
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-300 tabular-nums whitespace-nowrap">
                            {row.requestedQty.toLocaleString()} {row.unit}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                              row.pendingRequestQty > 0 ? 'text-amber-300' : 'text-slate-500'
                            }`}
                          >
                            {row.pendingRequestQty > 0
                              ? `${row.pendingRequestQty.toLocaleString()} ${row.unit}`
                              : '0'}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                              row.currentStock < row.pendingRequestQty || row.isLowStock
                                ? 'text-rose-400'
                                : 'text-slate-300'
                            }`}
                          >
                            {row.currentStock.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {canEditLedger &&
                            (row.isLowStock || row.currentStock < row.pendingRequestQty) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onQuickRestock({
                                    inventoryId: row.inventoryId,
                                    materialCode: row.materialCode,
                                    materialName: row.materialName,
                                    category: row.category,
                                    unit: row.unit,
                                    currentStock: row.currentStock,
                                    reorderLevel: row.minimumStock,
                                    suggestedRestockQty: Math.max(
                                      1,
                                      row.suggestedRestockQty,
                                      row.pendingRequestQty - row.currentStock + 5
                                    ),
                                    rackLocation: row.rackLocation,
                                  })
                                }
                                className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 font-semibold inline-flex items-center gap-1 transition-colors"
                              >
                                <PackagePlus className="w-3 h-3" />
                                <span>Restock</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onInspectInMaster(row.materialCode)}
                                className="text-[11px] text-slate-300 hover:text-emerald-300 font-semibold inline-flex items-center gap-1"
                              >
                                <span>Master</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      {/* Category-Wise Consumption & Stock Health Overview */}
      {categoryBreakdown.length > 0 && (
        <section className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">Category Consumption &amp; Stock Health</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Click any category row to filter the entire dashboard to that classification
              </p>
            </div>
            {categoryFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setCategoryFilter('All')}
                className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold"
              >
                Reset category filter
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 text-[11px]">
                <tr>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-3 text-right">SKUs</th>
                  <th className="py-2.5 px-4 w-64">Relative Consumption</th>
                  <th className="py-2.5 px-3 text-right">Total Consumed</th>
                  <th className="py-2.5 px-3 text-right">Total Requested</th>
                  <th className="py-2.5 px-3 text-right">Stock on Shelf</th>
                  <th className="py-2.5 px-4 text-right">Low Stock SKUs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-200">
                {categoryBreakdown.map((cat) => {
                  const pct =
                    cat.totalConsumed > 0
                      ? Math.max(4, Math.round((cat.totalConsumed / maxCatConsumed) * 100))
                      : 0;
                  return (
                    <tr
                      key={cat.category}
                      onClick={() =>
                        setCategoryFilter((prev) =>
                          prev === cat.category ? 'All' : cat.category
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        categoryFilter === cat.category
                          ? 'bg-amber-500/10'
                          : 'hover:bg-slate-900/60'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-semibold text-slate-100">{cat.category}</td>
                      <td className="py-2.5 px-3 text-right text-slate-400 tabular-nums">
                        {cat.skuCount}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="h-2 bg-slate-900 rounded-sm overflow-hidden">
                          <div
                            className="h-full bg-amber-400 rounded-sm"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-amber-300 tabular-nums">
                        {cat.totalConsumed.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-emerald-300 tabular-nums">
                        {cat.totalRequested.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200 tabular-nums">
                        {cat.totalStock.toLocaleString()}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-bold tabular-nums ${
                          cat.lowStockCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {cat.lowStockCount > 0 ? `${cat.lowStockCount} Low` : 'Healthy'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
