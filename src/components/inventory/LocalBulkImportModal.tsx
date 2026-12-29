import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Upload,
  X,
  CheckCircle2,
  AlertTriangle,
  Download,
} from 'lucide-react';
import type { InventoryItem, StockMasterExcelRow } from '../../types';

interface LocalBulkImportModalProps {
  existingInventory: InventoryItem[];
  onClose: () => void;
  onDownloadTemplate: () => void;
  onConfirmImport: (
    rows: StockMasterExcelRow[],
    options: { sourceFileName: string; logLedgerReceipts: boolean }
  ) => { createdCount: number; updatedCount: number; totalQtyAdded: number };
}

type FieldKey =
  | 'materialCode'
  | 'sapCode'
  | 'materialName'
  | 'specification'
  | 'category'
  | 'unit'
  | 'unitCost'
  | 'qty'
  | 'minimumStock'
  | 'rackLocation';

const FIELD_CONFIG: Array<{ key: FieldKey; label: string; required?: boolean; patterns: RegExp[] }> = [
  {
    key: 'materialCode',
    label: 'Material Code',
    patterns: [/^mat(erial)?\s*code$/i, /^part\s*code$/i, /^item\s*code$/i, /^sku$/i, /^code$/i, /^part\s*no$/i],
  },
  {
    key: 'sapCode',
    label: 'SAP Code',
    patterns: [/^sap(\s*code|\s*no|\s*number)?$/i, /^erp(\s*code|\s*no)?$/i, /^material\s*no$/i],
  },
  {
    key: 'materialName',
    label: 'Material Name',
    required: true,
    patterns: [/^mat(erial)?\s*name$/i, /^item\s*name$/i, /^part\s*name$/i, /^desc(ription)?$/i, /^particulars$/i, /^name$/i],
  },
  {
    key: 'specification',
    label: 'Specification',
    patterns: [/^spec(ification)?s?$/i, /^model$/i, /^size$/i, /^make$/i, /^details$/i, /^tech/i],
  },
  {
    key: 'category',
    label: 'Category',
    patterns: [/^cat(egory)?$/i, /^class(ification)?$/i, /^group$/i, /^type$/i, /^store\s*cat/i],
  },
  {
    key: 'unit',
    label: 'Unit (UOM)',
    patterns: [/^unit$/i, /^uom$/i, /^units$/i],
  },
  {
    key: 'unitCost',
    label: 'Unit Cost (₹)',
    patterns: [/unit\s*cost/i, /unit\s*price/i, /^rate$/i, /^cost$/i, /^price$/i, /^value$/i],
  },
  {
    key: 'qty',
    label: 'Qty / Opening Stock',
    patterns: [/^opening(\s*stock|\s*qty)?$/i, /^current\s*stock$/i, /^qty$/i, /^quantity$/i, /^stock$/i, /^balance$/i, /^count$/i, /^nos$/i, /^add\s*qty$/i],
  },
  {
    key: 'minimumStock',
    label: 'Min / Reorder Level',
    patterns: [/^min(imum)?(\s*stock|\s*level|\s*qty)?$/i, /^reorder(\s*level|\s*qty)?$/i],
  },
  {
    key: 'rackLocation',
    label: 'Rack / Bin Location',
    patterns: [/rack/i, /bin/i, /location/i, /shelf/i, /store\s*loc/i],
  },
];

function cleanNumber(raw: unknown): number | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.max(0, raw) : undefined;
  const cleaned = String(raw).replace(/[₹$€£,\s]/g, '').replace(/^Rs\.?/i, '').trim();
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.max(0, n) : undefined;
}

