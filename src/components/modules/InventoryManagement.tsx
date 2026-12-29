import React, { useState, useMemo, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import {
  CategoryApprovalPolicy,
  InventoryItem,
  StockTransaction,
} from '../../types';
import { getPolicyMeta } from '../../utils/categoryPermissions';
import { InventoryDashboard } from './InventoryDashboard';
import {
  Plus,
  AlertTriangle,
  Search,
  Calendar,
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  Trash2,
  Tag,
  X,
  ChevronDown,
  Pencil,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  Filter,
  ShieldCheck,
  ShieldAlert,
  Check,
  BellRing,
  SlidersHorizontal,
  PackagePlus,
  ChevronUp,
  BarChart3,
  Image as ImageIcon,
} from 'lucide-react';
import { MaterialImageModal, MaterialPreviewInfo } from '../common/MaterialImageModal';
import { compressImageFile } from '../../utils/imageCompress';
import { LocalBulkImportModal } from '../inventory/LocalBulkImportModal';
import { ConsumptionReport } from '../inventory/ConsumptionReport';

type LedgerColumnKey =
  | 'date'
  | 'month'
  | 'shift'
  | 'materialCode'
  | 'materialName'
  | 'specification'
  | 'classification'
  | 'currentStock'
  | 'qty'
  | 'unit'
  | 'movement'
  | 'newOrReplacement'
  | 'status'
  | 'area'
  | 'department'
  | 'applicant'
  | 'givenBy';

type ReorderSeverity = 'out_of_stock' | 'low_stock' | 'ok';

interface NormalizedLedgerRow {
  tx: StockTransaction;
  date: string;
  month: string;
  shift: string;
  materialCode: string;
  materialName: string;
  specification: string;
  classification: string;
  currentStock: string;
  qty: string;
  unit: string;
  movement: 'In' | 'Out' | 'Adjustment';
  newOrReplacement: string;
  status: string;
  area: string;
  department: string;
  applicant: string;
  givenBy: string;
  reorderLevel: number;
  reorderState: ReorderSeverity;
  isBelowReorder: boolean;
  liveStock: number;
  matchedInventoryId?: string;
}

interface ReorderAlertItem {
  key: string;
  inventoryId?: string;
  materialCode: string;
  sapCode?: string;
  materialName: string;
  category: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  shortfall: number;
  suggestedRestockQty: number;
  rackLocation: string;
  severity: 'out_of_stock' | 'low_stock';
  source: 'stock_master' | 'ledger_only';
  flaggedLedgerCount: number;
}

const LEDGER_COLUMNS: {
  key: LedgerColumnKey;
  label: string;
  minWidth: string;
  align?: 'left' | 'right' | 'center';
}[] = [
  { key: 'date', label: 'Date', minWidth: 'min-w-[108px]' },
  { key: 'month', label: 'Month', minWidth: 'min-w-[92px]' },
  { key: 'shift', label: 'Shift', minWidth: 'min-w-[98px]' },
  { key: 'materialCode', label: 'Material Code', minWidth: 'min-w-[126px]' },
  { key: 'materialName', label: 'Material Name', minWidth: 'min-w-[205px]' },
  { key: 'specification', label: 'Specification', minWidth: 'min-w-[195px]' },
  { key: 'classification', label: 'Classification', minWidth: 'min-w-[130px]' },
  { key: 'currentStock', label: 'Current Stock', minWidth: 'min-w-[112px]', align: 'right' },
  { key: 'qty', label: 'Qty', minWidth: 'min-w-[78px]', align: 'right' },
  { key: 'unit', label: 'Unit', minWidth: 'min-w-[76px]', align: 'center' },
  { key: 'movement', label: 'Movement (In/Out)', minWidth: 'min-w-[132px]', align: 'center' },
  { key: 'newOrReplacement', label: 'New/Replacement', minWidth: 'min-w-[134px]', align: 'center' },
  { key: 'status', label: 'Status', minWidth: 'min-w-[106px]', align: 'center' },
  { key: 'area', label: 'Area', minWidth: 'min-w-[155px]' },
  { key: 'department', label: 'Department', minWidth: 'min-w-[118px]' },
  { key: 'applicant', label: 'Applicant', minWidth: 'min-w-[140px]' },
  { key: 'givenBy', label: 'Given By', minWidth: 'min-w-[168px]' },
];

const STANDARD_DEPARTMENTS = ['Equipment', 'Production', 'Quality', 'Process', 'IE', 'TRC', 'Store'];

const formatMonthFromDate = (dateStr: string): string => {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return '-';
  const [year, monthStr] = dateStr.slice(0, 10).split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Math.max(0, Math.min(11, parseInt(monthStr, 10) - 1));
  return `${months[idx]}-${year}`;
};

const getTodayIso = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const parseExcelDateValue = (raw: unknown, fallbackDate: string): string => {
  if (raw === undefined || raw === null || raw === '') return fallbackDate;
  if (typeof raw === 'number' && raw > 20000 && raw < 90000) {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallbackDate;
};

export const InventoryManagement: React.FC = () => {
  const {
    inventory,
    inventoryCategories,
    getCategoryApprovalPolicy,
    setCategoryApprovalPolicy,
    addInventoryCategory,
    removeInventoryCategory,
    transactions,
    requests,
    addInventoryItem,
    updateInventoryItem,
    deleteInventoryItem,
    deleteInventoryItems,
    importInventoryMasterExcel,
    adjustInventoryStock,
    addStockTransaction,
    updateStockTransaction,
    deleteStockTransaction,
    approveLedgerEntryByEqManager,
    importStockTransactions,
    plantSheds,
    employees,
    users,
    currentUser,
    hasPermission,
  } = useApp();

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('All');
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'master' | 'transactions' | 'consumption' | 'import_by_date'>('dashboard');

  // Store Ledger Filters & Excel Column Auto-Filters
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [transactionDateFilter, setTransactionDateFilter] = useState<string>('');
  const [movementQuickFilter, setMovementQuickFilter] = useState<'All' | 'In' | 'Out'>('All');
  const [showReorderOnly, setShowReorderOnly] = useState(false);
  const [columnFilters, setColumnFilters] = useState<Partial<Record<LedgerColumnKey, string>>>({});
  const [openFilterCol, setOpenFilterCol] = useState<LedgerColumnKey | null>(null);
  const [filterMenuSearch, setFilterMenuSearch] = useState('');
  const [ledgerFeedback, setLedgerFeedback] = useState<string | null>(null);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);
  const [confirmDeleteMasterItem, setConfirmDeleteMasterItem] = useState<InventoryItem | null>(null);
  const [selectedMasterIds, setSelectedMasterIds] = useState<string[]>([]);
  const [confirmBulkDeleteMaster, setConfirmBulkDeleteMaster] = useState(false);
  const [showLocalBulkImport, setShowLocalBulkImport] = useState(false);

  // Automated Reorder-Level Alert System State
  const [defaultReorderLevel, setDefaultReorderLevel] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('ail_dixon_default_reorder_level');
      const parsed = saved ? parseInt(saved, 10) : 10;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 10;
    } catch {
      return 10;
    }
  });
  const [autoAlertsEnabled, setAutoAlertsEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ail_dixon_auto_reorder_alerts');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [showAlertsExpanded, setShowAlertsExpanded] = useState(false);
  const [showReorderSettings, setShowReorderSettings] = useState(false);
  const [acknowledgedAlerts, setAcknowledgedAlerts] = useState<Record<string, number>>({});
  const [editingReorderId, setEditingReorderId] = useState<string | null>(null);
  const [editingReorderDraft, setEditingReorderDraft] = useState<string>('');

  useEffect(() => {
    try {
      localStorage.setItem('ail_dixon_default_reorder_level', String(defaultReorderLevel));
    } catch {
      // ignore storage errors
    }
  }, [defaultReorderLevel]);

  useEffect(() => {
    try {
      localStorage.setItem('ail_dixon_auto_reorder_alerts', String(autoAlertsEnabled));
    } catch {
      // ignore storage errors
    }
  }, [autoAlertsEnabled]);

  const filterDropdownRef = useRef<HTMLDivElement | null>(null);
  const ledgerFileInputRef = useRef<HTMLInputElement | null>(null);

  // Add / Edit Store Ledger Entry Modal
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txDate, setTxDate] = useState(getTodayIso());
  const [txMonth, setTxMonth] = useState(formatMonthFromDate(getTodayIso()));
  const [txShift, setTxShift] = useState('Day Shift');
  const [txMaterialCode, setTxMaterialCode] = useState('');
  const [txMaterialName, setTxMaterialName] = useState('');
  const [txSpecification, setTxSpecification] = useState('');
  const [txClassification, setTxClassification] = useState('');
  const [txCurrentStock, setTxCurrentStock] = useState<number>(0);
  const [txQty, setTxQty] = useState<number>(1);
  const [txUnit, setTxUnit] = useState('PCS');
  const [txMovement, setTxMovement] = useState<'In' | 'Out' | 'Adjustment'>('Out');
  const [txNewOrReplacement, setTxNewOrReplacement] = useState('Replacement');
  const [txStatus, setTxStatus] = useState('Issued');
  const [txArea, setTxArea] = useState('');
  const [txDepartment, setTxDepartment] = useState('Equipment');
  const [txApplicant, setTxApplicant] = useState('');
  const [txRemarks, setTxRemarks] = useState('');
  const [txRequestEqManagerOptional, setTxRequestEqManagerOptional] = useState(false);

  // Manual Categories Manager Modal
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newCategoryPolicy, setNewCategoryPolicy] = useState<'auto' | CategoryApprovalPolicy>('auto');

  // New / Edit Item Modal (Stock Master)
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [materialCode, setMaterialCode] = useState('');
  const [sapCode, setSapCode] = useState('');
  const [materialName, setMaterialName] = useState('');
  const [materialSpec, setMaterialSpec] = useState('');
  const [category, setCategory] = useState<string>('');
  const [unit, setUnit] = useState<string>('PCS');
  const [unitCost, setUnitCost] = useState<string>('');
  const [openingStock, setOpeningStock] = useState(50);
  const [minimumStock, setMinimumStock] = useState(15);
  const [rackLocation, setRackLocation] = useState('Rack A-02, Bin 01');
  const [materialImageUrl, setMaterialImageUrl] = useState<string>('');
  const [materialImageError, setMaterialImageError] = useState<string | null>(null);
  const [previewMaterial, setPreviewMaterial] = useState<MaterialPreviewInfo | null>(null);

  // Stock Adjustment Modal
  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [adjustQty, setAdjustQty] = useState(5);
  const [adjustReason, setAdjustReason] = useState('Physical audit variance');

  // Import Stock Data As Per Date Modal & State
  const [importDate, setImportDate] = useState(getTodayIso());
  const [importCsvText, setImportCsvText] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const canManageStore = hasPermission('MANAGE_INVENTORY');
  const canAdjust = hasPermission('ADJUST_STOCK');
  const canEditLedger = canManageStore || canAdjust;
  const isEqManager =
    hasPermission('MANAGER_APPROVAL') || hasPermission('EQUIPMENT_INCHARGE_APPROVAL');

  // Close column filter popover when clicking outside or pressing Escape
  useEffect(() => {
    if (!openFilterCol) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(e.target as Node)) {
        setOpenFilterCol(null);
        setFilterMenuSearch('');
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenFilterCol(null);
        setFilterMenuSearch('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openFilterCol]);

  const showToast = (msg: string) => {
    setLedgerFeedback(msg);
    setTimeout(() => setLedgerFeedback(null), 5000);
  };

  // Area & Applicant suggestions from plant sheds + roster
  const areaOptions = useMemo(() => {
    const list: string[] = ['Central Store'];
    plantSheds.forEach((s) => {
      list.push(s.name);
      s.lines.forEach((l) => list.push(`${s.name} · ${l}`));
    });
    return list;
  }, [plantSheds]);

  const applicantOptions = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.name) set.add(e.name);
    });
    users.forEach((u) => {
      if (u.name) set.add(u.name.replace(/\s*\([^)]*\)\s*$/, '').trim());
    });
    return Array.from(set).sort();
  }, [employees, users]);

  // Normalize all transactions into the 16 exact Store Ledger columns
  const normalizedLedgerRows = useMemo<NormalizedLedgerRow[]>(() => {
    const invByCode = new Map<string, InventoryItem>();
    inventory.forEach((item) => invByCode.set(item.materialCode.trim().toLowerCase(), item));

    return transactions.map((tx) => {
      const matched = invByCode.get(tx.materialCode.trim().toLowerCase());
      const dateVal = tx.transactionDate || tx.timestamp.slice(0, 10) || '-';
      const monthVal = tx.month || formatMonthFromDate(dateVal);
      const shiftVal = tx.shift || 'Day Shift';
      const movementVal: 'In' | 'Out' | 'Adjustment' =
        tx.movement ||
        (tx.transactionType === 'Receipt'
          ? 'In'
          : tx.transactionType === 'Issue'
          ? 'Out'
          : 'Adjustment');

      const specVal = tx.specification || matched?.specification || '-';
      const classVal = tx.classification || matched?.category || '-';
      const unitVal = tx.unit || matched?.unit || 'PCS';
      const newOrRepVal =
        tx.newOrReplacement ||
        (movementVal === 'In' ? 'New' : movementVal === 'Out' ? 'Replacement' : 'N/A');
      const statusVal =
        tx.status ||
        (movementVal === 'In' ? 'Received' : movementVal === 'Out' ? 'Issued' : 'Completed');
      const areaVal = tx.area || matched?.rackLocation || 'Central Store';
      const deptVal = tx.department || 'Equipment';
      const applicantVal = tx.applicant || tx.recipientName || tx.storeKeeperName || '-';
      const cleanGiverName = (tx.storeKeeperName || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
      const matchedGiverUser = users.find(
        (u) =>
          (tx.givenByEmployeeId && u.employeeId === tx.givenByEmployeeId) ||
          u.name.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase() === cleanGiverName.toLowerCase()
      );
      const giverLoginId = tx.givenByEmployeeId || matchedGiverUser?.employeeId;
      const givenByVal =
        tx.givenBy ||
        (cleanGiverName
          ? giverLoginId
            ? `${cleanGiverName} (${giverLoginId})`
            : cleanGiverName
          : '-');

      const reorderLevel = matched ? matched.minimumStock : defaultReorderLevel;
      const balanceNumeric = Number(tx.balanceAfter);
      const safeBalance = Number.isFinite(balanceNumeric) ? balanceNumeric : 0;
      const liveStock = matched ? matched.currentStock : safeBalance;
      const reorderState: ReorderSeverity = !autoAlertsEnabled
        ? 'ok'
        : safeBalance <= 0
        ? 'out_of_stock'
        : safeBalance <= reorderLevel
        ? 'low_stock'
        : 'ok';

      return {
        tx,
        date: dateVal,
        month: monthVal,
        shift: shiftVal,
        materialCode: tx.materialCode,
        materialName: tx.materialName,
        specification: specVal,
        classification: classVal,
        currentStock: String(tx.balanceAfter),
        qty: String(tx.quantity),
        unit: unitVal,
        movement: movementVal,
        newOrReplacement: newOrRepVal,
        status: statusVal,
        area: areaVal,
        department: deptVal,
        applicant: applicantVal,
        givenBy: givenByVal,
        reorderLevel,
        reorderState,
        isBelowReorder: reorderState !== 'ok',
        liveStock,
        matchedInventoryId: matched?.id,
      };
    });
  }, [transactions, inventory, users, defaultReorderLevel, autoAlertsEnabled]);

  // Automated Reorder-Level Alert Engine (monitors Stock Master + unmatched Store Ledger items)
  const reorderAlerts = useMemo<ReorderAlertItem[]>(() => {
    if (!autoAlertsEnabled) return [];

    const flaggedLedgerCountByCode = new Map<string, number>();
    const latestUnmatchedByCode = new Map<string, NormalizedLedgerRow>();
    const masterCodes = new Set(inventory.map((i) => i.materialCode.trim().toLowerCase()));

    normalizedLedgerRows.forEach((row) => {
      const codeKey = row.materialCode.trim().toLowerCase();
      if (row.isBelowReorder) {
        flaggedLedgerCountByCode.set(codeKey, (flaggedLedgerCountByCode.get(codeKey) || 0) + 1);
      }
      if (!masterCodes.has(codeKey)) {
        const prev = latestUnmatchedByCode.get(codeKey);
        if (!prev || row.tx.timestamp > prev.tx.timestamp) {
          latestUnmatchedByCode.set(codeKey, row);
        }
      }
    });

    const alerts: ReorderAlertItem[] = [];

    inventory.forEach((item) => {
      if (item.currentStock <= item.minimumStock) {
        const codeKey = item.materialCode.trim().toLowerCase();
        const shortfall = Math.max(0, item.minimumStock - item.currentStock);
        const safetyBuffer = Math.max(5, Math.ceil(item.minimumStock * 0.5));
        alerts.push({
          key: `master:${item.id}`,
          inventoryId: item.id,
          materialCode: item.materialCode,
          sapCode: item.sapCode,
          materialName: item.materialName,
          category: item.category,
          unit: item.unit,
          currentStock: item.currentStock,
          reorderLevel: item.minimumStock,
          shortfall,
          suggestedRestockQty: Math.max(1, shortfall + safetyBuffer),
          rackLocation: item.rackLocation || 'Central Store',
          severity: item.currentStock <= 0 ? 'out_of_stock' : 'low_stock',
          source: 'stock_master',
          flaggedLedgerCount: flaggedLedgerCountByCode.get(codeKey) || 0,
        });
      }
    });

    latestUnmatchedByCode.forEach((row, codeKey) => {
      const stockVal = Number(row.currentStock) || 0;
      if (stockVal <= defaultReorderLevel) {
        const shortfall = Math.max(0, defaultReorderLevel - stockVal);
        const safetyBuffer = Math.max(5, Math.ceil(defaultReorderLevel * 0.5));
        alerts.push({
          key: `ledger:${codeKey}`,
          materialCode: row.materialCode,
          materialName: row.materialName,
          category: row.classification !== '-' ? row.classification : 'Uncategorized',
          unit: row.unit,
          currentStock: stockVal,
          reorderLevel: defaultReorderLevel,
          shortfall,
          suggestedRestockQty: Math.max(1, shortfall + safetyBuffer),
          rackLocation: row.area || 'Central Store',
          severity: stockVal <= 0 ? 'out_of_stock' : 'low_stock',
          source: 'ledger_only',
          flaggedLedgerCount: flaggedLedgerCountByCode.get(codeKey) || 1,
        });
      }
    });

    return alerts.sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'out_of_stock' ? -1 : 1;
      const ratioA = a.currentStock / Math.max(1, a.reorderLevel);
      const ratioB = b.currentStock / Math.max(1, b.reorderLevel);
      if (ratioA !== ratioB) return ratioA - ratioB;
      return a.materialCode.localeCompare(b.materialCode);
    });
  }, [autoAlertsEnabled, inventory, normalizedLedgerRows, defaultReorderLevel]);

  // Active alerts (acknowledged alerts auto re-trigger if stock drops further)
  const activeReorderAlerts = useMemo(
    () =>
      reorderAlerts.filter((a) => {
        const ackStock = acknowledgedAlerts[a.key];
        return ackStock === undefined || a.currentStock < ackStock;
      }),
    [reorderAlerts, acknowledgedAlerts]
  );

  const acknowledgedAlertCount = reorderAlerts.length - activeReorderAlerts.length;
  const outOfStockAlertCount = reorderAlerts.filter((a) => a.severity === 'out_of_stock').length;
  const lowStockAlertCount = reorderAlerts.filter((a) => a.severity === 'low_stock').length;
  const flaggedLedgerRowCount = useMemo(
    () => normalizedLedgerRows.filter((r) => r.isBelowReorder).length,
    [normalizedLedgerRows]
  );

  // Unique value map per column for Excel auto-filter menus
  const columnUniqueValues = useMemo(() => {
    const map: Record<LedgerColumnKey, { value: string; count: number }[]> = {} as any;
    LEDGER_COLUMNS.forEach(({ key }) => {
      const counts = new Map<string, number>();
      normalizedLedgerRows.forEach((row) => {
        const val = row[key];
        counts.set(val, (counts.get(val) || 0) + 1);
      });
      map[key] = Array.from(counts.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true }));
    });
    return map;
  }, [normalizedLedgerRows]);

  // Filtered Store Ledger rows combining date filter, movement toggle, reorder alert toggle, search, and all column filters
  const filteredLedgerRows = useMemo(() => {
    return normalizedLedgerRows.filter((row) => {
      if (transactionDateFilter && row.date !== transactionDateFilter) return false;
      if (movementQuickFilter !== 'All' && row.movement !== movementQuickFilter) return false;
      if (showReorderOnly && !row.isBelowReorder) return false;

      for (const colKey of Object.keys(columnFilters) as LedgerColumnKey[]) {
        const expected = columnFilters[colKey];
        if (expected && row[colKey] !== expected) return false;
      }

      if (ledgerSearch.trim()) {
        const q = ledgerSearch.trim().toLowerCase();
        const combined = [
          row.date,
          row.month,
          row.shift,
          row.materialCode,
          row.materialName,
          row.specification,
          row.classification,
          row.currentStock,
          row.qty,
          row.unit,
          row.movement,
          row.newOrReplacement,
          row.status,
          row.area,
          row.department,
          row.applicant,
          row.givenBy,
          row.tx.remarks,
        ]
          .join(' ')
          .toLowerCase();
        if (!combined.includes(q)) return false;
      }

      return true;
    });
  }, [normalizedLedgerRows, transactionDateFilter, movementQuickFilter, showReorderOnly, columnFilters, ledgerSearch]);

  const activeColumnFilterCount = Object.values(columnFilters).filter(Boolean).length;
  const hasAnyLedgerFilter =
    activeColumnFilterCount > 0 ||
    Boolean(transactionDateFilter) ||
    movementQuickFilter !== 'All' ||
    showReorderOnly ||
    Boolean(ledgerSearch.trim());

  const clearAllLedgerFilters = () => {
    setColumnFilters({});
    setTransactionDateFilter('');
    setMovementQuickFilter('All');
    setShowReorderOnly(false);
    setLedgerSearch('');
    setOpenFilterCol(null);
  };

  // Ledger summary metrics for filtered rows
  const ledgerTotals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    filteredLedgerRows.forEach((r) => {
      const q = Number(r.qty) || 0;
      if (r.movement === 'In') totalIn += q;
      if (r.movement === 'Out') totalOut += q;
    });
    return { totalIn, totalOut };
  }, [filteredLedgerRows]);

  // Open Add Ledger Entry Modal
  const handleOpenAddLedger = () => {
    const today = getTodayIso();
    setEditingTxId(null);
    setTxDate(today);
    setTxMonth(formatMonthFromDate(today));
    setTxShift(new Date().getHours() >= 7 && new Date().getHours() < 19 ? 'Day Shift' : 'Night Shift');
    setTxMaterialCode('');
    setTxMaterialName('');
    setTxSpecification('');
    setTxClassification('');
    setTxCurrentStock(0);
    setTxQty(1);
    setTxUnit('PCS');
    setTxMovement('Out');
    setTxNewOrReplacement('Replacement');
    setTxStatus('Issued');
    setTxArea(plantSheds[0] ? `${plantSheds[0].name} · ${plantSheds[0].lines[0] || ''}` : 'Central Store');
    setTxDepartment('Equipment');
    setTxApplicant(currentUser.name.replace(/\s*\([^)]*\)\s*$/, '').trim());
    setTxRemarks('');
    setTxRequestEqManagerOptional(false);
    setShowLedgerModal(true);
  };

  // Open Edit Ledger Entry Modal
  const handleOpenEditLedger = (row: NormalizedLedgerRow) => {
    setEditingTxId(row.tx.id);
    setTxDate(row.date !== '-' ? row.date : getTodayIso());
    setTxMonth(row.month);
    setTxShift(row.shift);
    setTxMaterialCode(row.materialCode);
    setTxMaterialName(row.materialName);
    setTxSpecification(row.specification === '-' ? '' : row.specification);
    setTxClassification(row.classification === '-' ? '' : row.classification);
    setTxCurrentStock(Number(row.currentStock) || 0);
    setTxQty(Number(row.qty) || 0);
    setTxUnit(row.unit);
    setTxMovement(row.movement);
    setTxNewOrReplacement(row.newOrReplacement);
    setTxStatus(row.status);
    setTxArea(row.area);
    setTxDepartment(row.department);
    setTxApplicant(row.applicant === '-' ? '' : row.applicant);
    setTxRemarks(row.tx.remarks || '');
    setTxRequestEqManagerOptional(row.status === 'Pending EQ Manager');
    setShowLedgerModal(true);
  };

  // Auto-fill fields when selecting or typing a known Material Code
  const handleLedgerMaterialCodeChange = (code: string) => {
    setTxMaterialCode(code);
    const matched = inventory.find(
      (i) => i.materialCode.trim().toLowerCase() === code.trim().toLowerCase()
    );
    if (matched) {
      setTxMaterialName(matched.materialName);
      setTxSpecification(matched.specification || '');
      setTxClassification(matched.category || '');
      setTxCurrentStock(matched.currentStock);
      setTxUnit(matched.unit || 'PCS');
    }
  };

  const matchedModalInventory = useMemo(
    () =>
      inventory.find(
        (i) => i.materialCode.trim().toLowerCase() === txMaterialCode.trim().toLowerCase()
      ),
    [inventory, txMaterialCode]
  );

  const txEffectiveClassification = txClassification.trim() || matchedModalInventory?.category || '';
  const txCategoryPolicy: CategoryApprovalPolicy = getCategoryApprovalPolicy(txEffectiveClassification);
  const txRequiresEqManagerHold =
    !editingTxId &&
    txMovement === 'Out' &&
    ((txCategoryPolicy === 'mandatory' && !isEqManager) ||
      (txCategoryPolicy === 'optional' && txRequestEqManagerOptional));

  const projectedStock = useMemo(() => {
    const base = matchedModalInventory ? matchedModalInventory.currentStock : txCurrentStock;
    if (editingTxId) return txCurrentStock;
    if (txRequiresEqManagerHold) return base;
    const delta = txMovement === 'In' ? txQty : txMovement === 'Out' ? -txQty : 0;
    return Math.max(0, base + delta);
  }, [matchedModalInventory, txCurrentStock, txQty, txMovement, editingTxId, txRequiresEqManagerHold]);

  const modalReorderLevel = matchedModalInventory
    ? matchedModalInventory.minimumStock
    : defaultReorderLevel;

  const modalTriggersReorderAlert =
    autoAlertsEnabled &&
    !editingTxId &&
    !txRequiresEqManagerHold &&
    txMovement === 'Out' &&
    Boolean(txMaterialCode.trim()) &&
    projectedStock <= modalReorderLevel;

  // Quick Restock directly from an Automated Reorder Alert
  const handleQuickRestockFromAlert = (alert: ReorderAlertItem) => {
    const today = getTodayIso();
    const matched = alert.inventoryId
      ? inventory.find((i) => i.id === alert.inventoryId)
      : inventory.find((i) => i.materialCode.trim().toLowerCase() === alert.materialCode.trim().toLowerCase());

    setEditingTxId(null);
    setTxDate(today);
    setTxMonth(formatMonthFromDate(today));
    setTxShift(new Date().getHours() >= 7 && new Date().getHours() < 19 ? 'Day Shift' : 'Night Shift');
    setTxMaterialCode(alert.materialCode);
    setTxMaterialName(alert.materialName);
    setTxSpecification(matched?.specification || '');
    setTxClassification(alert.category);
    setTxCurrentStock(alert.currentStock);
    setTxQty(alert.suggestedRestockQty);
    setTxUnit(alert.unit || 'PCS');
    setTxMovement('In');
    setTxNewOrReplacement('New');
    setTxStatus('Received');
    setTxArea(alert.rackLocation || 'Central Store');
    setTxDepartment('Store');
    setTxApplicant(currentUser.name.replace(/\s*\([^)]*\)\s*$/, '').trim());
    setTxRemarks(`Auto-reorder restock (below reorder level ${alert.reorderLevel} ${alert.unit})`);
    setTxRequestEqManagerOptional(false);
    setActiveTab('transactions');
    setShowLedgerModal(true);
  };

  // Filter Store Ledger directly to a flagged item from the Reorder Alert drawer
  const handleFilterLedgerToAlertItem = (materialCode: string) => {
    setActiveTab('transactions');
    setShowReorderOnly(false);
    setColumnFilters({ materialCode });
  };

  // Export all flagged Reorder Alert items to Excel for procurement
  const handleExportReorderAlertsExcel = () => {
    const rows = reorderAlerts.map((a) => ({
      'Material Code': a.materialCode,
      'SAP Code': a.sapCode || '-',
      'Material Name': a.materialName,
      Category: a.category,
      'Current Stock': a.currentStock,
      'Reorder Level': a.reorderLevel,
      Shortfall: a.shortfall,
      'Suggested Restock Qty': a.suggestedRestockQty,
      Unit: a.unit,
      'Alert Status': a.severity === 'out_of_stock' ? 'OUT OF STOCK' : 'BELOW REORDER LEVEL',
      'Rack / Area': a.rackLocation,
      'Flagged Ledger Rows': a.flaggedLedgerCount,
      Source: a.source === 'stock_master' ? 'Stock Master' : 'Store Ledger',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 15 },
      { wch: 32 },
      { wch: 18 },
      { wch: 14 },
      { wch: 14 },
      { wch: 12 },
      { wch: 20 },
      { wch: 8 },
      { wch: 22 },
      { wch: 22 },
      { wch: 18 },
      { wch: 14 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Reorder Alerts');
    XLSX.writeFile(wb, `Reorder_Alerts_${getTodayIso()}.xlsx`);
    showToast(`Exported ${rows.length} automated reorder alert item(s) to Excel.`);
  };

  // Save inline Reorder Level update on a Stock Master item
  const handleSaveInlineReorderLevel = (inventoryId: string, materialCode: string) => {
    const parsed = Math.max(0, parseInt(editingReorderDraft, 10) || 0);
    updateInventoryItem(inventoryId, { minimumStock: parsed });
    setEditingReorderId(null);
    setEditingReorderDraft('');
    showToast(`Updated reorder level for ${materialCode} to ${parsed}.`);
  };

  const pendingEqManagerLedgerCount = useMemo(
    () => normalizedLedgerRows.filter((r) => r.status === 'Pending EQ Manager').length,
    [normalizedLedgerRows]
  );

  const handleSaveLedgerEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txMaterialCode.trim() || !txMaterialName.trim()) return;

    if (editingTxId) {
      updateStockTransaction(editingTxId, {
        transactionDate: txDate,
        month: txMonth.trim() || formatMonthFromDate(txDate),
        shift: txShift.trim() || 'Day Shift',
        materialCode: txMaterialCode.trim(),
        materialName: txMaterialName.trim(),
        specification: txSpecification.trim() || '-',
        classification: txClassification.trim() || '-',
        balanceAfter: txCurrentStock,
        quantity: txQty,
        unit: txUnit.trim() || 'PCS',
        movement: txMovement,
        newOrReplacement: txNewOrReplacement.trim() || 'N/A',
        status: txStatus.trim() || (txMovement === 'In' ? 'Received' : 'Issued'),
        area: txArea.trim() || 'Central Store',
        department: txDepartment.trim() || 'Equipment',
        applicant: txApplicant.trim() || currentUser.name,
        remarks: txRemarks.trim(),
      });
      showToast(`Updated Store Ledger entry for ${txMaterialCode.trim()}.`);
    } else {
      const resolvedStatus = txRequiresEqManagerHold
        ? 'Pending EQ Manager'
        : txStatus.trim() || (txMovement === 'In' ? 'Received' : 'Issued');

      addStockTransaction({
        transactionDate: txDate,
        month: txMonth.trim() || formatMonthFromDate(txDate),
        shift: txShift.trim() || 'Day Shift',
        materialCode: txMaterialCode.trim(),
        materialName: txMaterialName.trim(),
        specification: txSpecification.trim() || '-',
        classification: txClassification.trim() || '-',
        transactionType:
          txMovement === 'In' ? 'Receipt' : txMovement === 'Out' ? 'Issue' : 'Adjustment',
        movement: txMovement,
        quantity: txQty,
        unit: txUnit.trim() || 'PCS',
        balanceAfter: projectedStock,
        newOrReplacement: txNewOrReplacement.trim() || (txMovement === 'In' ? 'New' : 'Replacement'),
        status: resolvedStatus,
        eqManagerApprovalStatus: txRequiresEqManagerHold
          ? 'Pending EQ Manager'
          : txMovement === 'Out' && txCategoryPolicy === 'mandatory' && isEqManager
          ? 'Approved by EQ Manager'
          : 'Not Required',
        area: txArea.trim() || 'Central Store',
        department: txDepartment.trim() || 'Equipment',
        applicant: txApplicant.trim() || currentUser.name,
        recipientName: txApplicant.trim() || currentUser.name,
        remarks: txRemarks.trim() || `${txMovement} (${txNewOrReplacement}) · ${txArea}`,
      });
      if (txRequiresEqManagerHold) {
        showToast(
          `Logged ${txMaterialCode.trim()} as Pending EQ Manager permission (stock held until approved).`
        );
      } else if (modalTriggersReorderAlert) {
        showToast(
          `REORDER ALERT: ${txMaterialCode.trim()} dropped to ${projectedStock} ${txUnit} (Reorder Level: ${modalReorderLevel}). Item flagged in Store Ledger.`
        );
      } else {
        showToast(`Added ${txMovement} ledger entry for ${txMaterialCode.trim()} (${txQty} ${txUnit}).`);
      }
    }
    setShowLedgerModal(false);
  };

  // Export Store Ledger to Excel (.xlsx) in the EXACT 16-column template
  const handleExportLedgerExcel = () => {
    const rows = filteredLedgerRows.map((r) => ({
      Date: r.date,
      Month: r.month,
      Shift: r.shift,
      'Material Code': r.materialCode,
      'Material Name': r.materialName,
      Specification: r.specification,
      Classification: r.classification,
      'Current Stock': Number(r.currentStock) || 0,
      Qty: Number(r.qty) || 0,
      Unit: r.unit,
      'Movement (In/Out)': r.movement,
      'New/Replacement': r.newOrReplacement,
      Status: r.status,
      Area: r.area,
      Department: r.department,
      Applicant: r.applicant,
      'Given By': r.givenBy,
    }));

    const ws = XLSX.utils.json_to_sheet(rows, {
      header: LEDGER_COLUMNS.map((c) => c.label),
    });
    ws['!cols'] = [
      { wch: 13 },
      { wch: 11 },
      { wch: 12 },
      { wch: 16 },
      { wch: 30 },
      { wch: 28 },
      { wch: 18 },
      { wch: 14 },
      { wch: 9 },
      { wch: 8 },
      { wch: 18 },
      { wch: 17 },
      { wch: 13 },
      { wch: 24 },
      { wch: 15 },
      { wch: 20 },
      { wch: 24 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Store Ledger');
    XLSX.writeFile(wb, `Store_Ledger_${getTodayIso()}.xlsx`);
    showToast(`Exported ${rows.length} Store Ledger row(s) to Excel.`);
  };

  // Download Blank 16-Column Store Ledger Excel Template
  const handleDownloadLedgerTemplate = () => {
    const sampleRows = [
      {
        Date: getTodayIso(),
        Month: formatMonthFromDate(getTodayIso()),
        Shift: 'Day Shift',
        'Material Code': 'CP-MAT-0491',
        'Material Name': 'PoE Testing Cable Harness',
        Specification: 'Cat6 Shielded 1m RJ45 Molded',
        Classification: 'Consumable',
        'Current Stock': 65,
        Qty: 5,
        Unit: 'PCS',
        'Movement (In/Out)': 'Out',
        'New/Replacement': 'Replacement',
        Status: 'Issued',
        Area: 'Shed 3 · Line 3',
        Department: 'Equipment',
        Applicant: 'Deepak Yadav',
        'Given By': `${currentUser.name.replace(/\s*\([^)]*\)\s*$/, '').trim()} (${currentUser.employeeId})`,
      },
      {
        Date: getTodayIso(),
        Month: formatMonthFromDate(getTodayIso()),
        Shift: 'Day Shift',
        'Material Code': 'CP-MAT-1082',
        'Material Name': 'High-Temperature Soldering Iron Tips',
        Specification: 'Hakko T12-BC2 Lead-Free',
        Classification: 'Consumable',
        'Current Stock': 78,
        Qty: 50,
        Unit: 'PCS',
        'Movement (In/Out)': 'In',
        'New/Replacement': 'New',
        Status: 'Received',
        Area: 'Central Store',
        Department: 'Equipment',
        Applicant: 'Manoj Tiwari',
        'Given By': `${currentUser.name.replace(/\s*\([^)]*\)\s*$/, '').trim()} (${currentUser.employeeId})`,
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows, {
      header: LEDGER_COLUMNS.map((c) => c.label),
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Store Ledger Template');
    XLSX.writeFile(wb, 'Store_Ledger_Template.xlsx');
    showToast('Downloaded 16-column Store Ledger Excel template.');
  };

  // Parse uploaded Excel/CSV file matching the 16-column Store Ledger template
  const handleImportLedgerExcelFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
          defval: '',
        });

        const getField = (row: Record<string, unknown>, candidates: string[]): unknown => {
          const keys = Object.keys(row);
          for (const cand of candidates) {
            const normCand = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
            const foundKey = keys.find(
              (k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === normCand
            );
            if (foundKey !== undefined && row[foundKey] !== '') {
              return row[foundKey];
            }
          }
          return '';
        };

        const fallbackDate = importDate || getTodayIso();
        const parsedTxns: StockTransaction[] = [];

        jsonRows.forEach((rawRow, idx) => {
          const code = String(getField(rawRow, ['Material Code', 'MaterialCode', 'Code', 'Part Code'])).trim();
          const name = String(getField(rawRow, ['Material Name', 'MaterialName', 'Description', 'Part Name'])).trim();
          if (!code && !name) return;

          const matchedItem = inventory.find(
            (i) => i.materialCode.trim().toLowerCase() === code.toLowerCase()
          );

          const parsedDate = parseExcelDateValue(
            getField(rawRow, ['Date', 'Transaction Date']),
            fallbackDate
          );
          const monthVal =
            String(getField(rawRow, ['Month'])).trim() || formatMonthFromDate(parsedDate);
          const shiftVal = String(getField(rawRow, ['Shift'])).trim() || 'Day Shift';
          const specVal =
            String(getField(rawRow, ['Specification', 'Spec'])).trim() ||
            matchedItem?.specification ||
            '-';
          const classVal =
            String(getField(rawRow, ['Classification', 'Category', 'Class'])).trim() ||
            matchedItem?.category ||
            '-';

          const rawMovement = String(
            getField(rawRow, ['Movement (In/Out)', 'Movement', 'In/Out', 'TransactionType', 'Type'])
          )
            .trim()
            .toLowerCase();
          const movement: 'In' | 'Out' | 'Adjustment' =
            rawMovement.includes('out') || rawMovement.includes('issue')
              ? 'Out'
              : rawMovement.includes('adj')
              ? 'Adjustment'
              : 'In';

          const qtyVal = Math.abs(
            Number(getField(rawRow, ['Qty', 'Quantity'])) || 1
          );
          const rawCurrentStock = getField(rawRow, ['Current Stock', 'CurrentStock', 'Balance']);
          const computedBalance =
            rawCurrentStock !== '' && !Number.isNaN(Number(rawCurrentStock))
              ? Number(rawCurrentStock)
              : matchedItem
              ? Math.max(0, matchedItem.currentStock + (movement === 'In' ? qtyVal : -qtyVal))
              : qtyVal;

          const unitVal =
            String(getField(rawRow, ['Unit', 'UOM'])).trim() || matchedItem?.unit || 'PCS';
          const newOrRepVal =
            String(getField(rawRow, ['New/Replacement', 'New Replacement', 'NewOrReplacement'])).trim() ||
            (movement === 'In' ? 'New' : 'Replacement');
          const statusVal =
            String(getField(rawRow, ['Status'])).trim() ||
            (movement === 'In' ? 'Received' : 'Issued');
          const areaVal =
            String(getField(rawRow, ['Area', 'Location', 'Line', 'Shed'])).trim() ||
            matchedItem?.rackLocation ||
            'Central Store';
          const deptVal =
            String(getField(rawRow, ['Department', 'Dept'])).trim() || 'Equipment';
          const applicantVal =
            String(getField(rawRow, ['Applicant', 'Requester', 'Recipient', 'Employee'])).trim() ||
            currentUser.name;
          const givenByCol = String(getField(rawRow, ['Given By', 'GivenBy', 'Issued By', 'Store Keeper'])).trim();
          const defaultGivenBy = `${currentUser.name.replace(/\s*\([^)]*\)\s*$/, '').trim()} (${currentUser.employeeId})`;

          parsedTxns.push({
            id: `TXN-${parsedDate.replace(/-/g, '')}-${Date.now().toString().slice(-4)}-${idx}`,
            transactionDate: parsedDate,
            month: monthVal,
            shift: shiftVal,
            materialCode: code || `MAT-${idx + 1}`,
            materialName: name || matchedItem?.materialName || code,
            specification: specVal,
            classification: classVal,
            transactionType:
              movement === 'In' ? 'Receipt' : movement === 'Out' ? 'Issue' : 'Adjustment',
            movement,
            quantity: qtyVal,
            unit: unitVal,
            balanceAfter: computedBalance,
            newOrReplacement: newOrRepVal,
            status: statusVal,
            area: areaVal,
            department: deptVal,
            applicant: applicantVal,
            recipientName: applicantVal,
            storeKeeperName: currentUser.name,
            givenBy: givenByCol || defaultGivenBy,
            givenByEmployeeId: currentUser.employeeId,
            givenByRole: currentUser.role,
            timestamp: new Date(`${parsedDate}T10:00:00Z`).toISOString(),
            remarks: `Imported from ${file.name}`,
          });
        });

        if (parsedTxns.length > 0) {
          importStockTransactions(parsedTxns);
          showToast(`Imported ${parsedTxns.length} Store Ledger row(s) from ${file.name}.`);
          setImportFeedback(`Imported ${parsedTxns.length} Store Ledger row(s) from ${file.name}.`);
          setTimeout(() => setImportFeedback(null), 5000);
        } else {
          showToast('No valid Store Ledger rows found in the uploaded file.');
        }
      } catch {
        showToast('Could not read the uploaded file. Please use .xlsx, .xls, or .csv format.');
      } finally {
        if (ledgerFileInputRef.current) ledgerFileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleAddManualCategories = () => {
    const entries = newCategoryInput
      .split(/[\n,]+/)
      .map((c) => c.trim())
      .filter(Boolean);
    if (entries.length === 0) return;
    entries.forEach((cat) =>
      addInventoryCategory(cat, newCategoryPolicy === 'auto' ? undefined : newCategoryPolicy)
    );
    setNewCategoryInput('');
  };

  const handleOpenAdd = () => {
    setEditingItemId(null);
    setMaterialCode(`CP-MAT-${Math.floor(1000 + Math.random() * 9000)}`);
    setSapCode('');
    setMaterialName('');
    setMaterialSpec('');
    setCategory('');
    setUnit('PCS');
    setUnitCost('');
    setOpeningStock(50);
    setMinimumStock(15);
    setRackLocation('Rack B-02, Bin 05');
    setMaterialImageUrl('');
    setMaterialImageError(null);
    setShowAddModal(true);
  };

  const handleOpenEditItem = (item: InventoryItem) => {
    setEditingItemId(item.id);
    setMaterialCode(item.materialCode);
    setSapCode(item.sapCode || '');
    setMaterialName(item.materialName);
    setMaterialSpec(item.specification || '');
    setCategory(item.category || '');
    setUnit(item.unit || 'PCS');
    setUnitCost(item.unitCost !== undefined && item.unitCost !== null ? String(item.unitCost) : '');
    setOpeningStock(item.openingStock);
    setMinimumStock(item.minimumStock);
    setRackLocation(item.rackLocation || '');
    setMaterialImageUrl(item.imageUrl || '');
    setMaterialImageError(null);
    setShowAddModal(true);
  };

  const handleMaterialImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMaterialImageError(null);
    try {
      const compressed = await compressImageFile(file);
      setMaterialImageUrl(compressed);
    } catch (err) {
      setMaterialImageError(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const handleUpdatePreviewImage = (id: string, imageUrl: string | undefined) => {
    updateInventoryItem(id, { imageUrl });
    setPreviewMaterial((prev) => (prev && prev.id === id ? { ...prev, imageUrl } : prev));
    showToast(imageUrl ? 'Material image updated.' : 'Material image removed.');
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedUnitCost =
      unitCost.trim() !== '' && !Number.isNaN(Number(unitCost))
        ? Math.max(0, Number(unitCost))
        : undefined;

    if (editingItemId) {
      updateInventoryItem(editingItemId, {
        materialCode: materialCode.trim(),
        sapCode: sapCode.trim() || undefined,
        materialName: materialName.trim(),
        specification: materialSpec.trim() || undefined,
        category: category.trim(),
        unit,
        unitCost: parsedUnitCost,
        openingStock,
        minimumStock,
        rackLocation: rackLocation.trim(),
        imageUrl: materialImageUrl || undefined,
      });
      showToast(`Updated Stock Master part ${materialCode.trim()}.`);
    } else {
      addInventoryItem({
        materialCode: materialCode.trim(),
        sapCode: sapCode.trim() || undefined,
        materialName: materialName.trim(),
        specification: materialSpec.trim() || undefined,
        category: category.trim(),
        unit,
        unitCost: parsedUnitCost,
        openingStock,
        receivedStock: 0,
        issuedStock: 0,
        minimumStock,
        rackLocation: rackLocation.trim(),
        imageUrl: materialImageUrl || undefined,
      });
      showToast(`Added ${materialCode.trim()} to Stock Master.`);
    }
    setEditingItemId(null);
    setMaterialImageUrl('');
    setMaterialImageError(null);
    setShowAddModal(false);
  };

  const handleExportStockMasterExcel = () => {
    const rows = filteredItems.map((item) => {
      const cost = item.unitCost !== undefined ? Number(item.unitCost) : 0;
      return {
        'Material Code': item.materialCode,
        'SAP Code': item.sapCode || '-',
        'Material Name': item.materialName,
        Specification: item.specification || '-',
        Category: item.category,
        Unit: item.unit,
        'Unit Cost (INR)': item.unitCost !== undefined ? cost : '',
        Opening: item.openingStock,
        Received: item.receivedStock,
        Issued: item.issuedStock,
        'Current Stock': item.currentStock,
        'Stock Value (INR)': item.unitCost !== undefined ? Number((cost * item.currentStock).toFixed(2)) : '',
        'Min Stock': item.minimumStock,
        'Rack & Bin Location': item.rackLocation,
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 16 },
      { wch: 30 },
      { wch: 26 },
      { wch: 20 },
      { wch: 8 },
      { wch: 15 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 14 },
      { wch: 17 },
      { wch: 10 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Stock Master');
    XLSX.writeFile(wb, `Stock_Master_${getTodayIso()}.xlsx`);
    showToast(`Exported ${rows.length} Stock Master item(s) to Excel.`);
  };

  // Download Stock Master Excel Template (supports adding new parts OR adding stock to existing parts)
  const handleDownloadStockMasterTemplate = () => {
    const sampleRows = [
      {
        'Material Code': inventory[0]?.materialCode || 'CP-MAT-0491',
        'SAP Code': inventory[0]?.sapCode || '4000128945',
        'Material Name': inventory[0]?.materialName || 'PoE Testing Cable Harness',
        Specification: inventory[0]?.specification || 'Cat6 Shielded 1m RJ45 Molded',
        Category: inventory[0]?.category || inventoryCategories[0] || 'CONSUMABLES',
        Unit: inventory[0]?.unit || 'PCS',
        'Unit Cost (INR)': inventory[0]?.unitCost ?? 350,
        'Add Qty / Stock': 25,
        'Min Stock': inventory[0]?.minimumStock ?? 15,
        'Rack & Bin Location': inventory[0]?.rackLocation || 'Rack A-01, Bin 02',
      },
      {
        'Material Code': 'CP-MAT-NEW-101',
        'SAP Code': '4000998811',
        'Material Name': 'Optical Lens Focus Calibration Jig',
        Specification: 'Dual-Axis 4MP Camera Focus Mount',
        Category: inventoryCategories[1] || 'JIG',
        Unit: 'SET',
        'Unit Cost (INR)': 4200,
        'Add Qty / Stock': 10,
        'Min Stock': 3,
        'Rack & Bin Location': 'Rack C-04, Bin 01',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws['!cols'] = [
      { wch: 18 },
      { wch: 16 },
      { wch: 32 },
      { wch: 28 },
      { wch: 20 },
      { wch: 8 },
      { wch: 16 },
      { wch: 16 },
      { wch: 11 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Stock Master Template');
    XLSX.writeFile(wb, 'Stock_Master_Import_Template.xlsx');
    showToast('Downloaded Stock Master Excel template (works for both new parts & adding stock to existing parts).');
  };

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    adjustInventoryStock(adjustItem.materialCode, adjustQty, adjustReason);
    setAdjustItem(null);
  };

  // Import stock data as per date (supports both full 16-col CSV & compact 5-col CSV)
  const handleImportByDateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!importCsvText.trim()) return;

    const lines = importCsvText.trim().split('\n');
    const newTxns: StockTransaction[] = [];

    lines.forEach((lineStr, idx) => {
      const lower = lineStr.toLowerCase();
      if (idx === 0 && (lower.includes('material') || lower.includes('date,month'))) return;
      const parts = lineStr.split(',').map((p) => p.trim().replace(/^"|"$/g, ''));

      if (parts.length >= 12) {
        // Full Store Ledger CSV format
        const [
          dateCol,
          monthCol,
          shiftCol,
          codeCol,
          nameCol,
          specCol,
          classCol,
          currStockCol,
          qtyCol,
          unitCol,
          movementCol,
          newRepCol,
          statusCol,
          areaCol,
          deptCol,
          applicantCol,
        ] = parts;
        const rowDate = parseExcelDateValue(dateCol, importDate);
        const matched = inventory.find(
          (i) => i.materialCode.trim().toLowerCase() === (codeCol || '').toLowerCase()
        );
        const movLower = (movementCol || '').toLowerCase();
        const movement: 'In' | 'Out' | 'Adjustment' =
          movLower.includes('out') || movLower.includes('issue')
            ? 'Out'
            : movLower.includes('adj')
            ? 'Adjustment'
            : 'In';
        const qty = Math.abs(parseInt(qtyCol, 10) || 1);
        const balance =
          currStockCol !== '' && !Number.isNaN(Number(currStockCol))
            ? Number(currStockCol)
            : matched
            ? Math.max(0, matched.currentStock + (movement === 'In' ? qty : -qty))
            : qty;

        newTxns.push({
          id: `TXN-${rowDate.replace(/-/g, '')}-${Date.now().toString().slice(-4)}-${idx}`,
          transactionDate: rowDate,
          month: monthCol || formatMonthFromDate(rowDate),
          shift: shiftCol || 'Day Shift',
          materialCode: codeCol,
          materialName: nameCol || matched?.materialName || codeCol,
          specification: specCol || matched?.specification || '-',
          classification: classCol || matched?.category || '-',
          transactionType: movement === 'In' ? 'Receipt' : movement === 'Out' ? 'Issue' : 'Adjustment',
          movement,
          quantity: qty,
          unit: unitCol || matched?.unit || 'PCS',
          balanceAfter: balance,
          newOrReplacement: newRepCol || (movement === 'In' ? 'New' : 'Replacement'),
          status: statusCol || (movement === 'In' ? 'Received' : 'Issued'),
          area: areaCol || 'Central Store',
          department: deptCol || 'Equipment',
          applicant: applicantCol || currentUser.name,
          recipientName: applicantCol || currentUser.name,
          storeKeeperName: currentUser.name,
          timestamp: new Date(`${rowDate}T10:00:00Z`).toISOString(),
          remarks: `Imported Store Ledger entry for ${rowDate}`,
        });
      } else if (parts.length >= 3) {
        const [code, typeVal, qtyStr, refVal, remarksVal] = parts;
        const qty = parseInt(qtyStr, 10) || 1;
        const matchingItem = inventory.find((i) => i.materialCode === code);
        const itemName = matchingItem ? matchingItem.materialName : `Material ${code}`;
        const movement: 'In' | 'Out' | 'Adjustment' =
          typeVal.toLowerCase().includes('issue') || typeVal.toLowerCase().includes('out')
            ? 'Out'
            : typeVal.toLowerCase().includes('adjust')
            ? 'Adjustment'
            : 'In';

        newTxns.push({
          id: `TXN-${importDate.replace(/-/g, '')}-${Date.now().toString().slice(-4)}-${idx}`,
          transactionDate: importDate,
          month: formatMonthFromDate(importDate),
          shift: 'Day Shift',
          materialCode: code,
          materialName: itemName,
          specification: matchingItem?.specification || '-',
          classification: matchingItem?.category || '-',
          transactionType: movement === 'In' ? 'Receipt' : movement === 'Out' ? 'Issue' : 'Adjustment',
          movement,
          quantity: qty,
          unit: matchingItem?.unit || 'PCS',
          balanceAfter: matchingItem
            ? Math.max(0, matchingItem.currentStock + (movement === 'In' ? qty : -qty))
            : 100,
          newOrReplacement: movement === 'In' ? 'New' : 'Replacement',
          status: movement === 'In' ? 'Received' : 'Issued',
          area: matchingItem?.rackLocation || 'Central Store',
          department: 'Equipment',
          applicant: currentUser.name,
          recipientName: currentUser.name,
          storeKeeperName: currentUser.name,
          timestamp: new Date(`${importDate}T10:00:00Z`).toISOString(),
          referenceRequestId: refVal || `GRN-${importDate}`,
          remarks: remarksVal || `Bulk physical store entry for date ${importDate}`,
        });
      }
    });

    if (newTxns.length > 0) {
      importStockTransactions(newTxns);
      setImportFeedback(`Successfully imported ${newTxns.length} Store Ledger record(s) under ${importDate}.`);
      setTimeout(() => setImportFeedback(null), 5000);
      setImportCsvText('');
    }
  };

  const handleLoadSampleStockData = () => {
    const today = getTodayIso();
    const mon = formatMonthFromDate(today);
    setImportDate(today);
    setImportCsvText(
      `Date,Month,Shift,Material Code,Material Name,Specification,Classification,Current Stock,Qty,Unit,Movement (In/Out),New/Replacement,Status,Area,Department,Applicant\n` +
        `${today},${mon},Day Shift,CP-MAT-0491,PoE Testing Cable Harness,Cat6 Shielded 1m RJ45,Consumable,105,40,PCS,In,New,Received,Central Store,Equipment,Manoj Tiwari\n` +
        `${today},${mon},Day Shift,CP-MAT-1082,High-Temperature Soldering Iron Tips,Hakko T12-BC2,Consumable,88,60,PCS,In,New,Received,Rack A-01,Equipment,Manoj Tiwari\n` +
        `${today},${mon},Night Shift,CP-MAT-2305,Pneumatic Cylinder for Merging Station,16x50mm SMC,Spare,6,2,PCS,Out,Replacement,Issued,Shed 3 · Line 5,Production,Rahul Joshi`
    );
  };

  const filteredItems = inventory.filter((item) => {
    if (filterCategory !== 'All' && item.category !== filterCategory) return false;
    if (showLowStockOnly && item.currentStock > item.minimumStock) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        item.materialCode.toLowerCase().includes(q) ||
        (item.sapCode || '').toLowerCase().includes(q) ||
        item.materialName.toLowerCase().includes(q) ||
        (item.specification || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.rackLocation.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const lowStockCount = inventory.filter((i) => i.currentStock <= i.minimumStock).length;
  const totalPhysicalStock = inventory.reduce((acc, curr) => acc + curr.currentStock, 0);
  const totalIssuedStock = inventory.reduce((acc, curr) => acc + curr.issuedStock, 0);
  const totalStockValue = inventory.reduce(
    (acc, curr) => acc + (curr.unitCost ? curr.unitCost * curr.currentStock : 0),
    0
  );

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto font-mono text-xs">
      {/* Hidden file input for Excel/CSV Store Ledger import */}
      <input
        ref={ledgerFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleImportLedgerExcelFile}
        className="hidden"
      />

      {/* Top Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-amber-400">
            <span>STORE & EQUIPMENT SPARES LEDGER</span>
            <span>·</span>
            <span>AIL DIXON CP-PLUS OPERATIONS</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
            Store & Inventory Master
          </h1>
          <p className="text-slate-400 mt-1">
            16-column Store Ledger with Excel column auto-filters, inward/outward tracking, physical stock master, and Excel import/export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Tab Switcher */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard'
                  ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>
            <button
              onClick={() => setActiveTab('transactions')}
              className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'transactions'
                  ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Store Ledger</span>
            </button>
            <button
              onClick={() => setActiveTab('consumption')}
              className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'consumption'
                  ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Consumption Report</span>
            </button>
            <button
              onClick={() => setActiveTab('master')}
              className={`px-3 py-1.5 rounded transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'master'
                  ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Stock Master
            </button>
            <button
              onClick={() => {
                handleLoadSampleStockData();
                setActiveTab('import_by_date');
              }}
              className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'import_by_date'
                  ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-400" />
              <span>Import as per Date</span>
            </button>
          </div>

          {activeTab === 'transactions' && canEditLedger && (
            <button
              onClick={handleOpenAddLedger}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Ledger Entry</span>
            </button>
          )}

          {activeTab !== 'transactions' && canManageStore && (
            <button
              onClick={handleOpenAdd}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>New Part Master</span>
            </button>
          )}
        </div>
      </div>

      {/* METRIC CARDS ROW */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-850 p-4 rounded-lg border border-slate-800">
          <div className="text-slate-400">Cataloged SKUs</div>
          <div className="text-2xl font-bold text-slate-100 mt-1 tabular-nums">{inventory.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active Master Parts</div>
        </div>

        <div className="bg-slate-850 p-4 rounded-lg border border-slate-800">
          <div className="text-slate-400">Total Physical Stock on Shelf</div>
          <div className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {totalPhysicalStock.toLocaleString()} <span className="text-xs font-normal text-slate-400">units</span>
          </div>
          <div className="text-[11px] text-emerald-400/90 mt-0.5 tabular-nums">
            Total Stock Value: <span className="font-bold">₹{totalStockValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
          </div>
        </div>

        <div className="bg-slate-850 p-4 rounded-lg border border-slate-800">
          <div className="text-slate-400">Total Issued to Lines</div>
          <div className="text-2xl font-bold text-blue-400 mt-1 tabular-nums">
            {totalIssuedStock.toLocaleString()} <span className="text-xs font-normal text-slate-400">units</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Cumulative Material Dispatched</div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (reorderAlerts.length > 0) {
              setShowAlertsExpanded((prev) => !prev);
            } else {
              setShowReorderSettings((prev) => !prev);
            }
          }}
          className={`text-left bg-slate-850 p-4 rounded-lg border transition-colors ${
            reorderAlerts.length > 0
              ? 'border-rose-500/45 hover:border-rose-400/70'
              : 'border-slate-800 hover:border-slate-700'
          }`}
          title="Click to inspect automated reorder alerts"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Low-Stock Warnings</span>
            {activeReorderAlerts.length > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold">
                <BellRing className="w-3 h-3" />
                <span>{activeReorderAlerts.length} Active</span>
              </span>
            )}
          </div>
          <div className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{lowStockCount}</div>
          <div className="text-[11px] text-rose-400/90 mt-0.5">
            {flaggedLedgerRowCount > 0
              ? `${flaggedLedgerRowCount} ledger row${flaggedLedgerRowCount === 1 ? '' : 's'} flagged · Click to view`
              : 'At or below reorder threshold'}
          </div>
        </button>
      </div>

      {/* AUTOMATED REORDER-LEVEL ALERT SYSTEM BANNER & COLLAPSIBLE DRAWER */}
      <div
        className={`rounded-lg border transition-colors ${
          !autoAlertsEnabled
            ? 'bg-slate-900/70 border-slate-800'
            : activeReorderAlerts.length > 0
            ? outOfStockAlertCount > 0
              ? 'bg-rose-950/25 border-rose-500/45'
              : 'bg-amber-950/25 border-amber-500/45'
            : 'bg-emerald-950/15 border-emerald-500/30'
        }`}
      >
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div
              className={`p-2 rounded-lg border shrink-0 ${
                !autoAlertsEnabled
                  ? 'bg-slate-800/80 border-slate-700 text-slate-400'
                  : activeReorderAlerts.length > 0
                  ? outOfStockAlertCount > 0
                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                    : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
              }`}
            >
              {activeReorderAlerts.length > 0 && autoAlertsEnabled ? (
                <BellRing className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-100 text-xs uppercase tracking-wide">
                  Automated Reorder Alert Monitor
                </span>
                {!autoAlertsEnabled ? (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
                    PAUSED
                  </span>
                ) : activeReorderAlerts.length > 0 ? (
                  <>
                    {outOfStockAlertCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                        {outOfStockAlertCount} Out of Stock
                      </span>
                    )}
                    {lowStockAlertCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        {lowStockAlertCount} Below Reorder Level
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-900/80 text-slate-300 border border-slate-700">
                      {flaggedLedgerRowCount} Ledger Row{flaggedLedgerRowCount === 1 ? '' : 's'} Flagged
                    </span>
                  </>
                ) : (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                    ALL STOCK HEALTHY
                  </span>
                )}
                {acknowledgedAlertCount > 0 && autoAlertsEnabled && (
                  <button
                    type="button"
                    onClick={() => setAcknowledgedAlerts({})}
                    className="text-[10px] text-slate-400 hover:text-amber-300 underline"
                  >
                    {acknowledgedAlertCount} acknowledged (reset)
                  </button>
                )}
              </div>

              <p className="text-[11px] text-slate-400 mt-0.5">
                {!autoAlertsEnabled
                  ? 'Automatic reorder flagging is paused. Re-enable in Reorder Settings to resume Store Ledger monitoring.'
                  : activeReorderAlerts.length > 0
                  ? `Flagging ${activeReorderAlerts
                      .slice(0, 3)
                      .map((a) => `${a.materialCode} (${a.currentStock}/${a.reorderLevel})`)
                      .join(', ')}${
                      activeReorderAlerts.length > 3 ? ` +${activeReorderAlerts.length - 3} more` : ''
                    } — Store Ledger rows below reorder threshold are highlighted automatically.`
                  : `All cataloged and ledger materials are above their defined reorder levels (fallback threshold: ≤ ${defaultReorderLevel}).`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {autoAlertsEnabled && flaggedLedgerRowCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('transactions');
                  setShowReorderOnly((prev) => !prev);
                }}
                className={`px-2.5 py-1.5 rounded text-[11px] font-bold flex items-center gap-1.5 border transition-colors ${
                  showReorderOnly && activeTab === 'transactions'
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {showReorderOnly && activeTab === 'transactions'
                    ? 'Showing Flagged Ledger Rows'
                    : `Filter Ledger (${flaggedLedgerRowCount})`}
                </span>
              </button>
            )}

            {autoAlertsEnabled && reorderAlerts.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportReorderAlertsExcel}
                  className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-[11px] font-semibold flex items-center gap-1.5"
                  title="Export all items below reorder level to Excel (.xlsx)"
                >
                  <Download className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Export Alerts</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAlertsExpanded((prev) => !prev)}
                  className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-700 text-[11px] font-bold flex items-center gap-1.5"
                >
                  {showAlertsExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Hide Alerts</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>View Flagged Items ({reorderAlerts.length})</span>
                    </>
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowReorderSettings((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded text-[11px] font-semibold flex items-center gap-1.5 border transition-colors ${
                showReorderSettings
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
              }`}
              title="Configure automated reorder threshold settings"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Reorder Rules</span>
            </button>
          </div>
        </div>

        {/* Inline Automated Reorder Settings Bar */}
        {showReorderSettings && (
          <div className="px-4 py-3 border-t border-slate-800/90 bg-slate-900/70 flex flex-wrap items-center justify-between gap-4 text-[11px]">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
                <input
                  type="checkbox"
                  checked={autoAlertsEnabled}
                  onChange={(e) => setAutoAlertsEnabled(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-950 text-amber-500 focus:ring-amber-500"
                />
                <span>Enable Automated Store Ledger Reorder Flagging</span>
              </label>

              <div className="flex items-center gap-2">
                <span className="text-slate-400">Fallback Reorder Level (for uncataloged ledger items):</span>
                <input
                  type="number"
                  min={0}
                  value={defaultReorderLevel}
                  onChange={(e) =>
                    setDefaultReorderLevel(Math.max(0, parseInt(e.target.value, 10) || 0))
                  }
                  className="w-20 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-amber-300 font-bold tabular-nums"
                />
                <span className="text-slate-500">units</span>
              </div>
            </div>

            <span className="text-slate-500">
              Cataloged SKUs use their individual Stock Master <strong className="text-slate-300">Minimum / Reorder Level</strong>.
            </span>
          </div>
        )}

        {/* Expanded Interactive Reorder Alerts List */}
        {showAlertsExpanded && autoAlertsEnabled && reorderAlerts.length > 0 && (
          <div className="border-t border-slate-800/90 bg-slate-950/60 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[920px]">
              <thead>
                <tr className="bg-slate-900/90 text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-800">
                  <th className="py-2 px-3">Alert Level</th>
                  <th className="py-2 px-3">Material Code / SAP</th>
                  <th className="py-2 px-3">Material Name & Category</th>
                  <th className="py-2 px-3 text-right">Current Stock</th>
                  <th className="py-2 px-3 text-right">Reorder Level</th>
                  <th className="py-2 px-3 text-right">Shortfall / Restock</th>
                  <th className="py-2 px-3">Rack / Area</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {reorderAlerts.map((alert) => {
                  const isAck =
                    acknowledgedAlerts[alert.key] !== undefined &&
                    alert.currentStock >= acknowledgedAlerts[alert.key];
                  const isEditingThis =
                    Boolean(alert.inventoryId) && editingReorderId === alert.inventoryId;

                  return (
                    <tr
                      key={alert.key}
                      className={`transition-colors ${
                        isAck
                          ? 'opacity-60 hover:opacity-90'
                          : alert.severity === 'out_of_stock'
                          ? 'bg-rose-500/[0.06] hover:bg-rose-500/[0.11]'
                          : 'bg-amber-500/[0.04] hover:bg-amber-500/[0.09]'
                      }`}
                    >
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                            alert.severity === 'out_of_stock'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/45'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/45'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{alert.severity === 'out_of_stock' ? 'OUT OF STOCK' : 'LOW STOCK'}</span>
                        </span>
                      </td>

                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="font-bold text-amber-400">{alert.materialCode}</div>
                        {alert.sapCode && (
                          <div className="text-[10px] text-cyan-300">SAP: {alert.sapCode}</div>
                        )}
                      </td>

                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-100">{alert.materialName}</div>
                        <div className="text-[10px] text-slate-400">
                          {alert.category}
                          {alert.flaggedLedgerCount > 0 && (
                            <span className="text-amber-300/90 ml-2">
                              · {alert.flaggedLedgerCount} ledger row{alert.flaggedLedgerCount === 1 ? '' : 's'} flagged
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                        <span
                          className={`font-bold text-sm ${
                            alert.severity === 'out_of_stock' ? 'text-rose-400' : 'text-amber-300'
                          }`}
                        >
                          {alert.currentStock}
                        </span>{' '}
                        <span className="text-[10px] text-slate-400">{alert.unit}</span>
                      </td>

                      <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                        {isEditingThis && alert.inventoryId ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            <input
                              type="number"
                              min={0}
                              value={editingReorderDraft}
                              onChange={(e) => setEditingReorderDraft(e.target.value)}
                              className="w-16 bg-slate-900 border border-amber-500/60 rounded px-1.5 py-0.5 text-right text-amber-300 font-bold"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleSaveInlineReorderLevel(alert.inventoryId!, alert.materialCode)
                              }
                              className="p-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                              title="Save Reorder Level"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingReorderId(null)}
                              className="p-1 rounded bg-slate-800 text-slate-400 hover:text-white"
                              title="Cancel"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <span className="font-semibold text-slate-200">
                              ≤ {alert.reorderLevel} {alert.unit}
                            </span>
                            {canManageStore && alert.inventoryId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReorderId(alert.inventoryId!);
                                  setEditingReorderDraft(String(alert.reorderLevel));
                                }}
                                className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800"
                                title="Edit defined reorder level"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                        <div className="text-rose-300 font-semibold">
                          {alert.shortfall > 0 ? `-${alert.shortfall} below min` : 'At minimum'}
                        </div>
                        <div className="text-[10px] text-emerald-400">
                          Suggest +{alert.suggestedRestockQty} {alert.unit}
                        </div>
                      </td>

                      <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                        {alert.rackLocation}
                      </td>

                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleFilterLedgerToAlertItem(alert.materialCode)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[10px] font-semibold"
                            title="Filter Store Ledger to this material"
                          >
                            Ledger
                          </button>

                          {canEditLedger && (
                            <button
                              type="button"
                              onClick={() => handleQuickRestockFromAlert(alert)}
                              className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold inline-flex items-center gap-1"
                              title="Log an Inward (Receipt) entry to restock this item"
                            >
                              <PackagePlus className="w-3 h-3" />
                              <span>Restock</span>
                            </button>
                          )}

                          {!isAck && (
                            <button
                              type="button"
                              onClick={() =>
                                setAcknowledgedAlerts((prev) => ({
                                  ...prev,
                                  [alert.key]: alert.currentStock,
                                }))
                              }
                              className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-700 text-[10px]"
                              title="Acknowledge alert (re-triggers automatically if stock drops further)"
                            >
                              Ack
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* TAB 0: STORE & INVENTORY ANALYTICS DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          {ledgerFeedback && (
            <div className="p-3 bg-emerald-500/15 border border-emerald-500/35 rounded-lg text-emerald-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{ledgerFeedback}</span>
              </div>
              <button
                type="button"
                onClick={() => setLedgerFeedback(null)}
                className="text-emerald-300/70 hover:text-emerald-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <InventoryDashboard
            inventory={inventory}
            transactions={transactions}
            requests={requests}
            inventoryCategories={inventoryCategories}
            canEditLedger={canEditLedger}
            onQuickRestock={(item) =>
              handleQuickRestockFromAlert({
                key: item.inventoryId ? `master:${item.inventoryId}` : `dash:${item.materialCode}`,
                inventoryId: item.inventoryId,
                materialCode: item.materialCode,
                materialName: item.materialName,
                category: item.category,
                unit: item.unit,
                currentStock: item.currentStock,
                reorderLevel: item.reorderLevel,
                shortfall: Math.max(0, item.reorderLevel - item.currentStock),
                suggestedRestockQty: item.suggestedRestockQty,
                rackLocation: item.rackLocation,
                severity: item.currentStock <= 0 ? 'out_of_stock' : 'low_stock',
                source: item.inventoryId ? 'stock_master' : 'ledger_only',
                flaggedLedgerCount: 0,
              })
            }
            onInspectInLedger={(code) => handleFilterLedgerToAlertItem(code)}
            onInspectInMaster={(code) => {
              setFilterCategory('All');
              setShowLowStockOnly(false);
              setSearch(code);
              setActiveTab('master');
            }}
            onNotify={showToast}
          />
        </div>
      )}

      {/* CONSUMPTION REPORT (DAILY / WEEKLY / MONTHLY EXCEL-STYLE 8-COLUMN VIEW) */}
      {activeTab === 'consumption' && (
        <ConsumptionReport inventory={inventory} transactions={transactions} />
      )}

      {/* TAB 1: STORE LEDGER (EXACT 16-COLUMN EXCEL TEMPLATE WITH PER-COLUMN AUTO-FILTERS) */}
      {activeTab === 'transactions' && (
        <div className="space-y-4">
          {ledgerFeedback && (
            <div className="p-3 bg-emerald-500/15 border border-emerald-500/35 rounded-lg text-emerald-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{ledgerFeedback}</span>
              </div>
              <button
                type="button"
                onClick={() => setLedgerFeedback(null)}
                className="text-emerald-300/70 hover:text-emerald-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Store Ledger Action & Filter Toolbar */}
          <div className="bg-slate-850 p-3.5 rounded-lg border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Search + Date + Quick In/Out */}
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[210px] max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ledgerSearch}
                    onChange={(e) => setLedgerSearch(e.target.value)}
                    placeholder="Search across all 16 ledger columns..."
                    className="w-full bg-slate-900 border border-slate-700 rounded pl-8 pr-3 py-1.5 text-slate-200 placeholder-slate-500 text-xs"
                  />
                </div>

                <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded px-2 py-1">
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                  <input
                    type="date"
                    value={transactionDateFilter}
                    onChange={(e) => setTransactionDateFilter(e.target.value)}
                    className="bg-transparent text-slate-200 text-xs focus:outline-none"
                    title="Filter by Date"
                  />
                </div>

                <div className="flex items-center bg-slate-900 border border-slate-700 rounded p-0.5">
                  {(['All', 'In', 'Out'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setMovementQuickFilter(mode)}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
                        movementQuickFilter === mode
                          ? mode === 'In'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : mode === 'Out'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mode === 'All' ? 'All Moves' : mode === 'In' ? 'In (Receipt)' : 'Out (Issue)'}
                    </button>
                  ))}
                </div>

                {hasAnyLedgerFilter && (
                  <button
                    type="button"
                    onClick={clearAllLedgerFilters}
                    className="px-2.5 py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 text-[11px] font-bold flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Clear Filters{activeColumnFilterCount > 0 ? ` (${activeColumnFilterCount})` : ''}</span>
                  </button>
                )}
              </div>

              {/* Excel Template / Import / Export Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadLedgerTemplate}
                  className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-semibold flex items-center gap-1.5 text-[11px]"
                  title="Download blank 16-column Store Ledger Excel template"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Template</span>
                </button>

                {canEditLedger && (
                  <button
                    type="button"
                    onClick={() => ledgerFileInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-bold flex items-center gap-1.5 text-[11px]"
                    title="Import Store Ledger rows from Excel (.xlsx/.xls) or CSV"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Excel</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportLedgerExcel}
                  className="px-2.5 py-1.5 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/40 font-bold flex items-center gap-1.5 text-[11px]"
                  title="Export filtered Store Ledger to Excel (.xlsx)"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Excel</span>
                </button>
              </div>
            </div>

            {/* Active Column Filter Chips & Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
                <Filter className="w-3.5 h-3.5 text-blue-400" />
                <span>
                  Showing <strong className="text-white">{filteredLedgerRows.length}</strong> of{' '}
                  <strong className="text-slate-200">{normalizedLedgerRows.length}</strong> ledger entries
                </span>
                <span className="text-slate-600">|</span>
                <span className="text-emerald-400 font-semibold">
                  Total In: +{ledgerTotals.totalIn}
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-rose-400 font-semibold">
                  Total Out: -{ledgerTotals.totalOut}
                </span>
                {flaggedLedgerRowCount > 0 && (
                  <>
                    <span className="text-slate-600">|</span>
                    <button
                      type="button"
                      onClick={() => setShowReorderOnly((prev) => !prev)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold border transition-colors ${
                        showReorderOnly
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                      }`}
                      title="Toggle filter to show only Store Ledger entries at or below reorder level"
                    >
                      <BellRing className="w-3 h-3" />
                      <span>Reorder Alerts ({flaggedLedgerRowCount})</span>
                    </button>
                  </>
                )}
                {pendingEqManagerLedgerCount > 0 && (
                  <>
                    <span className="text-slate-600">|</span>
                    <button
                      type="button"
                      onClick={() =>
                        setColumnFilters((prev) =>
                          prev.status === 'Pending EQ Manager'
                            ? (() => {
                                const next = { ...prev };
                                delete next.status;
                                return next;
                              })()
                            : { ...prev, status: 'Pending EQ Manager' }
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-bold"
                    >
                      <ShieldAlert className="w-3 h-3" />
                      <span>Pending EQ Manager ({pendingEqManagerLedgerCount})</span>
                    </button>
                  </>
                )}
                {activeColumnFilterCount > 0 && (
                  <>
                    <span className="text-slate-600">|</span>
                    {(Object.entries(columnFilters) as [LedgerColumnKey, string][])
                      .filter(([, v]) => Boolean(v))
                      .map(([k, v]) => {
                        const colDef = LEDGER_COLUMNS.find((c) => c.key === k);
                        return (
                          <span
                            key={k}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/40 font-semibold"
                          >
                            <span>
                              {colDef?.label}: {v}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setColumnFilters((prev) => {
                                  const next = { ...prev };
                                  delete next[k];
                                  return next;
                                })
                              }
                              className="hover:text-white"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                  </>
                )}
              </div>

              <span className="text-[10px] text-slate-500">
                Click any column header ▼ arrow to filter just like Excel
              </span>
            </div>
          </div>

          {/* 16-COLUMN STORE LEDGER SHEET TABLE */}
          <div className="bg-slate-850 rounded-lg border border-slate-700/80 shadow-sm overflow-visible">
            <div className="overflow-x-auto pb-1">
              <table className="w-full min-w-[1840px] border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[#e6f4fc] dark:bg-[#1a2c47] text-[#0f172a] dark:text-slate-100 border-b-2 border-[#0088cc] dark:border-slate-600">
                    {LEDGER_COLUMNS.map((col) => {
                      const activeVal = columnFilters[col.key];
                      const isOpen = openFilterCol === col.key;
                      const options = columnUniqueValues[col.key] || [];
                      const filteredOpts = filterMenuSearch.trim()
                        ? options.filter((o) =>
                            o.value.toLowerCase().includes(filterMenuSearch.trim().toLowerCase())
                          )
                        : options;

                      return (
                        <th
                          key={col.key}
                          className={`relative p-0 border-r border-[#b6ddf2] dark:border-slate-600/80 select-none ${col.minWidth}`}
                        >
                          <div className="flex items-end justify-between gap-1.5 px-2.5 py-2.5 min-h-[44px]">
                            <span
                              className={`font-bold text-[11px] leading-tight tracking-tight text-[#0f172a] dark:text-slate-100 ${
                                col.align === 'right'
                                  ? 'text-right flex-1'
                                  : col.align === 'center'
                                  ? 'text-center flex-1'
                                  : 'text-left'
                              }`}
                            >
                              {col.label}
                            </span>

                            {/* Excel-style Auto-Filter Dropdown Button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isOpen) {
                                  setOpenFilterCol(null);
                                  setFilterMenuSearch('');
                                } else {
                                  setOpenFilterCol(col.key);
                                  setFilterMenuSearch('');
                                }
                              }}
                              className={`w-4 h-4 shrink-0 rounded-[2px] flex items-center justify-center border transition-colors ${
                                activeVal
                                  ? 'bg-[#0088cc] text-white border-[#006da3] dark:bg-amber-500 dark:text-slate-950 dark:border-amber-600'
                                  : 'bg-white dark:bg-slate-800 text-[#0070a8] dark:text-slate-300 border-[#6bb6dc] dark:border-slate-600 hover:bg-[#d0ecfa] dark:hover:bg-slate-700'
                              }`}
                              title={activeVal ? `Filtered: ${activeVal}` : `Filter ${col.label}`}
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>
                          </div>

                          {/* Floating Excel Column Filter Popover */}
                          {isOpen && (
                            <div
                              ref={filterDropdownRef}
                              className="absolute left-0 top-full mt-0.5 z-40 w-56 bg-white dark:bg-slate-900 border border-[#b6ddf2] dark:border-slate-700 rounded-lg shadow-xl p-2 space-y-2 text-left font-normal"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-between text-[11px] font-bold text-[#0f172a] dark:text-slate-200 px-1">
                                <span>Filter: {col.label}</span>
                                {activeVal && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setColumnFilters((prev) => {
                                        const next = { ...prev };
                                        delete next[col.key];
                                        return next;
                                      });
                                      setOpenFilterCol(null);
                                    }}
                                    className="text-[#0088cc] dark:text-amber-400 hover:underline text-[10px]"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>

                              <input
                                type="text"
                                autoFocus
                                value={filterMenuSearch}
                                onChange={(e) => setFilterMenuSearch(e.target.value)}
                                placeholder="Search values..."
                                className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-[11px] text-[#0f172a] dark:text-slate-200"
                              />

                              <div className="max-h-48 overflow-y-auto space-y-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setColumnFilters((prev) => {
                                      const next = { ...prev };
                                      delete next[col.key];
                                      return next;
                                    });
                                    setOpenFilterCol(null);
                                  }}
                                  className={`w-full flex items-center justify-between px-2 py-1 rounded text-[11px] text-left ${
                                    !activeVal
                                      ? 'bg-[#e6f4fc] text-[#006da3] dark:bg-amber-500/20 dark:text-amber-300 font-bold'
                                      : 'text-[#334155] dark:text-slate-300 hover:bg-[#f0f7fc] dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <span>(All Values)</span>
                                  <span className="text-[10px] text-slate-500">
                                    {normalizedLedgerRows.length}
                                  </span>
                                </button>

                                {filteredOpts.map((opt) => (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                      setColumnFilters((prev) => ({
                                        ...prev,
                                        [col.key]: opt.value,
                                      }));
                                      setOpenFilterCol(null);
                                    }}
                                    className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-[11px] text-left ${
                                      activeVal === opt.value
                                        ? 'bg-[#e6f4fc] text-[#006da3] dark:bg-amber-500/20 dark:text-amber-300 font-bold'
                                        : 'text-[#334155] dark:text-slate-300 hover:bg-[#f0f7fc] dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    <span className="truncate">{opt.value}</span>
                                    <span className="text-[10px] text-slate-500 shrink-0">
                                      {opt.count}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </th>
                      );
                    })}

                    {canEditLedger && (
                      <th className="px-2.5 py-2.5 text-center font-bold text-[11px] text-[#0f172a] dark:text-slate-100 min-w-[84px]">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800/90 text-slate-300">
                  {filteredLedgerRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={LEDGER_COLUMNS.length + (canEditLedger ? 1 : 0)}
                        className="py-10 text-center text-slate-400"
                      >
                        No Store Ledger records match your current filters.
                        {hasAnyLedgerFilter && (
                          <button
                            type="button"
                            onClick={clearAllLedgerFilters}
                            className="ml-2 text-amber-400 hover:underline font-bold"
                          >
                            Reset Filters
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredLedgerRows.map((row) => (
                      <tr
                        key={row.tx.id}
                        className={`transition-colors ${
                          row.reorderState === 'out_of_stock'
                            ? 'bg-rose-500/[0.08] hover:bg-rose-500/[0.14] border-l-2 border-l-rose-500'
                            : row.reorderState === 'low_stock'
                            ? 'bg-amber-500/[0.06] hover:bg-amber-500/[0.12] border-l-2 border-l-amber-400'
                            : 'hover:bg-slate-800/45'
                        }`}
                      >
                        {/* 1. Date */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 tabular-nums font-semibold text-slate-200 whitespace-nowrap">
                          {row.date}
                        </td>
                        {/* 2. Month */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-slate-300 whitespace-nowrap">
                          {row.month}
                        </td>
                        {/* 3. Shift */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 whitespace-nowrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              row.shift.toLowerCase().includes('night')
                                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/35'
                                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {row.shift}
                          </span>
                        </td>
                        {/* 4. Material Code */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 font-bold text-amber-400 whitespace-nowrap">
                          {row.materialCode}
                        </td>
                        {/* 5. Material Name (click to view image) */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 font-semibold text-slate-100">
                          {(() => {
                            const matched = inventory.find(
                              (inv) =>
                                inv.materialCode.trim().toLowerCase() ===
                                row.materialCode.trim().toLowerCase()
                            );
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewMaterial(
                                    matched
                                      ? {
                                          id: matched.id,
                                          materialCode: matched.materialCode,
                                          materialName: matched.materialName,
                                          sapCode: matched.sapCode,
                                          category: matched.category,
                                          specification: matched.specification,
                                          unit: matched.unit,
                                          currentStock: matched.currentStock,
                                          rackLocation: matched.rackLocation,
                                          imageUrl: matched.imageUrl,
                                        }
                                      : {
                                          materialCode: row.materialCode,
                                          materialName: row.materialName,
                                          category: row.classification,
                                          specification: row.specification,
                                          unit: row.unit,
                                          currentStock: row.currentStock,
                                        }
                                  )
                                }
                                className="inline-flex items-center gap-1.5 text-left hover:text-amber-300 hover:underline cursor-pointer"
                                title="Click to view material image"
                              >
                                <span>{row.materialName}</span>
                                {matched?.imageUrl && (
                                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                )}
                              </button>
                            );
                          })()}
                        </td>
                        {/* 6. Specification */}
                        <td
                          className="py-2 px-2.5 border-r border-slate-800/70 text-slate-300 max-w-[230px] truncate"
                          title={row.specification}
                        >
                          {row.specification}
                        </td>
                        {/* 7. Classification */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-cyan-300 font-semibold whitespace-nowrap">
                          {row.classification}
                        </td>
                        {/* 8. Current Stock (with Automated Reorder Flag) */}
                        <td
                          className="py-2 px-2.5 border-r border-slate-800/70 text-right tabular-nums whitespace-nowrap"
                          title={
                            row.isBelowReorder
                              ? `Automated Reorder Alert: Stock (${row.currentStock} ${row.unit}) is at or below defined reorder level (${row.reorderLevel} ${row.unit})`
                              : `Reorder Level: ${row.reorderLevel} ${row.unit}`
                          }
                        >
                          <div className="flex flex-col items-end gap-0.5">
                            <span
                              className={`font-bold ${
                                row.reorderState === 'out_of_stock'
                                  ? 'text-rose-400'
                                  : row.reorderState === 'low_stock'
                                  ? 'text-amber-300'
                                  : 'text-slate-100'
                              }`}
                            >
                              {row.currentStock}
                            </span>
                            {row.reorderState === 'out_of_stock' && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/45 leading-tight">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>OUT OF STOCK</span>
                              </span>
                            )}
                            {row.reorderState === 'low_stock' && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/45 leading-tight">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>REORDER ≤ {row.reorderLevel}</span>
                              </span>
                            )}
                          </div>
                        </td>
                        {/* 9. Qty */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-right tabular-nums font-bold whitespace-nowrap">
                          <span
                            className={
                              row.movement === 'In'
                                ? 'text-emerald-400'
                                : row.movement === 'Out'
                                ? 'text-rose-400'
                                : 'text-blue-400'
                            }
                          >
                            {row.movement === 'In'
                              ? `+${row.qty}`
                              : row.movement === 'Out'
                              ? `-${row.qty}`
                              : row.qty}
                          </span>
                        </td>
                        {/* 10. Unit */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-center font-semibold text-slate-300 whitespace-nowrap">
                          {row.unit}
                        </td>
                        {/* 11. Movement (In/Out) */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                              row.movement === 'In'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : row.movement === 'Out'
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                            }`}
                          >
                            {row.movement === 'In' ? (
                              <ArrowDownLeft className="w-3 h-3" />
                            ) : row.movement === 'Out' ? (
                              <ArrowUpRight className="w-3 h-3" />
                            ) : null}
                            <span>{row.movement}</span>
                          </span>
                        </td>
                        {/* 12. New/Replacement */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-center whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              row.newOrReplacement.toLowerCase() === 'new'
                                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                                : row.newOrReplacement.toLowerCase().includes('replace')
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {row.newOrReplacement}
                          </span>
                        </td>
                        {/* 13. Status */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-center whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              row.status === 'Pending EQ Manager'
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/45'
                                : row.status.toLowerCase() === 'rejected'
                                ? 'bg-rose-500/15 text-rose-400 border border-rose-500/35'
                                : ['received', 'completed', 'approved'].includes(row.status.toLowerCase())
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                                : row.status.toLowerCase() === 'pending'
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                                : 'bg-blue-500/15 text-blue-300 border border-blue-500/35'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        {/* 14. Area */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-slate-200 whitespace-nowrap">
                          {row.area}
                        </td>
                        {/* 15. Department */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 font-semibold text-slate-200 whitespace-nowrap">
                          {row.department}
                        </td>
                        {/* 16. Applicant */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 text-slate-200 whitespace-nowrap">
                          {row.applicant}
                        </td>
                        {/* 17. Given By (Auto-decided from Login ID) */}
                        <td className="py-2 px-2.5 border-r border-slate-800/70 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 text-[10px] font-semibold">
                            {row.givenBy}
                          </span>
                        </td>

                        {/* Actions */}
                        {canEditLedger && (
                          <td className="py-2 px-2 text-center whitespace-nowrap">
                            {confirmDeleteTxId === row.tx.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteStockTransaction(row.tx.id);
                                    setConfirmDeleteTxId(null);
                                    showToast(`Deleted ledger entry ${row.materialCode}.`);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold"
                                >
                                  Del
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTxId(null)}
                                  className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-200 text-[10px]"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {row.status === 'Pending EQ Manager' && isEqManager && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const res = approveLedgerEntryByEqManager(row.tx.id, true);
                                        showToast(res.message);
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center gap-0.5"
                                      title="Approve as EQ Manager and deduct stock"
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>Approve</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const res = approveLedgerEntryByEqManager(row.tx.id, false);
                                        showToast(res.message);
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-rose-600/80 hover:bg-rose-500 text-white text-[10px] font-bold"
                                      title="Reject EQ Manager permission"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditLedger(row)}
                                  className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800"
                                  title="Edit Ledger Entry"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTxId(row.tx.id)}
                                  className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                                  title="Delete Ledger Entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: STOCK MASTER */}
      {activeTab === 'master' && (
        <div className="space-y-4">
          {ledgerFeedback && (
            <div className="p-3 bg-emerald-500/15 border border-emerald-500/35 rounded-lg text-emerald-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{ledgerFeedback}</span>
              </div>
              <button
                type="button"
                onClick={() => setLedgerFeedback(null)}
                className="text-emerald-300/70 hover:text-emerald-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Filters Ribbon */}
          <div className="bg-slate-850 p-4 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
              <input
                type="text"
                placeholder="Search material code, SAP code, name, specification, category, or rack location..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-slate-200 placeholder-slate-500 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-bold"
              >
                <option value="All">
                  {inventoryCategories.length > 0
                    ? `All Categories (${inventoryCategories.length})`
                    : 'All Categories'}
                </option>
                {inventoryCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {canManageStore && (
                <button
                  type="button"
                  onClick={() => {
                    setNewCategoryInput('');
                    setShowCategoryModal(true);
                  }}
                  className="px-2.5 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 font-bold flex items-center gap-1 transition-colors"
                  title="Add or remove inventory categories manually"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>+ Add Category</span>
                </button>
              )}

              <button
                onClick={() => setShowLowStockOnly(!showLowStockOnly)}
                className={`px-3 py-1.5 rounded border transition-colors flex items-center gap-1.5 font-bold ${
                  showLowStockOnly
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                <span>Critical Low Stock ({lowStockCount})</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadStockMasterTemplate}
                className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-semibold flex items-center gap-1.5 transition-colors"
                title="Download Stock Master Excel Template (.xlsx)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                <span>Template</span>
              </button>

              {canManageStore && (
                <button
                  type="button"
                  onClick={() => setShowLocalBulkImport(true)}
                  className="px-2.5 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Bulk import 1,000+ materials locally from Excel or CSV (no API needed)"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Bulk Import Excel</span>
                </button>
              )}

              {canManageStore && (
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="px-2.5 py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/45 font-bold flex items-center gap-1.5 transition-colors shadow-sm"
                  title="Add a new material to Stock Master"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Material</span>
                </button>
              )}

              {canManageStore && selectedMasterIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmBulkDeleteMaster(true)}
                  className="px-2.5 py-1.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/45 font-bold flex items-center gap-1.5 transition-colors"
                  title="Delete all selected materials from Stock Master"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected ({selectedMasterIds.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportStockMasterExcel}
                className="px-2.5 py-1.5 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/40 font-bold flex items-center gap-1.5 transition-colors"
                title="Export Stock Master with SAP Code & Unit Cost to Excel (.xlsx)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>
            </div>
          </div>

          {/* Inventory Table */}
          <div className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 uppercase text-[11px]">
                  <tr>
                    {canManageStore && (
                      <th className="py-3 px-2.5 w-9 text-center">
                        <input
                          type="checkbox"
                          checked={
                            filteredItems.length > 0 &&
                            filteredItems.every((i) => selectedMasterIds.includes(i.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedMasterIds(filteredItems.map((i) => i.id));
                            } else {
                              setSelectedMasterIds([]);
                            }
                          }}
                          className="accent-rose-500 w-3.5 h-3.5 cursor-pointer"
                          title="Select all visible Stock Master rows"
                        />
                      </th>
                    )}
                    <th className="py-3 px-3.5">Material Code</th>
                    <th className="py-3 px-3">SAP Code</th>
                    <th className="py-3 px-3">Material Name & Specification</th>
                    <th className="py-3 px-3">Category / Classification</th>
                    <th className="py-3 px-2.5 text-right">Unit Cost (₹)</th>
                    <th className="py-3 px-2 text-right">Opening</th>
                    <th className="py-3 px-2 text-right">Received</th>
                    <th className="py-3 px-2 text-right">Issued</th>
                    <th className="py-3 px-2.5 text-right">Current Stock</th>
                    <th className="py-3 px-2.5 text-right">Stock Value (₹)</th>
                    <th className="py-3 px-2.5 text-right">Min Stock</th>
                    <th className="py-3 px-3">Rack & Bin Location</th>
                    <th className="py-3 px-3.5 text-right">Stock Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {filteredItems.map((item) => {
                    const isLow = item.currentStock <= item.minimumStock;
                    const itemPolicy = getCategoryApprovalPolicy(item.category);
                    const policyMeta = getPolicyMeta(itemPolicy);
                    const hasUnitCost = item.unitCost !== undefined && item.unitCost !== null;
                    const itemStockValue = hasUnitCost ? Number(item.unitCost) * item.currentStock : 0;
                    const isRowSelected = selectedMasterIds.includes(item.id);
                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-slate-800/40 transition-colors ${
                          isRowSelected ? 'bg-rose-500/5' : ''
                        }`}
                      >
                        {canManageStore && (
                          <td className="py-3 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={isRowSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedMasterIds((prev) =>
                                    prev.includes(item.id) ? prev : [...prev, item.id]
                                  );
                                } else {
                                  setSelectedMasterIds((prev) => prev.filter((id) => id !== item.id));
                                }
                              }}
                              className="accent-rose-500 w-3.5 h-3.5 cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="py-3 px-3.5 font-bold text-amber-400 whitespace-nowrap">
                          {item.materialCode}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {item.sapCode ? (
                            <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 font-bold text-[11px]">
                              {item.sapCode}
                            </span>
                          ) : (
                            <span className="text-slate-500 text-[11px]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewMaterial({
                                id: item.id,
                                materialCode: item.materialCode,
                                materialName: item.materialName,
                                sapCode: item.sapCode,
                                category: item.category,
                                specification: item.specification,
                                unit: item.unit,
                                currentStock: item.currentStock,
                                rackLocation: item.rackLocation,
                                imageUrl: item.imageUrl,
                              })
                            }
                            className="flex items-center gap-2.5 text-left group cursor-pointer"
                            title="Click to view or upload material image"
                          >
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.materialName}
                                className="w-9 h-9 rounded border border-slate-700 bg-white object-contain shrink-0"
                              />
                            ) : (
                              <span className="w-9 h-9 rounded border border-dashed border-slate-700 bg-slate-900/60 flex items-center justify-center shrink-0 text-slate-500 group-hover:text-amber-300">
                                <ImageIcon className="w-4 h-4" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="text-slate-100 font-semibold group-hover:text-amber-300 group-hover:underline">
                                {item.materialName}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {item.specification ? `${item.specification} · ` : ''}Unit: {item.unit}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-slate-200 font-semibold">{item.category}</div>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold ${policyMeta.badgeClass}`}
                            title={policyMeta.description}
                          >
                            {policyMeta.shortLabel}
                          </span>
                        </td>
                        <td className="py-3 px-2.5 text-right tabular-nums whitespace-nowrap font-semibold text-emerald-300">
                          {hasUnitCost
                            ? `₹${Number(item.unitCost).toLocaleString('en-IN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`
                            : <span className="text-slate-500 font-normal">—</span>}
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums text-slate-400">
                          {item.openingStock}
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums text-emerald-400">
                          +{item.receivedStock}
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums text-rose-400">
                          -{item.issuedStock}
                        </td>
                        <td className="py-3 px-2.5 text-right tabular-nums font-bold whitespace-nowrap">
                          <span className={isLow ? 'text-rose-400 font-bold' : 'text-slate-100'}>
                            {item.currentStock} {item.unit}
                          </span>
                          {isLow && (
                            <span className="ml-1 text-[10px] text-rose-400 font-semibold">LOW</span>
                          )}
                        </td>
                        <td className="py-3 px-2.5 text-right tabular-nums whitespace-nowrap font-semibold text-slate-200">
                          {hasUnitCost
                            ? `₹${itemStockValue.toLocaleString('en-IN', {
                                maximumFractionDigits: 2,
                              })}`
                            : <span className="text-slate-500 font-normal">—</span>}
                        </td>
                        <td className="py-3 px-2.5 text-right tabular-nums text-slate-400">
                          {item.minimumStock}
                        </td>
                        <td className="py-3 px-3 text-slate-300 font-semibold whitespace-nowrap">
                          {item.rackLocation}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {canManageStore && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditItem(item)}
                                className="px-2 py-1 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                                title="Edit SAP Code, Unit Cost & Part Master details"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                            )}
                            {canAdjust ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustItem(item);
                                  setAdjustQty(5);
                                  setAdjustReason('Physical stock audit reconciliation');
                                }}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded text-[11px] font-medium"
                              >
                                Adjust
                              </button>
                            ) : !canManageStore ? (
                              <span className="text-[10px] text-slate-500">Store Keeper Only</span>
                            ) : null}
                            {canManageStore && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMasterItem(item)}
                                className="px-2 py-1 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                                title="Delete this material from Stock Master"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: IMPORT STOCK DATA AS PER DATE */}
      {activeTab === 'import_by_date' && (
        <div className="bg-slate-850 p-6 rounded-lg border border-slate-800 space-y-5 max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-emerald-400" />
                Import Store Ledger Data As Per Date
              </h2>
              <p className="text-slate-400 text-[11px] mt-0.5">
                Upload an Excel (.xlsx/.xls/.csv) Store Ledger sheet or paste CSV rows matching the 16-column Store Ledger template.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadLedgerTemplate}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700 rounded text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Template</span>
              </button>
              {canEditLedger && (
                <button
                  type="button"
                  onClick={() => ledgerFileInputRef.current?.click()}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Excel File</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleLoadSampleStockData}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded text-xs font-semibold"
              >
                Load Sample CSV
              </button>
            </div>
          </div>

          {importFeedback && (
            <div className="p-3 bg-emerald-500/15 border border-emerald-500/30 rounded text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{importFeedback}</span>
            </div>
          )}

          <form onSubmit={handleImportByDateSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-400 mb-1 font-bold">Default Transaction Record Date</label>
                <input
                  type="date"
                  value={importDate}
                  onChange={(e) => setImportDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200 font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Recording Store Keeper</label>
                <input
                  type="text"
                  disabled
                  value={`${currentUser.name} (${currentUser.role})`}
                  className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-slate-400"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap justify-between items-center gap-1 mb-1">
                <label className="text-slate-400 font-bold">
                  Store Ledger CSV Data (16-Column Template or Compact 5-Column Format)
                </label>
                <span className="text-[10px] text-slate-500">
                  Date,Month,Shift,Material Code,Material Name,Specification,Classification,Current Stock,Qty,Unit,Movement (In/Out),New/Replacement,Status,Area,Department,Applicant
                </span>
              </div>
              <textarea
                rows={8}
                value={importCsvText}
                onChange={(e) => setImportCsvText(e.target.value)}
                placeholder="Paste Store Ledger CSV rows here..."
                className="w-full bg-slate-900 border border-slate-700 rounded p-3 text-slate-200 font-mono text-[11px]"
                required
              />
            </div>

            <div className="pt-3 border-t border-slate-800 flex justify-end">
              <button
                type="submit"
                disabled={!canEditLedger}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold rounded-lg transition-colors flex items-center gap-2"
              >
                <Upload className="w-4 h-4" />
                <span>Commit Ledger Data for {importDate}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADD / EDIT STORE LEDGER ENTRY MODAL (ALL 16 TEMPLATE FIELDS) */}
      {showLedgerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-amber-400" />
                  <span>{editingTxId ? 'Edit Store Ledger Entry' : 'Add Store Ledger Entry'}</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Select an existing Material Code to auto-fill Name, Specification, Classification & live Current Stock, or type manually.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLedgerModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLedgerEntry} className="space-y-4">
              {/* Row 1: Date, Month, Shift */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Date *</label>
                  <input
                    type="date"
                    value={txDate}
                    onChange={(e) => {
                      setTxDate(e.target.value);
                      setTxMonth(formatMonthFromDate(e.target.value));
                    }}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Month *</label>
                  <input
                    type="text"
                    value={txMonth}
                    onChange={(e) => setTxMonth(e.target.value)}
                    placeholder="e.g. Nov-2026"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Shift *</label>
                  <select
                    value={txShift}
                    onChange={(e) => setTxShift(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  >
                    <option value="Day Shift">Day Shift</option>
                    <option value="Night Shift">Night Shift</option>
                    <option value="General Shift">General Shift</option>
                  </select>
                </div>
              </div>

              {/* Row 2: Material Code, Material Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Material Code *</label>
                  <input
                    type="text"
                    list="ledger-material-codes"
                    value={txMaterialCode}
                    onChange={(e) => handleLedgerMaterialCodeChange(e.target.value)}
                    placeholder="Select or type code..."
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-amber-400 font-bold"
                    required
                  />
                  <datalist id="ledger-material-codes">
                    {inventory.map((item) => (
                      <option key={item.id} value={item.materialCode}>
                        {item.materialName} (Stock: {item.currentStock})
                      </option>
                    ))}
                  </datalist>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-400 mb-1 font-semibold">Material Name *</label>
                  <input
                    type="text"
                    value={txMaterialName}
                    onChange={(e) => setTxMaterialName(e.target.value)}
                    placeholder="Enter material name..."
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-semibold"
                    required
                  />
                </div>
              </div>

              {/* Row 3: Specification, Classification */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Specification</label>
                  <input
                    type="text"
                    value={txSpecification}
                    onChange={(e) => setTxSpecification(e.target.value)}
                    placeholder="e.g. Cat6 Shielded 1m / 16x50mm / 24V DC"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Classification</label>
                  <input
                    type="text"
                    list="ledger-classification-list"
                    value={txClassification}
                    onChange={(e) => setTxClassification(e.target.value)}
                    placeholder="Type classification manually..."
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  />
                  <datalist id="ledger-classification-list">
                    {inventoryCategories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Row 4: Movement (In/Out), Qty, Unit, Current Stock */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Movement (In/Out) *</label>
                  <select
                    value={txMovement}
                    onChange={(e) => {
                      const val = e.target.value as 'In' | 'Out' | 'Adjustment';
                      setTxMovement(val);
                      if (!editingTxId) {
                        setTxStatus(val === 'In' ? 'Received' : val === 'Out' ? 'Issued' : 'Completed');
                        setTxNewOrReplacement(val === 'In' ? 'New' : val === 'Out' ? 'Replacement' : 'N/A');
                      }
                    }}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-bold"
                  >
                    <option value="In">In (Receipt)</option>
                    <option value="Out">Out (Issue)</option>
                    <option value="Adjustment">Adjustment</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Qty *</label>
                  <input
                    type="number"
                    min={0}
                    value={txQty}
                    onChange={(e) => setTxQty(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-bold tabular-nums"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Unit *</label>
                  <input
                    type="text"
                    list="ledger-unit-list"
                    value={txUnit}
                    onChange={(e) => setTxUnit(e.target.value)}
                    placeholder="PCS / SET"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 uppercase"
                    required
                  />
                  <datalist id="ledger-unit-list">
                    <option value="PCS" />
                    <option value="SET" />
                    <option value="ROLL" />
                    <option value="MTR" />
                    <option value="BOX" />
                    <option value="NOS" />
                    <option value="PAIR" />
                    <option value="KG" />
                    <option value="LTR" />
                  </datalist>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Current Stock</label>
                  {editingTxId || !matchedModalInventory ? (
                    <input
                      type="number"
                      min={0}
                      value={txCurrentStock}
                      onChange={(e) => setTxCurrentStock(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-emerald-400 font-bold tabular-nums"
                    />
                  ) : (
                    <div
                      className={`w-full bg-slate-950 border rounded p-2 font-bold tabular-nums ${
                        modalTriggersReorderAlert
                          ? projectedStock <= 0
                            ? 'border-rose-500/70 text-rose-400'
                            : 'border-amber-500/70 text-amber-300'
                          : 'border-slate-700 text-emerald-400'
                      }`}
                    >
                      {projectedStock}{' '}
                      <span className="text-[10px] text-slate-500 font-normal">
                        (was {matchedModalInventory.currentStock})
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Proactive Live Reorder Alert Warning when Outward Entry crosses Reorder Level */}
              {modalTriggersReorderAlert && (
                <div
                  className={`p-3 rounded-lg border flex items-start gap-2.5 text-[11px] ${
                    projectedStock <= 0
                      ? 'bg-rose-500/15 border-rose-500/45 text-rose-200'
                      : 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      projectedStock <= 0 ? 'text-rose-400' : 'text-amber-400'
                    }`}
                  />
                  <div>
                    <div className="font-bold">
                      {projectedStock <= 0
                        ? 'CRITICAL REORDER ALERT: Stock will drop to 0 (OUT OF STOCK)'
                        : `REORDER ALERT: Projected stock (${projectedStock} ${txUnit}) is at or below reorder level (${modalReorderLevel} ${txUnit})`}
                    </div>
                    <div className="text-slate-300/90 mt-0.5">
                      Saving this outward entry will automatically flag <strong>{txMaterialCode}</strong> in the Store Ledger and add it to the Automated Reorder Alert Monitor.
                    </div>
                  </div>
                </div>
              )}

              {/* Row 5: New/Replacement, Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">New/Replacement *</label>
                  <input
                    type="text"
                    list="ledger-new-rep-list"
                    value={txNewOrReplacement}
                    onChange={(e) => setTxNewOrReplacement(e.target.value)}
                    placeholder="New or Replacement"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                  <datalist id="ledger-new-rep-list">
                    <option value="New" />
                    <option value="Replacement" />
                    <option value="Consumable" />
                    <option value="Returnable" />
                    <option value="N/A" />
                  </datalist>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Status *</label>
                  <input
                    type="text"
                    list="ledger-status-list"
                    value={txStatus}
                    onChange={(e) => setTxStatus(e.target.value)}
                    placeholder="Issued / Received / Pending"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                  <datalist id="ledger-status-list">
                    <option value="Issued" />
                    <option value="Received" />
                    <option value="Completed" />
                    <option value="Pending" />
                    <option value="Returned" />
                    <option value="Approved" />
                  </datalist>
                </div>
              </div>

              {/* Row 6: Area, Department, Applicant */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Area *</label>
                  <input
                    type="text"
                    list="ledger-area-list"
                    value={txArea}
                    onChange={(e) => setTxArea(e.target.value)}
                    placeholder="e.g. Shed 3 · Line 5"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                  <datalist id="ledger-area-list">
                    {areaOptions.map((a) => (
                      <option key={a} value={a} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Department *</label>
                  <input
                    type="text"
                    list="ledger-dept-list"
                    value={txDepartment}
                    onChange={(e) => setTxDepartment(e.target.value)}
                    placeholder="e.g. Equipment"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                  <datalist id="ledger-dept-list">
                    {STANDARD_DEPARTMENTS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Applicant *</label>
                  <input
                    type="text"
                    list="ledger-applicant-list"
                    value={txApplicant}
                    onChange={(e) => setTxApplicant(e.target.value)}
                    placeholder="Requester / Applicant name"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                  <datalist id="ledger-applicant-list">
                    {applicantOptions.map((a) => (
                      <option key={a} value={a} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Given By (Auto-decided from Logged-In User's Login ID) */}
              <div className="px-3 py-2 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-cyan-300 font-bold">
                  Given By (Auto from Login ID):
                </span>
                <span className="text-slate-200 font-semibold">
                  {currentUser.name.replace(/\s*\([^)]*\)\s*$/, '').trim()}{' '}
                  <span className="text-cyan-300 font-bold">(ID: {currentUser.employeeId})</span>{' '}
                  <span className="text-slate-400">· {currentUser.role}</span>
                </span>
              </div>

              {/* Live Category EQ Manager Permission Policy Banner for Outward Ledger Entries */}
              {!editingTxId && txMovement === 'Out' && txEffectiveClassification && (
                <div
                  className={`p-3 rounded-lg border text-[11px] space-y-2 ${
                    txCategoryPolicy === 'mandatory'
                      ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                      : txCategoryPolicy === 'optional'
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                      : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold">
                      {txCategoryPolicy === 'mandatory' ? (
                        <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      <span>
                        {txEffectiveClassification}: {getPolicyMeta(txCategoryPolicy).fullLabel}
                      </span>
                    </div>
                  </div>
                  {txCategoryPolicy === 'mandatory' ? (
                    <p className="text-[10px] opacity-90">
                      {isEqManager
                        ? 'Your account has EQ Manager approval authority — this Outward entry will be auto-approved & issued immediately.'
                        : 'EQ Manager permission is mandatory for this category. Submitting will record this entry as "Pending EQ Manager" until approved.'}
                    </p>
                  ) : txCategoryPolicy === 'optional' ? (
                    <div className="space-y-1.5">
                      <p className="text-[10px] opacity-90">
                        Consumables do not require mandatory EQ Manager permission. Enable below only if this replacement part needs EQ Manager signoff.
                      </p>
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-xs">
                        <input
                          type="checkbox"
                          checked={txRequestEqManagerOptional}
                          onChange={(e) => setTxRequestEqManagerOptional(e.target.checked)}
                          className="accent-amber-500 w-3.5 h-3.5"
                        />
                        <span>Request EQ Manager Permission (Optional for Replacement)</span>
                      </label>
                    </div>
                  ) : (
                    <p className="text-[10px] opacity-90">
                      No EQ Manager permission needed — stock will be issued directly.
                    </p>
                  )}
                </div>
              )}

              {/* Optional Remarks */}
              <div>
                <label className="block text-slate-400 mb-1">Remarks / GRN or Request Ref (Optional)</label>
                <input
                  type="text"
                  value={txRemarks}
                  onChange={(e) => setTxRemarks(e.target.value)}
                  placeholder="Optional GRN number, machine ID, or notes..."
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowLedgerModal(false)}
                  className="px-4 py-2 rounded bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  {editingTxId
                    ? 'Save Changes'
                    : txRequiresEqManagerHold
                    ? 'Submit for EQ Manager Permission'
                    : 'Add to Store Ledger'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADJUST STOCK MODAL */}
      {adjustItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">Manual Stock Adjustment</h3>
              <button onClick={() => setAdjustItem(null)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            <form onSubmit={handleAdjustSubmit} className="space-y-4">
              <div className="p-3 bg-slate-850 rounded border border-slate-800 space-y-1">
                <div className="text-slate-100 font-bold">{adjustItem.materialName}</div>
                <div className="text-slate-400">
                  {adjustItem.materialCode} · Location: {adjustItem.rackLocation}
                </div>
                <div className="text-amber-400 font-bold mt-1">
                  Current Physical Stock: {adjustItem.currentStock} {adjustItem.unit}
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Stock Delta (Use positive or negative)</label>
                <input
                  type="number"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(parseInt(e.target.value, 10) || 0)}
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-bold"
                  required
                />
                <div className="text-[10px] text-slate-500 mt-1">
                  Resulting balance: {Math.max(0, adjustItem.currentStock + adjustQty)} {adjustItem.unit}
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Reason for Adjustment</label>
                <textarea
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  rows={2}
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  required
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAdjustItem(null)}
                  className="px-4 py-2 rounded bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Commit Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT ITEM MODAL (STOCK MASTER) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingItemId
                  ? 'Edit Material / Spare Part Master'
                  : 'Create Material / Spare Part Master'}
              </h3>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setEditingItemId(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Material Code *</label>
                  <input
                    type="text"
                    value={materialCode}
                    onChange={(e) => setMaterialCode(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">SAP Code</label>
                  <input
                    type="text"
                    value={sapCode}
                    onChange={(e) => setSapCode(e.target.value)}
                    placeholder="e.g. 4000128945"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-cyan-300 font-bold placeholder-slate-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Category / Classification *</label>
                <input
                  type="text"
                  list="manual-inventory-categories"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Enter category name manually..."
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  required
                />
                <datalist id="manual-inventory-categories">
                  {inventoryCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                {inventoryCategories.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {inventoryCategories.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCategory(c)}
                        className={`px-1.5 py-0.5 rounded text-[10px] border transition-colors ${
                          category === c
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-bold'
                            : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Material Name *</label>
                <input
                  type="text"
                  placeholder="e.g. PoE Testing Cable Harness"
                  value={materialName}
                  onChange={(e) => setMaterialName(e.target.value)}
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Specification (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Cat6 Shielded 1m RJ45 Molded"
                  value={materialSpec}
                  onChange={(e) => setMaterialSpec(e.target.value)}
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Unit</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  >
                    <option value="PCS">PCS</option>
                    <option value="SET">SET</option>
                    <option value="ROLL">ROLL</option>
                    <option value="MTR">MTR</option>
                    <option value="BOX">BOX</option>
                    <option value="NOS">NOS</option>
                    <option value="PAIR">PAIR</option>
                    <option value="KG">KG</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Unit Cost (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="e.g. 350.00"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-emerald-300 font-bold placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Opening Stock</label>
                  <input
                    type="number"
                    min={0}
                    value={openingStock}
                    onChange={(e) => setOpeningStock(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Min Alert</label>
                  <input
                    type="number"
                    min={0}
                    value={minimumStock}
                    onChange={(e) => setMinimumStock(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                </div>
              </div>

              {unitCost.trim() !== '' && !Number.isNaN(Number(unitCost)) && Number(unitCost) > 0 && (
                <div className="px-3 py-2 rounded bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center justify-between">
                  <span>Estimated Opening Stock Value:</span>
                  <span className="font-bold tabular-nums">
                    ₹{(Number(unitCost) * openingStock).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1">Rack & Bin Location</label>
                <input
                  type="text"
                  placeholder="e.g. Rack B-03, Bin 02"
                  value={rackLocation}
                  onChange={(e) => setRackLocation(e.target.value)}
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Material Image (Optional)</label>
                <div className="flex items-center gap-3">
                  {materialImageUrl ? (
                    <img
                      src={materialImageUrl}
                      alt="Material preview"
                      className="w-16 h-16 rounded border border-slate-700 bg-white object-contain shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded border border-dashed border-slate-700 bg-slate-850 flex items-center justify-center text-slate-500 shrink-0">
                      <ImageIcon className="w-6 h-6" />
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleMaterialImageFileChange}
                      className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-slate-700 file:text-slate-100 file:font-semibold hover:file:bg-slate-600 cursor-pointer"
                    />
                    {materialImageUrl && (
                      <button
                        type="button"
                        onClick={() => setMaterialImageUrl('')}
                        className="text-[11px] text-rose-400 hover:underline self-start"
                      >
                        Remove image
                      </button>
                    )}
                    {materialImageError && (
                      <div className="text-[11px] text-rose-400">{materialImageError}</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingItemId(null);
                  }}
                  className="px-4 py-2 rounded bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  {editingItemId ? 'Update Material Master' : 'Save Material Master'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANAGE MANUAL CATEGORIES & EQ MANAGER PERMISSION RULES MODAL */}
      {showCategoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-xl w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-white">
                  Manage Store Categories & EQ Manager Permission Rules ({inventoryCategories.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCategoryModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <label className="block text-slate-400">
                Add Category Manually (enter one or multiple separated by commas or new lines):
              </label>
              <textarea
                rows={2}
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                placeholder="e.g. ASSET, CONSUMABLES, GENERAL SPARE, JIG, MACHINE SPARE, STATIONARY, TESTING BOARD, TOOLS AND ACCESSORIES"
                className="w-full bg-slate-850 border border-slate-700 rounded p-2.5 text-slate-200 text-xs"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">EQ Manager Permission:</span>
                  <select
                    value={newCategoryPolicy}
                    onChange={(e) => setNewCategoryPolicy(e.target.value as any)}
                    className="bg-slate-850 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 font-semibold"
                  >
                    <option value="auto">Auto-Detect Rule (Recommended)</option>
                    <option value="mandatory">EQ Manager Mandatory</option>
                    <option value="optional">Optional (Not Mandatory)</option>
                    <option value="none">No Permission Needed</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleAddManualCategories}
                  className="px-3.5 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Category</span>
                </button>
              </div>
            </div>

            {/* Built-in EQ Manager Rule Matrix Reference */}
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1 text-[10px]">
              <div className="font-bold text-amber-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Default EQ Manager Permission & Auto-Priority Matrix</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1 text-slate-300">
                <div>
                  <span className="text-rose-400 font-bold">Mandatory → Critical:</span> ASSET, GENERAL SPARE, MACHINE SPARE, TESTING BOARD, TOOLS & ACCESSORIES
                </div>
                <div>
                  <span className="text-amber-400 font-bold">Optional → Normal / Critical:</span> CONSUMABLES (Critical if permission requested)
                </div>
                <div>
                  <span className="text-emerald-400 font-bold">No Need → Normal:</span> JIG, STATIONARY
                </div>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">
                Your Added Categories ({inventoryCategories.length}) — Permission Rule Auto-Sets Request Priority
              </div>
              {inventoryCategories.length === 0 ? (
                <div className="p-4 rounded bg-slate-950 border border-dashed border-slate-700 text-center text-slate-400 text-[11px]">
                  No categories added yet. Add your own categories above or type one directly when creating a material item.
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto space-y-1.5">
                  {inventoryCategories.map((cat) => {
                    const currentPol = getCategoryApprovalPolicy(cat);
                    const meta = getPolicyMeta(currentPol);
                    return (
                      <div
                        key={cat}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded bg-slate-950 border border-slate-800"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="text-slate-200 font-bold truncate">{cat}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${meta.badgeClass}`}>
                            {meta.shortLabel}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                              currentPol === 'mandatory'
                                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                                : currentPol === 'optional'
                                ? 'bg-amber-500/15 text-amber-200 border border-amber-500/35'
                                : 'bg-slate-800 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {meta.priorityLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={currentPol}
                            onChange={(e) =>
                              setCategoryApprovalPolicy(cat, e.target.value as CategoryApprovalPolicy)
                            }
                            className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[10px] text-slate-200 font-semibold"
                            title="Configure EQ Manager permission rule for this category (automatically sets Request Priority)"
                          >
                            <option value="mandatory">EQ Manager Mandatory</option>
                            <option value="optional">Optional (Not Mandatory)</option>
                            <option value="none">No Permission Needed</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => {
                              removeInventoryCategory(cat);
                              if (filterCategory === cat) setFilterCategory('All');
                            }}
                            className="p-1 text-slate-500 hover:text-rose-400 rounded"
                            title="Remove category"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCategoryModal(false)}
                className="px-4 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE STOCK MASTER MATERIAL CONFIRMATION MODAL */}
      {(confirmDeleteMasterItem || confirmBulkDeleteMaster) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-rose-500/45 rounded-xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>
                  {confirmDeleteMasterItem
                    ? 'Delete Material from Stock Master?'
                    : `Delete ${selectedMasterIds.length} Selected Material(s)?`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteMasterItem(null);
                  setConfirmBulkDeleteMaster(false);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmDeleteMasterItem ? (
              <div className="space-y-2 text-xs text-slate-300">
                <p>
                  You are about to permanently remove this material from the{' '}
                  <strong className="text-white">Stock Master</strong> catalog:
                </p>
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                  <div className="font-bold text-amber-400">
                    {confirmDeleteMasterItem.materialCode}
                    {confirmDeleteMasterItem.sapCode ? (
                      <span className="text-cyan-300 font-semibold ml-2">
                        · SAP {confirmDeleteMasterItem.sapCode}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-slate-100 font-semibold">
                    {confirmDeleteMasterItem.materialName}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Category: {confirmDeleteMasterItem.category} · Current Stock:{' '}
                    <span className="text-rose-300 font-bold tabular-nums">
                      {confirmDeleteMasterItem.currentStock} {confirmDeleteMasterItem.unit}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">
                  Existing Store Ledger history records will remain preserved for audit traceability.
                </p>
              </div>
            ) : (
              <div className="space-y-2 text-xs text-slate-300">
                <p>
                  You are about to permanently remove{' '}
                  <strong className="text-rose-300">{selectedMasterIds.length} material(s)</strong>{' '}
                  from the Stock Master catalog.
                </p>
                <p className="text-[11px] text-slate-400">
                  Existing Store Ledger history records will remain preserved for audit traceability.
                </p>
              </div>
            )}

            <div className="pt-2 border-t border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteMasterItem(null);
                  setConfirmBulkDeleteMaster(false);
                }}
                className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDeleteMasterItem) {
                    const code = confirmDeleteMasterItem.materialCode;
                    const name = confirmDeleteMasterItem.materialName;
                    deleteInventoryItem(confirmDeleteMasterItem.id);
                    setSelectedMasterIds((prev) =>
                      prev.filter((id) => id !== confirmDeleteMasterItem.id)
                    );
                    setConfirmDeleteMasterItem(null);
                    showToast(`Deleted ${code} (${name}) from Stock Master.`);
                  } else if (confirmBulkDeleteMaster) {
                    const count = deleteInventoryItems(selectedMasterIds);
                    setSelectedMasterIds([]);
                    setConfirmBulkDeleteMaster(false);
                    showToast(`Deleted ${count} selected material(s) from Stock Master.`);
                  }
                }}
                className="px-4 py-2 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Click-to-view Material Image Preview Modal */}
      <MaterialImageModal
        material={previewMaterial}
        onClose={() => setPreviewMaterial(null)}
        canUpload={canManageStore}
        onUpdateImage={handleUpdatePreviewImage}
      />

      {/* 100% Local Offline Bulk Excel / CSV Importer Modal */}
      {showLocalBulkImport && (
        <LocalBulkImportModal
          existingInventory={inventory}
          onClose={() => setShowLocalBulkImport(false)}
          onDownloadTemplate={handleDownloadStockMasterTemplate}
          onConfirmImport={(rows, opts) => {
            const res = importInventoryMasterExcel(rows, opts);
            showToast(
              `Imported ${res.createdCount} new material(s) and updated ${res.updatedCount} existing item(s) (+${res.totalQtyAdded} total units) locally from ${opts.sourceFileName}.`
            );
            return res;
          }}
        />
      )}
    </div>
  );
};
