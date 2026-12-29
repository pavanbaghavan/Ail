import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import {
  MaterialRequest,
  MaterialRequestType,
  RequestPriority,
  RequestStatus,
  RequestItem,
} from '../../types';
import {
  evaluateCategoriesPolicy,
  getPolicyMeta,
  resolvePriorityForPolicy,
} from '../../utils/categoryPermissions';
import {
  filterVisibleMaterialRequests,
  isEqDepartmentUser,
} from '../../utils/requestVisibility';
import {
  ClipboardList,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Clock,
  PackageCheck,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  ShieldCheck,
  FileText,
  Search,
  Filter,
  Boxes,
  Download,
  Calendar,
  Lock,
  Image as ImageIcon,
} from 'lucide-react';
import { MaterialImageModal, MaterialPreviewInfo } from '../common/MaterialImageModal';
import {
  buildSearchableMaterialCatalog,
  findMaterialMatch,
  MaterialSearchInput,
  SearchableMaterial,
} from '../common/MaterialSearchInput';

interface FormItem {
  materialCode: string;
  materialName: string;
  category: string;
  requestedQty: number;
  unit: string;
}

export const RequestManagement: React.FC = () => {
  const {
    requests,
    createRequest,
    processNormalRequestStore,
    processCriticalRequestStore,
    approveRequestIncharge,
    approveRequestManager,
    issueRequestedMaterial,
    inventory,
    transactions,
    categoryApprovalPolicies,
    getCategoryApprovalPolicy,
    plantSheds,
    currentUser,
    hasPermission,
    systemConfig,
  } = useApp();

  const materialCatalog = useMemo(
    () => buildSearchableMaterialCatalog(inventory, transactions),
    [inventory, transactions]
  );

  // Filters (Priority, Status, Search, Date & Time Range)
  const [filterPriority, setFilterPriority] = useState<'All' | RequestPriority>('All');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [fromDateTime, setFromDateTime] = useState('');
  const [toDateTime, setToDateTime] = useState('');

  // New Request Form Modal with up to 10 materials
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [items, setItems] = useState<FormItem[]>([
    {
      materialCode: inventory[0]?.materialCode || 'CP-MAT-0491',
      materialName: inventory[0]?.materialName || 'PoE Testing Cable Harness',
      category: inventory[0]?.category || '',
      requestedQty: 1,
      unit: inventory[0]?.unit || 'PCS',
    },
  ]);
  const [priority, setPriority] = useState<RequestPriority>('Normal');
  const [newOrReplacement, setNewOrReplacement] = useState<MaterialRequestType>('Replacement');
  const [optionalEqManagerToggle, setOptionalEqManagerToggle] = useState(false);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [productionLine, setProductionLine] = useState('Line 3');
  const [productionArea, setProductionArea] = useState('Area 2 - IPC & Nexivue');
  const [shed, setShed] = useState('Shed 2');
  const [attachmentName, setAttachmentName] = useState('');

  // Action Modals (Review / Approve / Issue)
  const [activeRequest, setActiveRequest] = useState<MaterialRequest | null>(null);
  const [actionType, setActionType] = useState<
    | 'store_review_normal'
    | 'store_review_critical'
    | 'incharge_approve'
    | 'manager_approve'
    | 'issue_stock'
    | 'view_history'
    | null
  >(null);
  const [actionRemarks, setActionRemarks] = useState('');
  const [actionDecision, setActionDecision] = useState<boolean>(true);
  const [storeEscalateOptional, setStoreEscalateOptional] = useState<boolean>(false);
  const [actionError, setActionError] = useState('');

  const canRaise = hasPermission('CREATE_REQUEST');
  const canStoreReview = hasPermission('STORE_REVIEW_REQUEST');
  const canIssueMaterial = hasPermission('ISSUE_MATERIAL');
  const isIncharge = hasPermission('EQUIPMENT_INCHARGE_APPROVAL');
  const isManagerOrAdmin = hasPermission('MANAGER_APPROVAL');
  const canViewRequests = isEqDepartmentUser(currentUser);
  const [submitConfirmation, setSubmitConfirmation] = useState<string | null>(null);
  const [previewMaterial, setPreviewMaterial] = useState<MaterialPreviewInfo | null>(null);

  // Strict EQ-only visibility: only Equipment (EQ) department can view Material Requests
  const visibleRequests = useMemo(
    () => filterVisibleMaterialRequests(requests, currentUser),
    [requests, currentUser]
  );

  // If active user switches to a non-EQ user while viewing a request modal, close it immediately
  useEffect(() => {
    if (activeRequest && !canViewRequests) {
      setActiveRequest(null);
      setActionType(null);
      setActionRemarks('');
      setActionError('');
      setStoreEscalateOptional(false);
    }
  }, [activeRequest, canViewRequests]);

  // Helper to resolve who gave/issued a completed request (from Login ID fields or legacy history)
  const getRequestGivenBy = (req: MaterialRequest): { name: string; employeeId?: string; role?: string } | null => {
    if (req.issuedByName) {
      return {
        name: req.issuedByName.replace(/\s*\([^)]*\)\s*$/, '').trim() || req.issuedByName,
        employeeId: req.issuedByEmployeeId,
        role: req.issuedByRole,
      };
    }
    const issuedLog = [...(req.history || [])].reverse().find((h) => h.action === 'Issued');
    if (issuedLog) {
      return {
        name: issuedLog.userName.replace(/\s*\([^)]*\)\s*$/, '').trim() || issuedLog.userName,
        role: issuedLog.userRole,
      };
    }
    return null;
  };

  // Helper to evaluate effective EQ Manager permission policy for any request
  const getRequestPolicyEval = (req: MaterialRequest) => {
    const cats = (req.items && req.items.length > 0 ? req.items : [{ materialCode: req.materialCode || '', category: '' }]).map(
      (it: any) => {
        const matched = inventory.find(
          (inv) => inv.materialCode.trim().toLowerCase() === (it.materialCode || '').trim().toLowerCase()
        );
        return it.category || matched?.category || '';
      }
    );
    return evaluateCategoriesPolicy(cats, categoryApprovalPolicies);
  };

  // Live evaluation of form items in Raise Request modal
  const formPolicyEval = useMemo(() => {
    const cats = items.map((it) => {
      const matched =
        findMaterialMatch(materialCatalog, it.materialCode) ||
        findMaterialMatch(materialCatalog, it.materialName);
      return it.category || matched?.category || '';
    });
    return evaluateCategoriesPolicy(cats, categoryApprovalPolicies);
  }, [items, materialCatalog, categoryApprovalPolicies]);

  // Automatically change Priority as per Approval Permission whenever items/categories or optional permission toggle change
  useEffect(() => {
    if (!showCreateModal) return;
    const autoPriority = resolvePriorityForPolicy(
      formPolicyEval.effectivePolicy,
      optionalEqManagerToggle
    );
    setPriority(autoPriority);
  }, [showCreateModal, formPolicyEval.effectivePolicy, optionalEqManagerToggle]);

  const handleOpenCreateModal = () => {
    const first = inventory[0] || {
      materialCode: 'CP-MAT-0491',
      materialName: 'PoE Testing Cable Harness',
      category: '',
      unit: 'PCS',
    };
    const defaultShed = currentUser.assignedShed || plantSheds[0]?.name || 'Shed 1';
    const matchedShedObj = plantSheds.find((s) => s.name === defaultShed);
    const firstPolicy = getCategoryApprovalPolicy(first.category || '');
    setItems([
      {
        materialCode: first.materialCode,
        materialName: first.materialName,
        category: first.category || '',
        requestedQty: 1,
        unit: first.unit,
      },
    ]);
    setOptionalEqManagerToggle(false);
    setNewOrReplacement('Replacement');
    setPriority(resolvePriorityForPolicy(firstPolicy, false));
    setReason('');
    setDescription('');
    setShed(defaultShed);
    setProductionLine(currentUser.assignedLine || matchedShedObj?.lines[0] || 'Line 1');
    setProductionArea(currentUser.assignedArea || 'Area 2 - IPC & Nexivue');
    setAttachmentName('');
    setShowCreateModal(true);
  };

  // Add another item (up to 10 items max)
  const handleAddItem = () => {
    if (items.length >= 10) return;
    const nextUnused =
      inventory.find((inv) => !items.some((i) => i.materialCode === inv.materialCode)) ||
      inventory[0];
    setItems([
      ...items,
      {
        materialCode: nextUnused?.materialCode || '',
        materialName: nextUnused?.materialName || '',
        category: nextUnused?.category || '',
        requestedQty: 1,
        unit: nextUnused?.unit || 'PCS',
      },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, idx) => idx !== index));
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

  // Auto-complete: when Material Name is selected/typed, code & category auto-populate
  const handleItemNameChange = (index: number, nameValue: string) => {
    const matched = findMaterialMatch(materialCatalog, nameValue);
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx === index) {
          return {
            ...item,
            materialName: nameValue,
            materialCode: matched ? matched.materialCode : item.materialCode,
            category: matched ? matched.category : item.category,
            unit: matched ? matched.unit : item.unit,
          };
        }
        return item;
      })
    );
  };

  // Auto-complete: when Material Code is selected/typed, name & category auto-populate
  const handleItemCodeChange = (index: number, codeValue: string) => {
    const matched = findMaterialMatch(materialCatalog, codeValue);
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx === index) {
          return {
            ...item,
            materialCode: codeValue,
            materialName: matched ? matched.materialName : item.materialName,
            category: matched ? matched.category : item.category,
            unit: matched ? matched.unit : item.unit,
          };
        }
        return item;
      })
    );
  };

  const handleItemQtyChange = (index: number, qty: number) => {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, requestedQty: Math.max(1, qty) } : item))
    );
  };

  const handleSubmitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    createRequest({
      requesterId: currentUser.id,
      requesterName: currentUser.name,
      requesterRole: currentUser.role,
      department: currentUser.department,
      productionArea,
      productionLine,
      shed,
      items: items.map((it, idx) => {
        const matched = inventory.find(
          (inv) => inv.materialCode.trim().toLowerCase() === it.materialCode.trim().toLowerCase()
        );
        return {
          id: `item-${Date.now()}-${idx}`,
          materialCode: it.materialCode,
          materialName: it.materialName,
          category: it.category || matched?.category || '',
          requestedQty: it.requestedQty,
          unit: it.unit,
        };
      }),
      materialCode: items[0].materialCode,
      materialName: items[0].materialName,
      requestedQty: items[0].requestedQty,
      priority,
      newOrReplacement,
      approvalPolicy: formPolicyEval.effectivePolicy,
      eqManagerPermissionRequested:
        formPolicyEval.effectivePolicy === 'mandatory' ? true : optionalEqManagerToggle,
      reason,
      description,
      attachmentName: attachmentName ? attachmentName : undefined,
    });

    setShowCreateModal(false);
    if (!canViewRequests) {
      setSubmitConfirmation(
        `Your material request (${items.length} item${items.length === 1 ? '' : 's'}) has been submitted to the Equipment (EQ) Department for review and fulfillment.`
      );
      setTimeout(() => setSubmitConfirmation(null), 7000);
    }
  };

  const handleProcessAction = () => {
    if (!activeRequest) return;
    setActionError('');

    if (
      (actionType === 'incharge_approve' || actionType === 'manager_approve') &&
      activeRequest.requesterId === currentUser.id &&
      currentUser.role !== 'Super Admin'
    ) {
      setActionError('Security Policy Violation: You cannot approve your own material request.');
      return;
    }

    if (actionType === 'store_review_normal') {
      processNormalRequestStore(
        activeRequest.id,
        actionDecision,
        actionRemarks,
        storeEscalateOptional
      );
      closeActionModal();
    } else if (actionType === 'store_review_critical') {
      processCriticalRequestStore(activeRequest.id, actionDecision, actionRemarks);
      closeActionModal();
    } else if (actionType === 'incharge_approve') {
      approveRequestIncharge(activeRequest.id, actionDecision, actionRemarks);
      closeActionModal();
    } else if (actionType === 'manager_approve') {
      approveRequestManager(activeRequest.id, actionDecision, actionRemarks);
      closeActionModal();
    } else if (actionType === 'issue_stock') {
      const res = issueRequestedMaterial(activeRequest.id, actionRemarks);
      if (!res.success) {
        setActionError(res.message);
        return;
      }
      closeActionModal();
    }
  };

  const closeActionModal = () => {
    setActiveRequest(null);
    setActionType(null);
    setActionRemarks('');
    setActionError('');
    setStoreEscalateOptional(false);
  };

  const filteredRequests = visibleRequests.filter((req) => {
    if (filterPriority !== 'All' && req.priority !== filterPriority) return false;
    if (filterStatus !== 'All' && req.status !== filterStatus) return false;

    const reqTime = new Date(req.createdAt).getTime();
    if (fromDateTime) {
      const fromTime = new Date(fromDateTime).getTime();
      if (!isNaN(fromTime) && reqTime < fromTime) return false;
    }
    if (toDateTime) {
      const toTime = new Date(toDateTime).getTime();
      if (!isNaN(toTime) && reqTime > toTime) return false;
    }

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchesId = req.id.toLowerCase().includes(q);
      const matchesRequester =
        req.requesterName.toLowerCase().includes(q) ||
        (req.requesterEmployeeId && req.requesterEmployeeId.toLowerCase().includes(q));
      const matchesLine = req.productionLine.toLowerCase().includes(q);
      const matchesItem = req.items
        ? req.items.some((i) => i.materialName.toLowerCase().includes(q) || i.materialCode.toLowerCase().includes(q))
        : (req.materialName && req.materialName.toLowerCase().includes(q));
      return matchesId || matchesRequester || matchesLine || matchesItem;
    }
    return true;
  });

  const handleExportRequestsExcel = () => {
    const exportRows = filteredRequests.map((req) => {
      const reqItems =
        req.items && req.items.length > 0
          ? req.items
          : [
              {
                materialCode: req.materialCode || '',
                materialName: req.materialName || '',
                requestedQty: req.requestedQty || 1,
                issuedQty: req.issuedQty || 0,
                unit: 'PCS',
              },
            ];
      const dt = new Date(req.createdAt);
      const latestLog = req.history && req.history.length > 0 ? req.history[req.history.length - 1] : null;
      const givenByInfo = getRequestGivenBy(req);
      return {
        'Request ID': req.id,
        'Date': dt.toLocaleDateString('en-CA'),
        'Time': dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        'Requester Name': req.requesterName,
        'Requester Employee ID': req.requesterEmployeeId || '-',
        'Requester Role': req.requesterRole,
        'Department': req.department,
        'Shed': req.shed || 'Shed 2',
        'Production Area': req.productionArea,
        'Production Line': req.productionLine,
        'New / Replacement': req.newOrReplacement || 'Replacement',
        'Material Codes': reqItems.map((i) => i.materialCode).join('; '),
        'Material Names': reqItems.map((i) => i.materialName).join('; '),
        'Requested Items Breakdown': reqItems
          .map((i) => `${i.materialName} [${i.materialCode}] x ${i.requestedQty} ${i.unit}`)
          .join(' | '),
        'Total Qty': reqItems.reduce((acc, i) => acc + (i.requestedQty || 0), 0),
        'Priority': req.priority,
        'Approval Status': req.status,
        'Given By': givenByInfo ? givenByInfo.name : '-',
        'Given By Login ID': givenByInfo?.employeeId || '-',
        'Reason': req.reason,
        'Technical Description': req.description,
        'Latest Action Remarks': latestLog ? `${latestLog.action} by ${latestLog.userName}: ${latestLog.remarks}` : '',
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(
      exportRows.length > 0
        ? exportRows
        : [{ Notice: 'No Material Request records matched the selected Date/Time range and filters.' }]
    );
    worksheet['!cols'] = [
      { wch: 15 },
      { wch: 12 },
      { wch: 12 },
      { wch: 24 },
      { wch: 18 },
      { wch: 16 },
      { wch: 20 },
      { wch: 10 },
      { wch: 22 },
      { wch: 14 },
      { wch: 16 },
      { wch: 22 },
      { wch: 36 },
      { wch: 45 },
      { wch: 10 },
      { wch: 10 },
      { wch: 26 },
      { wch: 22 },
      { wch: 16 },
      { wch: 32 },
      { wch: 34 },
      { wch: 38 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Material Requests');
    const fromTag = fromDateTime ? fromDateTime.replace(/[:T]/g, '-') : 'All';
    const toTag = toDateTime ? toDateTime.replace(/[:T]/g, '-') : new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `Dixon_CPPLUS_Material_Requests_${fromTag}_to_${toTag}.xlsx`);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto font-mono text-xs">
      {/* Top Header & New Request Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-amber-400">
            <span>CENTRALIZED APPROVAL ENGINE</span>
            <span>·</span>
            <span>MULTI-MATERIAL REQUESTS (UP TO 10 ITEMS)</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
            Material & Equipment Request Workflow
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Request up to 10 items per requisition with New / Replacement selection, auto-synced priority,
            and automatic Given By recording from the issuing user&apos;s Login ID.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {canRaise ? (
            <button
              onClick={handleOpenCreateModal}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition-colors flex items-center gap-2 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Raise Request (Max 10 Materials)</span>
            </button>
          ) : (
            <div className="text-[11px] text-slate-400 px-3 py-1.5 rounded bg-slate-800/80 border border-slate-700">
              Requests can be submitted directly from the home page without logging in
            </div>
          )}
        </div>
      </div>

      {submitConfirmation && (
        <div className="px-4 py-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{submitConfirmation}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmitConfirmation(null)}
            className="text-emerald-300/80 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {!canViewRequests ? (
        /* Strict EQ-Only Restriction Panel for Non-Equipment Department Users */
        <div className="bg-slate-850 rounded-xl border border-amber-500/35 p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-500/35 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6 text-amber-400" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h2 className="text-base font-bold text-white">
              Material Requests View Restricted to Equipment (EQ) Department
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Your account (<strong>{currentUser.name.split(' (')[0]}</strong> ·{' '}
              <span className="text-amber-300">{currentUser.department || 'Non-EQ Department'}</span>) does not
              belong to the <strong>Equipment (EQ)</strong> department. Only Equipment department personnel can
              view the Material Requests list, approval queue, and request records.
            </p>
          </div>
          {canRaise && (
            <div className="pt-2">
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition-colors inline-flex items-center gap-2 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Submit New Material Request to EQ Department</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filter, Date/Time Range & Excel Export Bar */}
          <div className="bg-slate-850 p-4 rounded-lg border border-slate-800 space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by Request ID, material code, name, line, or employee..."
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-400 font-mono"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value as any)}
              className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="All">All Priorities</option>
              <option value="Normal">Normal</option>
              <option value="Critical">Critical</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="All">All Statuses</option>
              <option value="Pending Store Review">Pending Store Review</option>
              <option value="Pending Equipment Incharge Approval">Pending Incharge Approval</option>
              <option value="Pending Manager Approval">Pending Manager Approval</option>
              <option value="Approved">Approved (Ready for Store Issuance)</option>
              <option value="Completed">Completed</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
        </div>

        {/* Date & Time Range Filter ("From" and "To") + Excel Download */}
        <div className="pt-3 border-t border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-amber-400 font-bold">
              <Calendar className="w-4 h-4" />
              <span>Date & Time Range:</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">From:</span>
              <input
                type="datetime-local"
                value={fromDateTime}
                onChange={(e) => setFromDateTime(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-xs text-slate-200 focus:border-amber-400 outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">To:</span>
              <input
                type="datetime-local"
                value={toDateTime}
                onChange={(e) => setToDateTime(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-xs text-slate-200 focus:border-amber-400 outline-none"
              />
            </div>

            {(fromDateTime || toDateTime) && (
              <button
                type="button"
                onClick={() => {
                  setFromDateTime('');
                  setToDateTime('');
                }}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px]"
              >
                Clear Range
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-400">
              Showing <span className="text-white font-bold">{filteredRequests.length}</span> record(s)
            </span>
            <button
              type="button"
              onClick={handleExportRequestsExcel}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 transition-colors shadow-sm"
              title="Download Material Request log as Excel (.xlsx) for selected From/To range"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 uppercase text-[10px]">
              <tr>
                <th className="py-3 px-3.5">Request ID</th>
                <th className="py-3 px-3">Date/Time</th>
                <th className="py-3 px-3">Requester</th>
                <th className="py-3 px-3">Line & Shed</th>
                <th className="py-3 px-3">Requested Materials (Up to 10)</th>
                <th className="py-3 px-3">Priority</th>
                <th className="py-3 px-3">Approval Status</th>
                <th className="py-3 px-3.5 text-right">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-300 text-[11px]">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No matching requests found.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => {
                  const isRequester = req.requesterId === currentUser.id;
                  const reqItems = req.items && req.items.length > 0 ? req.items : [
                    {
                      id: 'legacy-1',
                      materialCode: req.materialCode || '',
                      materialName: req.materialName || '',
                      requestedQty: req.requestedQty || 1,
                      issuedQty: req.issuedQty,
                      unit: 'PCS',
                    },
                  ];

                  const reqPolicyEval = getRequestPolicyEval(req);
                  const reqEffectivePolicy = req.approvalPolicy || reqPolicyEval.effectivePolicy;
                  const reqPolicyMeta = getPolicyMeta(reqEffectivePolicy);

                  return (
                    <tr key={req.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-3.5 font-bold text-amber-400">{req.id}</td>
                      <td className="py-3 px-3 text-slate-400 text-[10px]">
                        {new Date(req.createdAt).toLocaleDateString()} {new Date(req.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-200 font-semibold truncate max-w-[150px]">
                          {req.requesterName.split(' (')[0]}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {req.requesterEmployeeId
                            ? `ID: ${req.requesterEmployeeId}`
                            : req.requesterRole}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-200 font-semibold">{req.productionLine}</div>
                        <div className="text-[10px] text-slate-400">{req.shed || 'Shed 2'}</div>
                      </td>
                      <td className="py-3 px-3 max-w-sm">
                        <div className="space-y-1">
                          {reqItems.map((item, idx) => {
                            const matchedInv = inventory.find(
                              (inv) =>
                                inv.materialCode.trim().toLowerCase() ===
                                item.materialCode.trim().toLowerCase()
                            );
                            const itemCat = (item as RequestItem).category || matchedInv?.category || '';
                            const itemPol = getCategoryApprovalPolicy(itemCat);
                            const itemMeta = getPolicyMeta(itemPol);
                            return (
                              <div key={idx} className="flex items-center justify-between gap-2 p-1 rounded bg-slate-900 border border-slate-800 text-[10px]">
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewMaterial(
                                        matchedInv
                                          ? {
                                              id: matchedInv.id,
                                              materialCode: matchedInv.materialCode,
                                              materialName: matchedInv.materialName,
                                              sapCode: matchedInv.sapCode,
                                              category: matchedInv.category,
                                              specification: matchedInv.specification,
                                              unit: matchedInv.unit,
                                              currentStock: matchedInv.currentStock,
                                              rackLocation: matchedInv.rackLocation,
                                              imageUrl: matchedInv.imageUrl,
                                            }
                                          : {
                                              materialCode: item.materialCode,
                                              materialName: item.materialName,
                                              category: itemCat || undefined,
                                              unit: item.unit,
                                            }
                                      )
                                    }
                                    className="inline-flex items-center gap-1 text-left text-slate-200 font-medium truncate max-w-full hover:text-amber-300 hover:underline cursor-pointer"
                                    title="Click to view material image"
                                  >
                                    <span className="truncate">{item.materialName}</span>
                                    {matchedInv?.imageUrl && (
                                      <ImageIcon className="w-3 h-3 text-cyan-400 shrink-0" />
                                    )}
                                  </button>
                                  {itemCat && (
                                    <div className="flex items-center gap-1 mt-0.5">
                                      <span className="text-[9px] text-slate-400">{itemCat}</span>
                                      <span className={`px-1 rounded text-[8px] font-bold ${itemMeta.badgeClass}`}>
                                        {itemMeta.shortLabel}
                                      </span>
                                    </div>
                                  )}
                                </div>
                                <span className="text-amber-400 font-bold whitespace-nowrap">
                                  {item.requestedQty} {item.unit}
                                  {req.status === 'Completed' && <span className="text-emerald-400 ml-1">✓</span>}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-3 px-3 space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                              req.priority === 'Critical'
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                : 'bg-slate-800 text-slate-300 border border-slate-700'
                            }`}
                          >
                            {req.priority}
                          </span>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-bold border ${
                              (req.newOrReplacement || 'Replacement') === 'New'
                                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                            }`}
                          >
                            {req.newOrReplacement || 'Replacement'}
                          </span>
                        </div>
                        <div>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-bold inline-block ${reqPolicyMeta.badgeClass}`}
                            title={reqPolicyMeta.description}
                          >
                            {reqPolicyMeta.shortLabel}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 space-y-1">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-bold inline-block ${
                            req.status === 'Completed'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : req.status === 'Rejected'
                              ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                              : req.status === 'Approved'
                              ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          {req.status}
                        </span>
                        {(() => {
                          const givenBy = getRequestGivenBy(req);
                          if (!givenBy) return null;
                          return (
                            <div className="text-[9px] text-emerald-300/90 leading-tight">
                              <span className="text-slate-400">Given By:</span>{' '}
                              <span className="font-bold">{givenBy.name}</span>
                              {givenBy.employeeId && (
                                <span className="text-cyan-300 ml-1">(ID: {givenBy.employeeId})</span>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Workflow Actions Column */}
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Store Review for Normal Request */}
                          {req.status === 'Pending Store Review' && req.priority === 'Normal' && canStoreReview && (
                            <button
                              onClick={() => {
                                setActiveRequest(req);
                                setActionType('store_review_normal');
                                setActionDecision(true);
                                setStoreEscalateOptional(
                                  reqEffectivePolicy === 'mandatory' ||
                                    (reqEffectivePolicy === 'optional' &&
                                      Boolean(req.eqManagerPermissionRequested))
                                );
                              }}
                              className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded text-[11px] font-semibold"
                            >
                              {reqEffectivePolicy === 'mandatory'
                                ? 'Verify & Send to EQ Mgr'
                                : 'Store Review'}
                            </button>
                          )}

                          {/* Store Verification for Critical Request */}
                          {req.status === 'Pending Store Review' && req.priority === 'Critical' && canStoreReview && (
                            <button
                              onClick={() => {
                                setActiveRequest(req);
                                setActionType('store_review_critical');
                                setActionDecision(true);
                              }}
                              className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded text-[11px] font-semibold"
                            >
                              Verify & Forward
                            </button>
                          )}

                          {/* Incharge Signoff */}
                          {req.status === 'Pending Equipment Incharge Approval' && isIncharge && (
                            <button
                              onClick={() => {
                                setActiveRequest(req);
                                setActionType('incharge_approve');
                                setActionDecision(true);
                              }}
                              disabled={isRequester && currentUser.role !== 'Super Admin'}
                              title={
                                isRequester && currentUser.role !== 'Super Admin'
                                  ? 'You cannot approve your own request'
                                  : 'Review technical justification'
                              }
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                                isRequester && currentUser.role !== 'Super Admin'
                                  ? 'opacity-40 cursor-not-allowed bg-slate-800 text-slate-500 border-slate-700'
                                  : 'bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border-blue-500/40'
                              }`}
                            >
                              Incharge Signoff
                            </button>
                          )}

                          {/* EQ Manager Approval */}
                          {req.status === 'Pending Manager Approval' && isManagerOrAdmin && (
                            <button
                              onClick={() => {
                                setActiveRequest(req);
                                setActionType('manager_approve');
                                setActionDecision(true);
                              }}
                              disabled={isRequester && currentUser.role !== 'Super Admin'}
                              title={
                                isRequester && currentUser.role !== 'Super Admin'
                                  ? 'You cannot approve your own request'
                                  : 'Grant EQ Manager approval'
                              }
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                                isRequester && currentUser.role !== 'Super Admin'
                                  ? 'opacity-40 cursor-not-allowed bg-slate-800 text-slate-500 border-slate-700'
                                  : 'bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border-purple-500/40'
                              }`}
                            >
                              EQ Manager Signoff
                            </button>
                          )}

                          {/* Issue Material Button — Given By auto-recorded from issuing user's Login ID */}
                          {req.status === 'Approved' && canIssueMaterial && (
                            <button
                              onClick={() => {
                                setActiveRequest(req);
                                setActionType('issue_stock');
                              }}
                              title={`Issue Material — Given By will be auto-recorded as ${currentUser.name} (ID: ${currentUser.employeeId})`}
                              className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded text-[11px] font-bold flex items-center gap-1 shadow-sm"
                            >
                              <PackageCheck className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Issue Material</span>
                            </button>
                          )}

                          {/* View Audit Trail */}
                          <button
                            onClick={() => {
                              setActiveRequest(req);
                              setActionType('view_history');
                            }}
                            className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded text-[11px]"
                            title="View complete approval history log"
                          >
                            Audit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* CREATE NEW MULTI-MATERIAL REQUEST MODAL (MAX 5 ITEMS) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  Raise Material Request (Maximum 10 Materials)
                </h3>
              </div>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitRequest} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Shed</label>
                  <select
                    value={shed}
                    onChange={(e) => {
                      const nextShed = e.target.value;
                      setShed(nextShed);
                      const shedObj = plantSheds.find((s) => s.name === nextShed);
                      if (shedObj && shedObj.lines.length > 0 && !shedObj.lines.includes(productionLine)) {
                        setProductionLine(shedObj.lines[0]);
                      }
                    }}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  >
                    {plantSheds.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}{s.description ? ` (${s.description})` : ''}
                      </option>
                    ))}
                    {!plantSheds.some((s) => s.name === shed) && shed && (
                      <option value={shed}>{shed}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Production Line</label>
                  <select
                    value={productionLine}
                    onChange={(e) => setProductionLine(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  >
                    {Array.from(
                      new Set([
                        ...(plantSheds.find((s) => s.name === shed)?.lines || []),
                        ...plantSheds.flatMap((s) => s.lines),
                        ...(productionLine ? [productionLine] : []),
                      ])
                    ).map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-400">Priority</label>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                        priority === 'Critical'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                      }`}
                    >
                      Auto-Synced
                    </span>
                  </div>
                  <select
                    value={priority}
                    disabled={formPolicyEval.effectivePolicy === 'mandatory'}
                    onChange={(e) => {
                      const next = e.target.value as RequestPriority;
                      setPriority(next);
                      if (formPolicyEval.effectivePolicy === 'optional') {
                        setOptionalEqManagerToggle(next === 'Critical');
                      }
                    }}
                    className={`w-full rounded p-2 font-bold border transition-colors ${
                      formPolicyEval.effectivePolicy === 'mandatory'
                        ? 'bg-rose-950/50 border-rose-500/50 text-rose-200 cursor-not-allowed'
                        : priority === 'Critical'
                        ? 'bg-slate-850 border-rose-500/50 text-rose-300'
                        : 'bg-slate-850 border-emerald-500/40 text-emerald-300'
                    }`}
                  >
                    <option value="Normal">Normal (Store Direct · No Permission)</option>
                    <option value="Critical">Critical (EQ Manager Permission Required)</option>
                  </select>
                  <div className="text-[9px] text-slate-400 mt-1">
                    {formPolicyEval.effectivePolicy === 'mandatory'
                      ? 'Auto-locked to Critical (Mandatory EQ Manager permission)'
                      : formPolicyEval.effectivePolicy === 'optional'
                      ? optionalEqManagerToggle
                        ? 'Auto-set to Critical (Optional EQ Manager permission selected)'
                        : 'Auto-set to Normal (Optional — switch to Critical if permission needed)'
                      : 'Auto-set to Normal (No EQ Manager permission needed)'}
                  </div>
                </div>
              </div>

              {/* Request Type: New / Replacement Selector */}
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-slate-200 font-bold text-xs">Request Type (New / Replacement) *</div>
                  <div className="text-[10px] text-slate-400">
                    Synced directly to Store Ledger &amp; approval audit log when material is issued.
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setNewOrReplacement('New')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      newOrReplacement === 'New'
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/60 shadow-sm'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    New
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewOrReplacement('Replacement')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      newOrReplacement === 'Replacement'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/60 shadow-sm'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    Replacement
                  </button>
                </div>
              </div>

              {/* MATERIALS SECTION (UP TO 10 ITEMS) WITH AUTO-COMPLETION */}
              <div className="space-y-3 p-3.5 rounded-lg bg-slate-950 border border-slate-800">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <Boxes className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-slate-200">
                      Material Line Items ({items.length}/10 max)
                    </span>
                  </div>
                  {items.length < 10 && (
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded text-[11px] font-bold flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Material</span>
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {items.map((item, idx) => {
                    const matchedInv =
                      findMaterialMatch(materialCatalog, item.materialCode) ||
                      findMaterialMatch(materialCatalog, item.materialName);
                    return (
                      <div
                        key={idx}
                        className="p-3 rounded bg-slate-900 border border-slate-800 space-y-2.5 relative"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-bold text-amber-400">Item #{idx + 1}</span>
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          {/* Material Name searchable picker */}
                          <div className="sm:col-span-6">
                            <label className="block text-[10px] text-slate-400 mb-0.5">
                              Material Name (Search Name / Code / SAP)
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
                              placeholder="Type name, code, or SAP to search..."
                              isMatched={Boolean(matchedInv)}
                              className="w-full bg-slate-850 border border-slate-700 rounded pl-8 pr-12 py-1.5 text-slate-200"
                              required
                            />
                          </div>

                          {/* Material Code / SAP searchable picker */}
                          <div className="sm:col-span-4">
                            <label className="block text-[10px] text-slate-400 mb-0.5">
                              Material Code / SAP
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
                              placeholder="Type code or SAP..."
                              isMatched={Boolean(matchedInv)}
                              className="w-full bg-slate-850 border border-slate-700 rounded pl-8 pr-12 py-1.5 text-slate-200 font-bold"
                              required
                            />
                          </div>

                          {/* Requested Qty */}
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] text-slate-400 mb-0.5">Qty</label>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                value={item.requestedQty}
                                onChange={(e) => handleItemQtyChange(idx, parseInt(e.target.value) || 1)}
                                className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 font-bold text-center"
                                required
                              />
                              <span className="text-[10px] text-slate-400">{item.unit}</span>
                            </div>
                          </div>
                        </div>

                        {/* Inventory stock & Category EQ Manager Policy hint */}
                        <div className="text-[10px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span>
                              Category:{' '}
                              <strong className="text-slate-200">
                                {item.category || matchedInv?.category || 'Uncategorized'}
                              </strong>
                            </span>
                            {(() => {
                              const catPol = getCategoryApprovalPolicy(
                                item.category || matchedInv?.category || ''
                              );
                              const meta = getPolicyMeta(catPol);
                              return (
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${meta.badgeClass}`}>
                                  {meta.shortLabel}
                                </span>
                              );
                            })()}
                            <span className="text-slate-600">·</span>
                            <span>{matchedInv?.rackLocation || 'Central Store Rack'}</span>
                          </div>
                          <span
                            className={
                              (matchedInv?.currentStock || 0) >= item.requestedQty
                                ? 'text-emerald-400'
                                : 'text-rose-400 font-bold'
                            }
                          >
                            In Store: {matchedInv ? matchedInv.currentStock : 0} {item.unit}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Category-Based EQ Manager Permission Routing Box */}
                <div
                  className={`p-3 rounded-lg border text-[11px] space-y-1.5 ${
                    formPolicyEval.effectivePolicy === 'mandatory'
                      ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                      : formPolicyEval.effectivePolicy === 'optional'
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                      : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    {formPolicyEval.effectivePolicy === 'mandatory' ? (
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <span>{getPolicyMeta(formPolicyEval.effectivePolicy).fullLabel}</span>
                  </div>

                  {formPolicyEval.effectivePolicy === 'mandatory' && (
                    <p className="text-[10px] opacity-90">
                      Category rule enforced for{' '}
                      <strong>{formPolicyEval.mandatoryCategories.join(', ')}</strong>: Priority is{' '}
                      <strong>automatically set to Critical</strong> and after Store verification,
                      this request will require <strong>EQ Manager permission</strong> before issuance.
                    </p>
                  )}

                  {formPolicyEval.effectivePolicy === 'optional' && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] opacity-90">
                        Category <strong>{formPolicyEval.optionalCategories.join(', ')}</strong> does
                        not require mandatory EQ Manager permission (Priority auto-set to{' '}
                        <strong>{optionalEqManagerToggle ? 'Critical' : 'Normal'}</strong>). Check
                        below only if this replacement part requires EQ Manager signoff.
                      </p>
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-xs">
                        <input
                          type="checkbox"
                          checked={optionalEqManagerToggle}
                          onChange={(e) => setOptionalEqManagerToggle(e.target.checked)}
                          className="accent-amber-500 w-3.5 h-3.5"
                        />
                        <span>
                          Request EQ Manager Permission (Optional — Auto-switches Priority to Critical)
                        </span>
                      </label>
                    </div>
                  )}

                  {formPolicyEval.effectivePolicy === 'none' && (
                    <p className="text-[10px] opacity-90">
                      No EQ Manager permission needed for these items — Priority is{' '}
                      <strong>automatically set to Normal</strong> and Store Keeper can approve and
                      issue directly.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Reason for Request</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Line 3 testing cables oxidized; replacement required for upcoming shift"
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Technical Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Station affected, failure symptoms, and operational justification..."
                  rows={2}
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  required
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Submit Requisition ({items.length} Materials)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ACTION & APPROVAL / STORE ISSUANCE MODAL */}
      {activeRequest && actionType && actionType !== 'view_history' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] font-mono text-amber-400 uppercase">
                  {actionType === 'store_review_normal' && 'Store Review & Acceptance'}
                  {actionType === 'store_review_critical' && 'Store Availability Check (Forward to Incharge)'}
                  {actionType === 'incharge_approve' && 'Equipment Incharge Approval'}
                  {actionType === 'manager_approve' && 'Manager Final Signoff'}
                  {actionType === 'issue_stock' && 'Store Keeper Material Issuance'}
                </span>
                <h3 className="text-base font-bold text-white mt-0.5">{activeRequest.id}</h3>
              </div>
              <button onClick={closeActionModal} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            {/* Requested Materials Summary */}
            <div className="bg-slate-850 p-3.5 rounded border border-slate-800 space-y-2">
              <div className="text-slate-400 font-bold uppercase text-[10px]">
                Items in this Requisition ({activeRequest.items?.length || 1})
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {(activeRequest.items || []).map((it, i) => (
                  <div key={i} className="flex justify-between p-1.5 rounded bg-slate-900 border border-slate-800">
                    <span className="text-slate-200 truncate pr-2">
                      {it.materialName} ({it.materialCode})
                    </span>
                    <span className="text-amber-400 font-bold whitespace-nowrap">
                      {it.requestedQty} {it.unit}
                    </span>
                  </div>
                ))}
              </div>
              <div className="text-slate-400 pt-1 text-[10px] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Requester: <span className="text-slate-200">{activeRequest.requesterName}</span> · Line: {activeRequest.productionLine} ({activeRequest.shed})
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-bold border ${
                    (activeRequest.newOrReplacement || 'Replacement') === 'New'
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  }`}
                >
                  {activeRequest.newOrReplacement || 'Replacement'}
                </span>
              </div>
            </div>

            {actionError && (
              <div className="p-3 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{actionError}</span>
              </div>
            )}

            {actionType !== 'issue_stock' ? (
              <div className="space-y-3">
                {/* Category EQ Manager Permission Routing Notice inside Store Review Modal */}
                {actionType === 'store_review_normal' && (() => {
                  const evalRes = getRequestPolicyEval(activeRequest);
                  const effPolicy = activeRequest.approvalPolicy || evalRes.effectivePolicy;
                  if (effPolicy === 'mandatory') {
                    return (
                      <div className="p-3 rounded bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[11px] space-y-1">
                        <div className="font-bold flex items-center gap-1.5 text-rose-300">
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                          <span>EQ Manager Permission Mandatory</span>
                        </div>
                        <p className="text-[10px]">
                          This requisition contains{' '}
                          <strong>{evalRes.mandatoryCategories.join(', ') || 'protected items'}</strong>.
                          Accepting will verify stock and forward to <strong>EQ Manager</strong> for
                          mandatory approval before issuance.
                        </p>
                      </div>
                    );
                  }
                  if (effPolicy === 'optional') {
                    return (
                      <div className="p-3 rounded bg-amber-500/10 border border-amber-500/35 text-amber-200 text-[11px] space-y-2">
                        <div className="font-bold flex items-center gap-1.5 text-amber-300">
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>Consumables — Optional EQ Manager Permission</span>
                        </div>
                        <p className="text-[10px]">
                          EQ Manager permission is NOT mandatory for Consumables. Choose whether to
                          approve directly for issuance or forward to EQ Manager for replacement approval.
                        </p>
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setStoreEscalateOptional(false)}
                            className={`px-2 py-1.5 rounded text-[10px] font-bold border transition-colors ${
                              !storeEscalateOptional
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                                : 'bg-slate-900 text-slate-400 border-slate-700'
                            }`}
                          >
                            Direct Approve (No Permission)
                          </button>
                          <button
                            type="button"
                            onClick={() => setStoreEscalateOptional(true)}
                            className={`px-2 py-1.5 rounded text-[10px] font-bold border transition-colors ${
                              storeEscalateOptional
                                ? 'bg-purple-500/20 text-purple-300 border-purple-500/50'
                                : 'bg-slate-900 text-slate-400 border-slate-700'
                            }`}
                          >
                            Forward to EQ Manager
                          </button>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div className="p-2.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>No EQ Manager permission required — accepting approves for immediate issuance.</span>
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-slate-400 mb-1">Decision</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setActionDecision(true)}
                      className={`py-2 px-3 rounded border text-center font-bold transition-colors ${
                        actionDecision
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      ✓ {actionType.includes('review') ? 'Accept / Forward' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActionDecision(false)}
                      className={`py-2 px-3 rounded border text-center font-bold transition-colors ${
                        !actionDecision
                          ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      ✕ Reject
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Remarks & Decision Justification</label>
                  <textarea
                    value={actionRemarks}
                    onChange={(e) => setActionRemarks(e.target.value)}
                    placeholder="Enter review remarks or justification..."
                    rows={2}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded bg-cyan-500/10 border border-cyan-500/35 text-cyan-200 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-cyan-300">Given By (Auto-Decided from Your Login ID)</span>
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-[10px] font-bold text-cyan-200">
                      ID: {currentUser.employeeId}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-200">
                    <strong>{currentUser.name}</strong> · {currentUser.role} ({currentUser.department})
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Material Type: <strong className="text-amber-300">{activeRequest.newOrReplacement || 'Replacement'}</strong> — will be stamped automatically in Store Ledger.
                  </div>
                </div>

                <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
                  <div className="font-bold">Material Handover Verification:</div>
                  <p className="text-[11px] mt-0.5">
                    Clicking Confirm will immediately dispatch all requested line items, record your Login ID
                    as Given By, update the Store Ledger, and close the requisition.
                  </p>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Handover Notes / Bin Dispatch Code</label>
                  <textarea
                    value={actionRemarks}
                    onChange={(e) => setActionRemarks(e.target.value)}
                    placeholder="Physical handover details to line runner..."
                    rows={2}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  />
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-3">
              <button
                onClick={closeActionModal}
                className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={handleProcessAction}
                className="px-4 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
              >
                {actionType === 'issue_stock' ? 'Confirm Stock Issuance' : 'Commit Decision'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW APPROVAL AUDIT HISTORY MODAL */}
      {activeRequest && actionType === 'view_history' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-400" />
                <h3 className="text-base font-bold text-white">
                  Approval Audit Trail — {activeRequest.id}
                </h3>
              </div>
              <button onClick={closeActionModal} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-3 rounded bg-slate-850 border border-slate-800 space-y-1">
                <div className="text-slate-200 font-semibold">
                  Requester: {activeRequest.requesterName} ({activeRequest.requesterRole})
                </div>
                <div className="text-slate-400">
                  Priority: {activeRequest.priority} · Type: {activeRequest.newOrReplacement || 'Replacement'} · Final Status: {activeRequest.status}
                </div>
                {(() => {
                  const givenBy = getRequestGivenBy(activeRequest);
                  if (!givenBy) return null;
                  return (
                    <div className="text-emerald-300 text-[11px] font-semibold">
                      Given By: {givenBy.name}
                      {givenBy.employeeId ? ` (Login ID: ${givenBy.employeeId})` : ''}
                      {givenBy.role ? ` · ${givenBy.role}` : ''}
                    </div>
                  );
                })()}
              </div>

              <div className="text-slate-400 font-semibold text-[10px] uppercase tracking-wider">
                Action Stepper History ({activeRequest.history.length} Records)
              </div>

              <div className="space-y-3 relative before:absolute before:inset-0 before:left-3 before:w-0.5 before:bg-slate-800">
                {activeRequest.history.map((log) => (
                  <div key={log.id} className="relative pl-7 space-y-1">
                    <div className="absolute left-1.5 top-1 w-3 h-3 rounded-full bg-amber-400 ring-4 ring-slate-900" />
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-200">{log.action}</span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      By: <span className="text-slate-300 font-medium">{log.userName}</span> ({log.userRole})
                    </div>
                    <div className="text-[11px] text-slate-300 bg-slate-850/80 p-2 rounded border border-slate-800">
                      "{log.remarks}"
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 flex justify-end">
              <button
                onClick={closeActionModal}
                className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Click-to-view Material Image Preview Modal */}
      <MaterialImageModal
        material={previewMaterial}
        onClose={() => setPreviewMaterial(null)}
      />
    </div>
  );
};