function autoDetectMapping(headers: string[]): Record<FieldKey, number> {
  const mapping: Record<FieldKey, number> = {
    materialCode: -1,
    sapCode: -1,
    materialName: -1,
    specification: -1,
    category: -1,
    unit: -1,
    unitCost: -1,
    qty: -1,
    minimumStock: -1,
    rackLocation: -1,
  };

  const usedIndices = new Set<number>();

  // Pass 1: exact pattern match
  for (const field of FIELD_CONFIG) {
    const idx = headers.findIndex(
      (h, i) => !usedIndices.has(i) && field.patterns.some((re) => re.test(h.trim()))
    );
    if (idx >= 0) {
      mapping[field.key] = idx;
      usedIndices.add(idx);
    }
  }

  // Pass 2: loose substring fallback for any unmapped field
  const fallbackKeywords: Record<FieldKey, string[]> = {
    materialCode: ['mat code', 'item code', 'part code', 'sku', 'code'],
    sapCode: ['sap', 'erp'],
    materialName: ['material', 'description', 'item', 'part name', 'name'],
    specification: ['spec', 'model', 'dimension'],
    category: ['category', 'class', 'group'],
    unit: ['uom', 'unit'],
    unitCost: ['cost', 'price', 'rate'],
    qty: ['stock', 'qty', 'quantity', 'opening', 'balance'],
    minimumStock: ['min', 'reorder'],
    rackLocation: ['rack', 'bin', 'loc', 'shelf'],
  };

  for (const field of FIELD_CONFIG) {
    if (mapping[field.key] >= 0) continue;
    const idx = headers.findIndex((h, i) => {
      if (usedIndices.has(i)) return false;
      const lower = h.trim().toLowerCase();
      return fallbackKeywords[field.key].some((kw) => lower.includes(kw));
    });
    if (idx >= 0) {
      mapping[field.key] = idx;
      usedIndices.add(idx);
    }
  }

  return mapping;
}

