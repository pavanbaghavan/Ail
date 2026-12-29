import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MaterialRequest, MaterialRequestType, RequestPriority } from '../../types';
import {
  evaluateCategoriesPolicy,
  getPolicyMeta,
  resolvePriorityForPolicy,
} from '../../utils/categoryPermissions';
import {
  buildSearchableMaterialCatalog,
  findMaterialMatch,
  MaterialSearchInput,
  SearchableMaterial,
} from '../common/MaterialSearchInput';
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  ClipboardList,
  LogIn,
  Moon,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';

interface PublicMaterialRequestPortalProps {
  onOpenLogin: () => void;
}

interface FormItem {
  materialCode: string;
  materialName: string;
  category: string;
  requestedQty: number;
  unit: string;
}

const DEPARTMENT_OPTIONS = [
  'Production / Final Assembly',
  'SMT & PCB',
  'Quality (QC / OQC)',
  'Equipment Line Support',
  'Process Engineering',
  'IE / Maintenance',
  'TRC',
  'Other',
];

const UNIT_OPTIONS = ['PCS', 'NOS', 'SET', 'MTR', 'KG', 'BOX', 'ROLL', 'LTR', 'PKT'];

export const PublicMaterialRequestPortal: React.FC<PublicMaterialRequestPortalProps> = ({
  onOpenLogin,
}) => {
  const {
    createRequest,
    inventory,
    transactions,
    categoryApprovalPolicies,
    getCategoryApprovalPolicy,
    plantSheds,
    systemConfig,
    theme,
    setTheme,
  } = useApp();

  const materialCatalog = useMemo(
    () => buildSearchableMaterialCatalog(inventory, transactions),
    [inventory, transactions]
  );

  const defaultShed = plantSheds[0]?.name || 'Shed 1';
  const defaultLine = plantSheds[0]?.lines[0] || 'Line 1';

  const makeBlankItem = (): FormItem => ({
    materialCode: '',
    materialName: '',
    category: '',
    requestedQty: 1,
    unit: 'PCS',
  });

  // Requester identity (no login required)
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmployeeId, setRequesterEmployeeId] = useState('');
  const [department, setDepartment] = useState(DEPARTMENT_OPTIONS[0]);
  const [shed, setShed] = useState(defaultShed);
  const [productionLine, setProductionLine] = useState(defaultLine);

  // Request fields
  const [items, setItems] = useState<FormItem[]>([makeBlankItem()]);
  const [newOrReplacement, setNewOrReplacement] = useState<MaterialRequestType>('Replacement');
  const [priority, setPriority] = useState<RequestPriority>('Normal');
  const [optionalEqManagerToggle, setOptionalEqManagerToggle] = useState(false);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<MaterialRequest | null>(null);

  // Keep shed/line valid if plant sheds change
  useEffect(() => {
    if (plantSheds.length > 0 && !plantSheds.some((s) => s.name === shed)) {
      setShed(plantSheds[0].name);
      if (plantSheds[0].lines[0]) {
        setProductionLine(plantSheds[0].lines[0]);
      }
    }
  }, [plantSheds, shed]);

  // Evaluate category-based EQ Manager permission policy live
  const formPolicyEval = useMemo(() => {
    const cats = items.map((it) => {
      const matched =
        findMaterialMatch(materialCatalog, it.materialCode) ||
        findMaterialMatch(materialCatalog, it.materialName);
      return it.category || matched?.category || '';
    });
    return evaluateCategoriesPolicy(cats, categoryApprovalPolicies);
  }, [items, materialCatalog, categoryApprovalPolicies]);

  useEffect(() => {
    setPriority(
      resolvePriorityForPolicy(formPolicyEval.effectivePolicy, optionalEqManagerToggle)
    );
  }, [formPolicyEval.effectivePolicy, optionalEqManagerToggle]);

  const availableLines = useMemo(() => {
    const shedObj = plantSheds.find((s) => s.name === shed);
    return Array.from(
      new Set([
        ...(shedObj?.lines || []),
        ...plantSheds.flatMap((s) => s.lines),
        ...(productionLine ? [productionLine] : []),
      ])
    );
  }, [plantSheds, shed, productionLine]);

  const handleAddItem = () => {
    if (items.length >= 10) return;
    setItems((prev) => [...prev, makeBlankItem()]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSelectMaterial = (index: number, mat: SearchableMaterial) => {
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              materialCode: mat.materialCode,
              materialName: mat.materialName,
              category: mat.category || '',
              unit: mat.unit || item.unit || 'PCS',
            }
          : item
      )
    );
  };

  const handleItemNameChange = (index: number, nameValue: string) => {
    const matched = findMaterialMatch(materialCatalog, nameValue);
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              materialName: nameValue,
              materialCode: matched ? matched.materialCode : item.materialCode,
              category: matched ? matched.category : item.category,
              unit: matched ? matched.unit : item.unit,
            }
          : item
      )
    );
  };

  const handleItemCodeChange = (index: number, codeValue: string) => {
    const matched = findMaterialMatch(materialCatalog, codeValue);
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              materialCode: codeValue,
              materialName: matched ? matched.materialName : item.materialName,
              category: matched ? matched.category : item.category,
              unit: matched ? matched.unit : item.unit,
            }
          : item
      )
    );
  };

  const handleItemQtyChange = (index: number, qty: number) => {
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, requestedQty: Math.max(1, qty) } : item
      )
    );
  };

  const handleItemUnitChange = (index: number, unit: string) => {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, unit } : item))
    );
  };

  const resetForm = () => {
    setItems([makeBlankItem()]);
    setNewOrReplacement('Replacement');
    setOptionalEqManagerToggle(false);
    setPriority('Normal');
    setReason('');
    setDescription('');
    setFormError(null);
    setSubmittedRequest(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = requesterName.trim();
    const cleanEmpId = requesterEmployeeId.trim();

    if (!cleanName) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!cleanEmpId) {
      setFormError('Please enter your Employee ID.');
      return;
    }

    const validItems = items.filter(
      (it) => it.materialName.trim() !== '' && it.materialCode.trim() !== ''
    );
    if (validItems.length === 0) {
      setFormError('Please enter at least one material (Name and Code).');
      return;
    }

    if (!reason.trim()) {
      setFormError('Please enter the reason for your request.');
      return;
    }
    if (!description.trim()) {
      setFormError('Please enter a short technical description.');
      return;
    }

    const matchedShedObj = plantSheds.find((s) => s.name === shed);
    const displayRequester = `${cleanName} (ID: ${cleanEmpId})`;

    const created = createRequest(
      {
        requesterId: `pub-${cleanEmpId}`,
        requesterEmployeeId: cleanEmpId,
        requesterName: displayRequester,
        requesterRole: 'Line Leader',
        department,
        productionArea: matchedShedObj?.description || shed,
        productionLine,
        shed,
        items: validItems.map((it, idx) => {
          const matched = inventory.find(
            (inv) =>
              inv.materialCode.trim().toLowerCase() === it.materialCode.trim().toLowerCase()
          );
          return {
            id: `item-${Date.now()}-${idx}`,
            materialCode: it.materialCode.trim(),
            materialName: it.materialName.trim(),
            category: it.category || matched?.category || '',
            requestedQty: it.requestedQty,
            unit: it.unit || matched?.unit || 'PCS',
          };
        }),
        materialCode: validItems[0].materialCode.trim(),
        materialName: validItems[0].materialName.trim(),
        requestedQty: validItems[0].requestedQty,
        priority,
        newOrReplacement,
        approvalPolicy: formPolicyEval.effectivePolicy,
        eqManagerPermissionRequested:
          formPolicyEval.effectivePolicy === 'mandatory' ? true : optionalEqManagerToggle,
        reason: reason.trim(),
        description: description.trim(),
      },
      { isPublicSubmission: true }
    );

    setSubmittedRequest(created);
  };

  return (
    <div className="min-h-screen bg-[#f4f7fa] dark:bg-slate-900 text-[#0f172a] dark:text-slate-100 flex flex-col">
      {/* Branded Top Bar */}
      <header className="relative h-14 px-4 sm:px-6 border-b border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div
          className="absolute top-0 left-0 right-0 h-[3px] pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, #0088cc 0%, #0088cc 50%, #f5b800 50%, #f5b800 68%, #dc2626 68%, #dc2626 100%)',
          }}
          aria-hidden="true"
        />

        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center dark:bg-white rounded px-1 py-0.5 shrink-0">
            <img
              src="/assets/aistudio/Ad_85a4c0f0.png"
              alt="Aditya Building the Future"
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain shrink-0"
            />
          </div>
          <div className="min-w-0 flex items-center gap-2">
            <span className="hidden sm:inline text-base font-bold text-[#1f2937] dark:text-slate-100 truncate">
              AIL Dixon Technologies
            </span>
            <span className="hidden md:inline text-gray-300 dark:text-slate-700">|</span>
            <span className="hidden md:inline text-xs font-semibold text-[#0070a8] dark:text-sky-300 whitespace-nowrap">
              Material Request Form
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="px-2.5 py-1.5 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{theme === 'light' ? 'Dark' : 'Light'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenLogin}
            className="px-3 py-1.5 rounded-md bg-[#0088cc] hover:bg-[#006da3] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Staff Login</span>
          </button>

          <span className="h-6 w-px bg-gray-200 dark:bg-slate-700 shrink-0 hidden sm:inline" aria-hidden="true" />

          <div className="hidden sm:flex items-center dark:bg-white rounded px-1.5 py-0.5 shrink-0">
            <img
              src="/assets/aistudio/CPlus_0e6daea3.png"
              alt="CP PLUS"
              referrerPolicy="no-referrer"
              className="h-5 w-auto object-contain shrink-0"
            />
          </div>
        </div>
      </header>

      {/* Main Content — Direct Material Request Form ONLY */}
      <main className="flex-1 py-6 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto space-y-5">
          {/* Page Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0088cc] dark:text-sky-400">
                Direct Request · No Login Required
              </div>
              <h1 className="text-2xl font-bold text-[#0f172a] dark:text-white mt-0.5 flex items-center gap-2">
                <ClipboardList className="w-6 h-6 text-[#0088cc] dark:text-sky-400 shrink-0" />
                <span>Material Request</span>
              </h1>
              <p className="text-xs text-[#475569] dark:text-slate-400 mt-1">
                Enter your Name, Employee ID, and required materials (up to 10 items). Your request
                is sent directly to the Equipment Store team.
              </p>
            </div>
          </div>

          {submittedRequest ? (
            /* Confirmation Card */
            <div className="bg-white dark:bg-slate-950 border border-[#86efac] dark:border-emerald-500/40 rounded-xl shadow-sm overflow-hidden">
              <div
                className="h-1.5 w-full"
                style={{ background: 'linear-gradient(90deg, #16a34a 0%, #0088cc 100%)' }}
                aria-hidden="true"
              />
              <div className="p-6 sm:p-8 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-full bg-[#dcfce7] dark:bg-emerald-500/20 border border-[#16a34a]/40 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6 text-[#15803d] dark:text-emerald-400" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold text-[#0f172a] dark:text-white">
                      Material Request Submitted!
                    </h2>
                    <p className="text-sm text-[#334155] dark:text-slate-300">
                      Your request has been sent to the Equipment (EQ) Store team for review and
                      issuance. Please save your Request ID for reference.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg bg-[#e6f4fc] dark:bg-slate-900 border border-[#b6ddf2] dark:border-slate-800 text-xs">
                  <div>
                    <div className="text-[#475569] dark:text-slate-400">Request ID</div>
                    <div className="text-lg font-bold text-[#006da3] dark:text-amber-400">
                      {submittedRequest.id}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#475569] dark:text-slate-400">Requested By</div>
                    <div className="font-bold text-[#0f172a] dark:text-slate-100 mt-0.5">
                      {submittedRequest.requesterName}
                    </div>
                    <div className="text-[#475569] dark:text-slate-400">
                      {submittedRequest.department}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#475569] dark:text-slate-400">Location &amp; Status</div>
                    <div className="font-bold text-[#0f172a] dark:text-slate-100 mt-0.5">
                      {submittedRequest.shed} · {submittedRequest.productionLine}
                    </div>
                    <div className="text-[#15803d] dark:text-emerald-400 font-semibold">
                      {submittedRequest.status}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#0f172a] dark:text-slate-200">
                    Requested Items ({submittedRequest.items.length})
                  </div>
                  <div className="divide-y divide-gray-200 dark:divide-slate-800 border border-gray-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    {submittedRequest.items.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white dark:bg-slate-900 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0f172a] dark:text-slate-100 truncate">
                            {it.materialName}
                          </div>
                          <div className="text-[11px] text-[#475569] dark:text-slate-400">
                            Code: {it.materialCode}
                            {it.category ? ` · ${it.category}` : ''}
                          </div>
                        </div>
                        <span className="font-bold text-[#006da3] dark:text-amber-400 whitespace-nowrap">
                          {it.requestedQty} {it.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 dark:border-slate-800">
                  <span className="text-xs text-[#475569] dark:text-slate-400">
                    Type: <strong className="text-[#0f172a] dark:text-slate-200">{submittedRequest.newOrReplacement}</strong> · Priority:{' '}
                    <strong className={submittedRequest.priority === 'Critical' ? 'text-[#dc2626] dark:text-rose-400' : 'text-[#15803d] dark:text-emerald-400'}>
                      {submittedRequest.priority}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-5 py-2.5 rounded-lg bg-[#0088cc] hover:bg-[#006da3] text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Submit Another Request</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Direct Material Request Form Card */
            <form
              onSubmit={handleSubmit}
              className="bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl shadow-sm"
            >
              <div
                className="h-1 w-full rounded-t-xl"
                style={{
                  background:
                    'linear-gradient(90deg, #0088cc 0%, #0088cc 50%, #f5b800 50%, #f5b800 68%, #dc2626 68%, #dc2626 100%)',
                }}
                aria-hidden="true"
              />

              <div className="p-5 sm:p-6 space-y-6 text-xs">
                {formError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-[#fee2e2] dark:bg-rose-500/15 border border-[#dc2626]/50 text-[#991b1b] dark:text-rose-300 flex items-center gap-2 text-xs font-semibold"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Section 1: Requester Details (Name & Employee ID) */}
                <div className="p-4 rounded-lg bg-[#e6f4fc] dark:bg-slate-900 border border-[#b6ddf2] dark:border-slate-800 space-y-3.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0f172a] dark:text-white">
                    <UserCheck className="w-4 h-4 text-[#0088cc] dark:text-sky-400" />
                    <span>Your Details</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <div>
                      <label
                        htmlFor="pub-req-name"
                        className="block font-bold text-[#0f172a] dark:text-slate-200 mb-1"
                      >
                        Full Name <span className="text-[#dc2626]">*</span>
                      </label>
                      <input
                        id="pub-req-name"
                        type="text"
                        value={requesterName}
                        onChange={(e) => setRequesterName(e.target.value)}
                        placeholder="Enter your full name"
                        className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2 text-[#0f172a] dark:text-slate-100 placeholder-slate-400"
                        required
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="pub-req-empid"
                        className="block font-bold text-[#0f172a] dark:text-slate-200 mb-1"
                      >
                        Employee ID <span className="text-[#dc2626]">*</span>
                      </label>
                      <input
                        id="pub-req-empid"
                        type="text"
                        value={requesterEmployeeId}
                        onChange={(e) => setRequesterEmployeeId(e.target.value)}
                        placeholder="e.g. 403648 or EMP-078"
                        className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2 text-[#0f172a] dark:text-slate-100 placeholder-slate-400 font-bold"
                        required
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="pub-req-dept"
                        className="block font-bold text-[#0f172a] dark:text-slate-200 mb-1"
                      >
                        Department
                      </label>
                      <select
                        id="pub-req-dept"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2 text-[#0f172a] dark:text-slate-100"
                      >
                        {DEPARTMENT_OPTIONS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Section 2: Location, Type & Priority */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label
                      htmlFor="pub-req-shed"
                      className="block font-semibold text-[#334155] dark:text-slate-300 mb-1"
                    >
                      Shed
                    </label>
                    <select
                      id="pub-req-shed"
                      value={shed}
                      onChange={(e) => {
                        const nextShed = e.target.value;
                        setShed(nextShed);
                        const shedObj = plantSheds.find((s) => s.name === nextShed);
                        if (
                          shedObj &&
                          shedObj.lines.length > 0 &&
                          !shedObj.lines.includes(productionLine)
                        ) {
                          setProductionLine(shedObj.lines[0]);
                        }
                      }}
                      className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2 text-[#0f172a] dark:text-slate-100"
                    >
                      {plantSheds.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                          {s.description ? ` (${s.description})` : ''}
                        </option>
                      ))}
                      {!plantSheds.some((s) => s.name === shed) && shed && (
                        <option value={shed}>{shed}</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="pub-req-line"
                      className="block font-semibold text-[#334155] dark:text-slate-300 mb-1"
                    >
                      Production Line
                    </label>
                    <select
                      id="pub-req-line"
                      value={productionLine}
                      onChange={(e) => setProductionLine(e.target.value)}
                      className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2 text-[#0f172a] dark:text-slate-100"
                    >
                      {availableLines.map((line) => (
                        <option key={line} value={line}>
                          {line}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#334155] dark:text-slate-300 mb-1">
                      Request Type <span className="text-[#dc2626]">*</span>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNewOrReplacement('New')}
                        className={`py-2 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                          newOrReplacement === 'New'
                            ? 'bg-[#0088cc] text-white border-[#006da3]'
                            : 'bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        New
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewOrReplacement('Replacement')}
                        className={`py-2 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                          newOrReplacement === 'Replacement'
                            ? 'bg-[#0088cc] text-white border-[#006da3]'
                            : 'bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        Replacement
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="pub-req-priority"
                        className="font-semibold text-[#334155] dark:text-slate-300"
                      >
                        Priority
                      </label>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                          priority === 'Critical'
                            ? 'bg-[#fee2e2] text-[#991b1b] border-[#dc2626]/40 dark:bg-rose-500/20 dark:text-rose-300'
                            : 'bg-[#dcfce7] text-[#14532d] border-[#16a34a]/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                        }`}
                      >
                        Auto-Synced
                      </span>
                    </div>
                    <select
                      id="pub-req-priority"
                      value={priority}
                      disabled={formPolicyEval.effectivePolicy === 'mandatory'}
                      onChange={(e) => {
                        const next = e.target.value as RequestPriority;
                        setPriority(next);
                        if (formPolicyEval.effectivePolicy === 'optional') {
                          setOptionalEqManagerToggle(next === 'Critical');
                        }
                      }}
                      className={`w-full rounded-md px-3 py-2 font-bold border ${
                        formPolicyEval.effectivePolicy === 'mandatory'
                          ? 'bg-[#fee2e2] dark:bg-rose-950/50 border-[#dc2626]/50 text-[#991b1b] dark:text-rose-200 cursor-not-allowed'
                          : priority === 'Critical'
                          ? 'bg-white dark:bg-slate-850 border-[#dc2626]/50 text-[#991b1b] dark:text-rose-300'
                          : 'bg-white dark:bg-slate-850 border-[#16a34a]/50 text-[#14532d] dark:text-emerald-300'
                      }`}
                    >
                      <option value="Normal">Normal (Store Direct)</option>
                      <option value="Critical">Critical (EQ Manager Approval)</option>
                    </select>
                  </div>
                </div>

                {/* Section 3: Material Line Items (Up to 10) */}
                <div className="space-y-3 p-4 rounded-lg bg-[#f8fbfd] dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800">
                  <div className="flex items-center justify-between border-b border-gray-200 dark:border-slate-800 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Boxes className="w-4 h-4 text-[#0088cc] dark:text-amber-400" />
                      <span className="font-bold text-sm text-[#0f172a] dark:text-slate-100">
                        Materials Required ({items.length}/10 max)
                      </span>
                    </div>
                    {items.length < 10 && (
                      <button
                        type="button"
                        onClick={handleAddItem}
                        className="px-3 py-1.5 bg-[#e6f4fc] hover:bg-[#cfe9f8] dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-[#006da3] dark:text-amber-300 border border-[#0088cc]/40 dark:border-amber-500/40 rounded-md text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Item</span>
                      </button>
                    )}
                  </div>

                  {materialCatalog.length === 0 && (
                    <div className="px-3 py-2 rounded-md bg-[#fef3c7] dark:bg-amber-500/15 border border-[#d97706]/40 text-[#92400e] dark:text-amber-200 text-[11px]">
                      No materials are in Stock Master yet — you can type the Material Name and
                      Material Code manually below.
                    </div>
                  )}

                  {materialCatalog.length > 0 && (
                    <div className="text-[11px] text-[#006da3] dark:text-sky-300 font-medium">
                      Detecting all <strong>{materialCatalog.length.toLocaleString()}</strong>{' '}
                      material{materialCatalog.length === 1 ? '' : 's'} ({inventory.length.toLocaleString()}{' '}
                      in Stock Master
                      {materialCatalog.length - inventory.length > 0
                        ? ` + ${(materialCatalog.length - inventory.length).toLocaleString()} in Store Ledger`
                        : ''}
                      ) — type any part of Name, Material Code, SAP Code, or Specification.
                    </div>
                  )}

                  <div className="space-y-3">
                    {items.map((item, idx) => {
                      const matchedInv =
                        findMaterialMatch(materialCatalog, item.materialCode) ||
                        findMaterialMatch(materialCatalog, item.materialName);
                      const catName = item.category || matchedInv?.category || '';
                      const catPol = getCategoryApprovalPolicy(catName);
                      const meta = getPolicyMeta(catPol);

                      return (
                        <div
                          key={idx}
                          className="p-3.5 rounded-lg bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 space-y-2.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-[#006da3] dark:text-amber-400">
                              Item #{idx + 1}
                            </span>
                            {items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(idx)}
                                className="text-[#dc2626] hover:underline flex items-center gap-1 cursor-pointer font-semibold"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-5">
                              <label className="block text-[11px] font-semibold text-[#334155] dark:text-slate-400 mb-0.5">
                                Material Name <span className="text-[#dc2626]">*</span>
                              </label>
                              <MaterialSearchInput
                                value={item.materialName}
                                onChange={(val) => handleItemNameChange(idx, val)}
                                onSelect={(mat) => handleSelectMaterial(idx, mat)}
                                onClear={() =>
                                  setItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx
                                        ? { ...it, materialName: '', materialCode: '', category: '' }
                                        : it
                                    )
                                  )
                                }
                                catalog={materialCatalog}
                                searchBy="name"
                                placeholder="Search material name, code, or SAP..."
                                isMatched={Boolean(matchedInv)}
                                className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md pl-8 pr-12 py-1.5 text-[#0f172a] dark:text-slate-100"
                                required
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-[#334155] dark:text-slate-400 mb-0.5">
                                Material Code / SAP <span className="text-[#dc2626]">*</span>
                              </label>
                              <MaterialSearchInput
                                value={item.materialCode}
                                onChange={(val) => handleItemCodeChange(idx, val)}
                                onSelect={(mat) => handleSelectMaterial(idx, mat)}
                                onClear={() =>
                                  setItems((prev) =>
                                    prev.map((it, i) =>
                                      i === idx
                                        ? { ...it, materialName: '', materialCode: '', category: '' }
                                        : it
                                    )
                                  )
                                }
                                catalog={materialCatalog}
                                searchBy="code"
                                placeholder="Type code or SAP code..."
                                isMatched={Boolean(matchedInv)}
                                className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md pl-8 pr-12 py-1.5 text-[#0f172a] dark:text-slate-100 font-bold"
                                required
                              />
                            </div>

                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-semibold text-[#334155] dark:text-slate-400 mb-0.5">
                                Qty &amp; Unit <span className="text-[#dc2626]">*</span>
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={1}
                                  value={item.requestedQty}
                                  onChange={(e) =>
                                    handleItemQtyChange(idx, parseInt(e.target.value, 10) || 1)
                                  }
                                  className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1.5 text-[#0f172a] dark:text-slate-100 font-bold text-center"
                                  required
                                />
                                <select
                                  value={item.unit}
                                  onChange={(e) => handleItemUnitChange(idx, e.target.value)}
                                  className="bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-1.5 py-1.5 text-[#0f172a] dark:text-slate-100 text-[11px] shrink-0"
                                >
                                  {Array.from(new Set([item.unit, ...UNIT_OPTIONS])).map((u) => (
                                    <option key={u} value={u}>
                                      {u}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>

                          {matchedInv && (
                            <div className="text-[11px] text-[#475569] dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-0.5">
                              <div className="flex items-center gap-1.5">
                                <span>
                                  Category:{' '}
                                  <strong className="text-[#0f172a] dark:text-slate-200">
                                    {catName || 'Uncategorized'}
                                  </strong>
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${meta.badgeClass}`}
                                >
                                  {meta.shortLabel}
                                </span>
                                <span>·</span>
                                <span>{matchedInv.rackLocation || 'Central Store Rack'}</span>
                              </div>
                              <span
                                className={
                                  matchedInv.currentStock >= item.requestedQty
                                    ? 'text-[#15803d] dark:text-emerald-400 font-semibold'
                                    : 'text-[#dc2626] dark:text-rose-400 font-bold'
                                }
                              >
                                In Store: {matchedInv.currentStock} {matchedInv.unit}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Category-Based EQ Manager Permission Routing Box */}
                  <div
                    className={`p-3 rounded-lg border text-[11px] space-y-1.5 ${
                      formPolicyEval.effectivePolicy === 'mandatory'
                        ? 'bg-[#fee2e2] border-[#dc2626]/50 text-[#991b1b] dark:bg-rose-500/10 dark:border-rose-500/35 dark:text-rose-200'
                        : formPolicyEval.effectivePolicy === 'optional'
                        ? 'bg-[#fef3c7] border-[#d97706]/50 text-[#92400e] dark:bg-amber-500/10 dark:border-amber-500/35 dark:text-amber-200'
                        : 'bg-[#dcfce7] border-[#16a34a]/50 text-[#14532d] dark:bg-emerald-500/10 dark:border-emerald-500/35 dark:text-emerald-200'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      {formPolicyEval.effectivePolicy === 'mandatory' ? (
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                      )}
                      <span>{getPolicyMeta(formPolicyEval.effectivePolicy).fullLabel}</span>
                    </div>

                    {formPolicyEval.effectivePolicy === 'mandatory' && (
                      <p className="text-[11px]">
                        Category rule enforced for{' '}
                        <strong>{formPolicyEval.mandatoryCategories.join(', ')}</strong>: Priority is{' '}
                        <strong>automatically set to Critical</strong> and requires{' '}
                        <strong>EQ Manager approval</strong> before issuance.
                      </p>
                    )}

                    {formPolicyEval.effectivePolicy === 'optional' && (
                      <div className="space-y-1.5">
                        <p className="text-[11px]">
                          Category <strong>{formPolicyEval.optionalCategories.join(', ')}</strong>{' '}
                          does not require mandatory EQ Manager permission. Check below only if EQ
                          Manager signoff is needed.
                        </p>
                        <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                          <input
                            type="checkbox"
                            checked={optionalEqManagerToggle}
                            onChange={(e) => setOptionalEqManagerToggle(e.target.checked)}
                            className="accent-[#0088cc] w-3.5 h-3.5"
                          />
                          <span>Request EQ Manager Permission (switches Priority to Critical)</span>
                        </label>
                      </div>
                    )}

                    {formPolicyEval.effectivePolicy === 'none' && (
                      <p className="text-[11px]">
                        No EQ Manager permission needed for these items — Priority is{' '}
                        <strong>automatically set to Normal</strong> and Store Keeper can approve
                        and issue directly.
                      </p>
                    )}
                  </div>
                </div>

                {/* Section 4: Reason & Technical Description */}
                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="pub-req-reason"
                      className="block font-bold text-[#0f172a] dark:text-slate-200 mb-1"
                    >
                      Reason for Request <span className="text-[#dc2626]">*</span>
                    </label>
                    <input
                      id="pub-req-reason"
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. Testing cable damaged on Line 3; replacement required for current shift"
                      className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2 text-[#0f172a] dark:text-slate-100"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pub-req-desc"
                      className="block font-bold text-[#0f172a] dark:text-slate-200 mb-1"
                    >
                      Technical Description / Station Details <span className="text-[#dc2626]">*</span>
                    </label>
                    <textarea
                      id="pub-req-desc"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Station affected, failure symptoms, or usage details..."
                      rows={3}
                      className="w-full bg-white dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2 text-[#0f172a] dark:text-slate-100"
                      required
                    />
                  </div>
                </div>

                {/* Submit Bar */}
                <div className="pt-4 border-t border-gray-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-[#334155] dark:text-slate-300 font-semibold text-xs cursor-pointer"
                  >
                    Clear Form
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-lg bg-[#0088cc] hover:bg-[#006da3] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      Submit Material Request ({items.length}{' '}
                      {items.length === 1 ? 'Item' : 'Items'})
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="py-4 px-6 border-t border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs text-[#475569] dark:text-slate-400 text-center">
        {systemConfig.footerText}
      </footer>
    </div>
  );
};
