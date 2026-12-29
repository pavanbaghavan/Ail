import React, { useEffect, useMemo, useRef, useState } from 'react';
import { InventoryItem, StockTransaction } from '../../types';
import { CheckCircle2, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableMaterial {
  id: string;
  materialCode: string;
  materialName: string;
  sapCode?: string;
  category: string;
  specification?: string;
  unit: string;
  currentStock: number;
  rackLocation?: string;
  source: 'master' | 'ledger';
}

const normalize = (val?: string): string =>
  (val || '').toLowerCase().replace(/\s+/g, ' ').trim();

const normalizeCompact = (val?: string): string =>
  (val || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const PLACEHOLDER_CODES = new Set([
  '',
  '-',
  '--',
  'n/a',
  'na',
  'none',
  'nil',
  'null',
  '0',
  'tbd',
]);

const isRealCode = (code?: string): boolean => !PLACEHOLDER_CODES.has(normalize(code));

/**
 * Builds a complete, deduplicated searchable material catalog from:
 * 1) Stock Master (primary) — ALL rows preserved
 * 2) Store Ledger transactions (fallback) — any distinct code+name not already in Stock Master
 * Intentionally omits unitCost / stock value / employee info so it is safe on the no-login form.
 */
export function buildSearchableMaterialCatalog(
  inventory: InventoryItem[],
  transactions: StockTransaction[] = []
): SearchableMaterial[] {
  const seenExactPairs = new Set<string>();
  const seenRealCodes = new Set<string>();
  const catalog: SearchableMaterial[] = [];

  for (const inv of inventory) {
    const code = (inv.materialCode || '').trim();
    const name = (inv.materialName || '').trim();
    if (!code && !name) continue;

    const normCode = normalize(code);
    const normName = normalize(name);
    seenExactPairs.add(`${normCode}::${normName}`);
    if (isRealCode(code)) {
      seenRealCodes.add(normCode);
    }

    catalog.push({
      id: inv.id,
      materialCode: code,
      materialName: name || code,
      sapCode: inv.sapCode?.trim() || undefined,
      category: (inv.category || '').trim(),
      specification: inv.specification?.trim() || undefined,
      unit: (inv.unit || 'PCS').trim(),
      currentStock: Number.isFinite(inv.currentStock) ? inv.currentStock : 0,
      rackLocation: inv.rackLocation?.trim() || undefined,
      source: 'master',
    });
  }

  // Fallback: include EVERY distinct material from Store Ledger that isn't already in Stock Master
  const latestLedgerByKey = new Map<string, StockTransaction>();
  for (const tx of transactions) {
    const code = (tx.materialCode || '').trim();
    const name = (tx.materialName || '').trim();
    if (!code && !name) continue;

    const normCode = normalize(code);
    const normName = normalize(name);
    const pairKey = `${normCode}::${normName}`;

    // Skip only if this exact code+name is already in Stock Master,
    // or if it has a real non-placeholder code already matched in Stock Master with blank name.
    if (seenExactPairs.has(pairKey)) continue;
    if (isRealCode(code) && seenRealCodes.has(normCode) && (!normName || normName === normCode)) {
      continue;
    }

    latestLedgerByKey.set(pairKey, tx);
  }

  latestLedgerByKey.forEach((tx, key) => {
    const code = (tx.materialCode || '').trim();
    const name = (tx.materialName || '').trim();
    catalog.push({
      id: `ledger-${tx.id || key}`,
      materialCode: code,
      materialName: name || code,
      category: (tx.classification || '').trim(),
      specification: tx.specification?.trim() || undefined,
      unit: (tx.unit || 'PCS').trim(),
      currentStock: Number.isFinite(tx.balanceAfter) ? tx.balanceAfter : 0,
      source: 'ledger',
    });
  });

  return catalog;
}

/**
 * Finds an exact or compact match by Material Code, SAP Code, or Material Name.
 */
export function findMaterialMatch(
  catalog: SearchableMaterial[],
  query: string
): SearchableMaterial | undefined {
  const q = normalize(query);
  if (!q) return undefined;
  const qCompact = normalizeCompact(query);

  // 1. Exact code / SAP / name match
  const exact = catalog.find(
    (m) =>
      (isRealCode(m.materialCode) && normalize(m.materialCode) === q) ||
      (m.sapCode && isRealCode(m.sapCode) && normalize(m.sapCode) === q) ||
      normalize(m.materialName) === q
  );
  if (exact) return exact;

  // 2. Compact alphanumeric match ignoring spaces, hyphens, slashes (for codes, SAP & names)
  if (qCompact.length >= 3) {
    return catalog.find(
      (m) =>
        (isRealCode(m.materialCode) && normalizeCompact(m.materialCode) === qCompact) ||
        (m.sapCode && isRealCode(m.sapCode) && normalizeCompact(m.sapCode) === qCompact) ||
        normalizeCompact(m.materialName) === qCompact
    );
  }

  return undefined;
}

interface MaterialSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (material: SearchableMaterial) => void;
  onClear?: () => void;
  catalog: SearchableMaterial[];
  searchBy: 'name' | 'code';
  placeholder?: string;
  required?: boolean;
  isMatched?: boolean;
  className?: string;
}

const DEFAULT_VISIBLE_LIMIT = 200;

export const MaterialSearchInput: React.FC<MaterialSearchInputProps> = ({
  value,
  onChange,
  onSelect,
  onClear,
  catalog,
  searchBy,
  placeholder,
  required,
  isMatched,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const allMatches = useMemo(() => {
    const raw = normalize(value);
    if (!raw) {
      return catalog;
    }

    const tokens = raw.split(' ').filter(Boolean);
    const compactQ = normalizeCompact(raw);

    const scored: { item: SearchableMaterial; score: number }[] = [];

    for (const item of catalog) {
      const code = normalize(item.materialCode);
      const sap = normalize(item.sapCode);
      const name = normalize(item.materialName);
      const spec = normalize(item.specification);
      const cat = normalize(item.category);
      const haystack = `${code} ${sap} ${name} ${spec} ${cat}`;

      const allTokensMatch = tokens.every((t) => haystack.includes(t));
      const compactHaystack =
        compactQ.length >= 2
          ? `${normalizeCompact(item.materialCode)} ${normalizeCompact(item.sapCode)} ${normalizeCompact(item.materialName)} ${normalizeCompact(item.specification)}`
          : '';
      const compactMatch = compactQ.length >= 2 && compactHaystack.includes(compactQ);

      if (!allTokensMatch && !compactMatch) continue;

      let score = 0;
      if (searchBy === 'code') {
        if (code === raw || (sap && sap === raw)) score = 100;
        else if (
          compactQ.length >= 2 &&
          (normalizeCompact(item.materialCode) === compactQ ||
            (item.sapCode && normalizeCompact(item.sapCode) === compactQ))
        )
          score = 96;
        else if (code.startsWith(raw) || (sap && sap.startsWith(raw))) score = 88;
        else if (code.includes(raw) || (sap && sap.includes(raw))) score = 74;
        else if (name.startsWith(raw)) score = 58;
        else if (name.includes(raw)) score = 50;
        else score = 40;
      } else {
        if (name === raw) score = 100;
        else if (code === raw || (sap && sap === raw)) score = 96;
        else if (name.startsWith(raw)) score = 88;
        else if (code.startsWith(raw) || (sap && sap.startsWith(raw))) score = 78;
        else if (name.includes(raw)) score = 64;
        else if (code.includes(raw) || (sap && sap.includes(raw))) score = 56;
        else score = 40;
      }

      if (item.source === 'master') score += 2;
      scored.push({ item, score });
    }

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        a.item.materialName.localeCompare(b.item.materialName) ||
        a.item.materialCode.localeCompare(b.item.materialCode)
    );
    return scored.map((s) => s.item);
  }, [catalog, value, searchBy]);

  const results = useMemo(
    () => (showAll ? allMatches : allMatches.slice(0, DEFAULT_VISIBLE_LIMIT)),
    [allMatches, showAll]
  );

  useEffect(() => {
    setHighlightIdx(0);
    setShowAll(false);
  }, [value, open]);

  const handleSelectItem = (item: SearchableMaterial) => {
    onSelect(item);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown') {
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.min(results.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter' && results[highlightIdx]) {
      e.preventDefault();
      handleSelectItem(results[highlightIdx]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          autoComplete="off"
          value={value}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          required={required}
          className={
            className ||
            'w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md pl-8 pr-12 py-1.5 text-[#0f172a] dark:text-slate-100'
          }
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {isMatched && (
            <CheckCircle2
              className="w-3.5 h-3.5 text-[#16a34a] dark:text-emerald-400 pointer-events-none"
              aria-label="Material matched"
            />
          )}
          {value ? (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                if (onClear) onClear();
                else onChange('');
                setOpen(true);
                inputRef.current?.focus();
              }}
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              title="Clear and search all materials"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setOpen((prev) => !prev);
                inputRef.current?.focus();
              }}
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              title="Browse all materials"
              aria-label="Browse all materials"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {open && catalog.length > 0 && (
        <div
          className="absolute left-0 right-0 top-full mt-1 z-50 bg-white dark:bg-slate-900 border border-[#6bb6dc] dark:border-slate-700 rounded-lg shadow-xl overflow-hidden min-w-[290px]"
          role="listbox"
        >
          <div className="px-2.5 py-1.5 bg-[#e6f4fc] dark:bg-slate-800 border-b border-[#b6ddf2] dark:border-slate-700 flex items-center justify-between gap-2 text-[10px] font-bold text-[#006da3] dark:text-slate-300">
            <span>
              {allMatches.length === 0
                ? 'No matching material found'
                : value.trim()
                ? `${allMatches.length.toLocaleString()} match${allMatches.length === 1 ? '' : 'es'} found`
                : `All ${catalog.length.toLocaleString()} materials — type to filter`}
            </span>
            <span className="font-normal opacity-80 whitespace-nowrap">Click to auto-fill</span>
          </div>

          {allMatches.length === 0 ? (
            <div className="px-3 py-3 text-[11px] text-[#475569] dark:text-slate-400">
              No match for &ldquo;{value}&rdquo;. Click <strong>×</strong> to browse all{' '}
              {catalog.length.toLocaleString()} materials, or type both Name &amp; Code manually.
            </div>
          ) : (
            <>
              <ul className="max-h-64 overflow-y-auto divide-y divide-gray-100 dark:divide-slate-800">
                {results.map((item, idx) => {
                  const isActive = idx === highlightIdx;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          // onMouseDown fires before blur so selection always succeeds
                          e.preventDefault();
                          handleSelectItem(item);
                        }}
                        onMouseEnter={() => setHighlightIdx(idx)}
                        className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-[11px] transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#e6f4fc] dark:bg-sky-900/40'
                            : 'bg-white dark:bg-slate-900 hover:bg-[#f0f7fc] dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#0f172a] dark:text-slate-100 truncate">
                            {item.materialName || item.materialCode}
                          </div>
                          <div className="text-[10px] text-[#475569] dark:text-slate-400 truncate">
                            <span className="font-semibold text-[#006da3] dark:text-sky-300">
                              {item.materialCode || 'No Code'}
                            </span>
                            {item.sapCode && <span> · SAP: {item.sapCode}</span>}
                            {item.category && <span> · {item.category}</span>}
                            {item.specification && <span> · {item.specification}</span>}
                          </div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap shrink-0 ${
                            item.currentStock > 0
                              ? 'bg-[#dcfce7] text-[#14532d] dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'bg-[#fee2e2] text-[#991b1b] dark:bg-rose-500/20 dark:text-rose-300'
                          }`}
                        >
                          {item.currentStock} {item.unit}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {!showAll && allMatches.length > DEFAULT_VISIBLE_LIMIT && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setShowAll(true);
                  }}
                  className="w-full py-1.5 px-3 bg-[#f0f7fc] hover:bg-[#e0f0fa] dark:bg-slate-800 dark:hover:bg-slate-700 border-t border-[#b6ddf2] dark:border-slate-700 text-[10px] font-bold text-[#006da3] dark:text-sky-300 cursor-pointer"
                >
                  Showing {DEFAULT_VISIBLE_LIMIT.toLocaleString()} of{' '}
                  {allMatches.length.toLocaleString()} — click to show all materials
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