export const LocalBulkImportModal: React.FC<LocalBulkImportModalProps> = ({
  existingInventory,
  onClose,
  onDownloadTemplate,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [workbookRef, setWorkbookRef] = useState<XLSX.WorkBook | null>(null);

  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<unknown[][]>([]);
  const [mapping, setMapping] = useState<Record<FieldKey, number>>({
    materialCode: -1,
    sapCode: -1,
    materialName: -1,
    specification: -1,
    category: -1,
    unit: -1,
    unitCost: -1,
    qty: -1,
    minimumStock: -1,
    rackLocation: -1,
  });
  const [logLedgerReceipts, setLogLedgerReceipts] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSheetFromWorkbook = (wb: XLSX.WorkBook, sheetName: string) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) {
      setHeaders([]);
      setRawRows([]);
      return;
    }

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: true,
    });

    // Find first non-empty row as header
    let headerIdx = matrix.findIndex(
      (r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== '')
    );
    if (headerIdx < 0) headerIdx = 0;

    const maxCols = matrix.reduce(
      (max, r) => (Array.isArray(r) && r.length > max ? r.length : max),
      0
    );

    const headerRow = Array.isArray(matrix[headerIdx]) ? matrix[headerIdx] : [];
    const parsedHeaders: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      const val = String(headerRow[c] ?? '').trim();
      parsedHeaders.push(val || `Column ${c + 1}`);
    }

    const dataRows = matrix
      .slice(headerIdx + 1)
      .filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));

    setHeaders(parsedHeaders);
    setRawRows(dataRows);
    setMapping(autoDetectMapping(parsedHeaders));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv')) {
      setErrorMsg('Please select a valid .xlsx, .xls, or .csv file.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array', raw: true });
      if (!wb.SheetNames || wb.SheetNames.length === 0) {
        setErrorMsg('This file has no readable sheets.');
        return;
      }
      setWorkbookRef(wb);
      setFileName(file.name);
      setSheetNames(wb.SheetNames);
      setSelectedSheet(wb.SheetNames[0]);
      loadSheetFromWorkbook(wb, wb.SheetNames[0]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read the spreadsheet file.');
    }
  };

  const handleSheetChange = (name: string) => {
    setSelectedSheet(name);
    if (workbookRef) {
      loadSheetFromWorkbook(workbookRef, name);
    }
  };

  const mappedRows = useMemo<StockMasterExcelRow[]>(() => {
    const out: StockMasterExcelRow[] = [];
    for (const row of rawRows) {
      const getStr = (key: FieldKey) => {
        const idx = mapping[key];
        if (idx < 0 || !Array.isArray(row)) return '';
        return String(row[idx] ?? '').trim();
      };
      const getNum = (key: FieldKey) => {
        const idx = mapping[key];
        if (idx < 0 || !Array.isArray(row)) return undefined;
        return cleanNumber(row[idx]);
      };

      const materialCode = getStr('materialCode');
      const sapCode = getStr('sapCode');
      const materialName = getStr('materialName');

      if (!materialCode && !sapCode && !materialName) continue;

      out.push({
        materialCode: materialCode || sapCode,
        sapCode: sapCode || undefined,
        materialName: materialName || materialCode || sapCode,
        specification: getStr('specification') || undefined,
        category: getStr('category') || undefined,
        unit: getStr('unit').toUpperCase() || 'PCS',
        unitCost: getNum('unitCost'),
        qty: getNum('qty') ?? 0,
        minimumStock: getNum('minimumStock'),
        rackLocation: getStr('rackLocation') || undefined,
      });
    }
    return out;
  }, [rawRows, mapping]);

  const matchStats = useMemo(() => {
    const codeSet = new Set(existingInventory.map((i) => i.materialCode.trim().toLowerCase()));
    const sapSet = new Set(
      existingInventory.filter((i) => i.sapCode).map((i) => i.sapCode!.trim().toLowerCase())
    );
    const nameSet = new Set(existingInventory.map((i) => i.materialName.trim().toLowerCase()));

    let existingCount = 0;
    let newCount = 0;
    let totalQty = 0;

    for (const r of mappedRows) {
      totalQty += Number(r.qty) || 0;
      const isMatch =
        (r.materialCode && codeSet.has(r.materialCode.trim().toLowerCase())) ||
        (r.sapCode && sapSet.has(r.sapCode.trim().toLowerCase())) ||
        (r.materialName && nameSet.has(r.materialName.trim().toLowerCase()));
      if (isMatch) existingCount++;
      else newCount++;
    }

    return { existingCount, newCount, totalQty };
  }, [mappedRows, existingInventory]);

  const handleConfirm = () => {
    if (mappedRows.length === 0) {
      setErrorMsg('No valid material rows found. Map at least Material Code, SAP Code, or Material Name.');
      return;
    }
    onConfirmImport(mappedRows, {
      sourceFileName: fileName || 'Local Excel',
      logLedgerReceipts,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg max-w-5xl w-full p-5 shadow-2xl max-h-[92vh] flex flex-col gap-4 text-xs">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-gray-200 dark:border-slate-800 shrink-0">
          <div>
            <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-[#0088cc]" />
              <span>Local Bulk Excel / CSV Import (No API Required)</span>
            </h3>
            <p className="text-xs text-gray-600 dark:text-slate-400 mt-0.5">
              Import 1,000+ materials completely offline inside your browser. Auto-matches your Excel columns and lets you adjust mapping before importing.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-500 hover:text-gray-900 dark:text-slate-400 dark:hover:text-white p-1"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Upload Zone */}
        <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-md bg-[#0088cc] hover:bg-[#006da3] text-white font-bold flex items-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{fileName ? 'Choose Different File' : 'Select Excel / CSV File'}</span>
            </button>

            <button
              type="button"
              onClick={onDownloadTemplate}
              className="px-3 py-2 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Sample Template</span>
            </button>

            {fileName && (
              <span className="text-xs text-gray-700 dark:text-slate-300 font-semibold">
                File: {fileName}
              </span>
            )}
          </div>

          {sheetNames.length > 1 && (
            <div className="flex items-center gap-2">
              <label className="text-gray-600 dark:text-slate-400 font-semibold">Sheet:</label>
              <select
                value={selectedSheet}
                onChange={(e) => handleSheetChange(e.target.value)}
                className="border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-850 rounded px-2 py-1 text-gray-900 dark:text-slate-100 font-semibold"
              >
                {sheetNames.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-md bg-rose-500/10 border border-rose-500/40 text-rose-300 flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Column Mapper & Preview */}
        {headers.length > 0 && (
          <>
            <div className="p-3.5 rounded-lg bg-gray-50 dark:bg-slate-850 border border-gray-200 dark:border-slate-800 shrink-0 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-gray-800 dark:text-slate-200">
                  Column Mapping (auto-detected from your Excel headers)
                </span>
                <span className="text-gray-600 dark:text-slate-400 tabular-nums">
                  {mappedRows.length.toLocaleString()} valid rows ·{' '}
                  <strong className="text-emerald-400">{matchStats.newCount.toLocaleString()} new</strong> ·{' '}
                  <strong className="text-cyan-400">{matchStats.existingCount.toLocaleString()} existing (add stock)</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {FIELD_CONFIG.map((field) => (
                  <label key={field.key} className="block">
                    <span className="block text-[11px] font-semibold text-gray-600 dark:text-slate-400 mb-0.5">
                      {field.label}
                      {field.required ? ' *' : ''}
                    </span>
                    <select
                      value={mapping[field.key]}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [field.key]: Number(e.target.value),
                        }))
                      }
                      className="w-full border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded px-2 py-1 text-[11px] text-gray-900 dark:text-slate-100"
                    >
                      <option value={-1}>— Skip / Not in sheet —</option>
                      {headers.map((h, i) => (
                        <option key={`${h}-${i}`} value={i}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>

            {/* First 20-Row Preview Table */}
            <div className="flex-1 overflow-auto border border-gray-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead className="sticky top-0 bg-gray-100 dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 text-gray-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2 px-2.5 font-bold">#</th>
                    <th className="py-2 px-2.5 font-bold">Material Code</th>
                    <th className="py-2 px-2.5 font-bold">SAP Code</th>
                    <th className="py-2 px-2.5 font-bold">Material Name</th>
                    <th className="py-2 px-2.5 font-bold">Specification</th>
                    <th className="py-2 px-2.5 font-bold">Category</th>
                    <th className="py-2 px-2.5 font-bold">Unit</th>
                    <th className="py-2 px-2.5 font-bold text-right">Qty / Stock</th>
                    <th className="py-2 px-2.5 font-bold text-right">Unit Cost</th>
                    <th className="py-2 px-2.5 font-bold">Rack</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-800/70">
                  {mappedRows.slice(0, 20).map((row, idx) => (
                    <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-slate-800/40">
                      <td className="py-1.5 px-2.5 text-gray-400 tabular-nums">{idx + 1}</td>
                      <td className="py-1.5 px-2.5 font-bold text-gray-900 dark:text-slate-100 whitespace-nowrap">
                        {row.materialCode || '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-cyan-400 whitespace-nowrap">
                        {row.sapCode || '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-gray-800 dark:text-slate-200">
                        {row.materialName}
                      </td>
                      <td className="py-1.5 px-2.5 text-gray-500 dark:text-slate-400">
                        {row.specification || '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-gray-700 dark:text-slate-300 whitespace-nowrap">
                        {row.category || 'Uncategorized'}
                      </td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{row.unit || 'PCS'}</td>
                      <td className="py-1.5 px-2.5 text-right font-bold tabular-nums">
                        {row.qty}
                      </td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums">
                        {row.unitCost !== undefined ? `₹${row.unitCost}` : '—'}
                      </td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{row.rackLocation || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {mappedRows.length > 20 && (
                <div className="px-3 py-2 text-center text-[11px] text-gray-500 dark:text-slate-400 border-t border-gray-200 dark:border-slate-800">
                  Showing first 20 rows of {mappedRows.length.toLocaleString()}. All {mappedRows.length.toLocaleString()} rows will be imported.
                </div>
              )}
            </div>
          </>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-200 dark:border-slate-800 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={logLedgerReceipts}
              onChange={(e) => setLogLedgerReceipts(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#0088cc]"
            />
            <span>Also log Store Ledger receipt entries for imported stock (keep unchecked for faster 1,000+ row import)</span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={mappedRows.length === 0}
              className="px-5 py-2 rounded-md bg-[#0088cc] hover:bg-[#006da3] disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                Import All ({mappedRows.length.toLocaleString()} Materials)
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
