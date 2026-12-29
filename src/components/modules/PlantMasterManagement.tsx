import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import { EquipmentCategory, EquipmentMaster, EquipmentStatus } from '../../types';
import { getLocalTodayDate } from '../../utils/qrAttendance';
import {
  Building,
  Plus,
  Trash2,
  CheckCircle2,
  Search,
  Cpu,
  Edit2,
  Factory,
  X,
  Download,
} from 'lucide-react';

const EQUIPMENT_CATEGORIES: EquipmentCategory[] = [
  'SMT & Stencil',
  'Soldering & Reflow',
  'Testing & Inspection',
  'Assembly & Merging',
  'Optical & Lux',
  'Packaging & Boxing',
  'Camera Module',
];

const EQUIPMENT_STATUSES: EquipmentStatus[] = [
  'Operational',
  'Under Maintenance',
  'Calibration Due',
  'Standby',
  'Decommissioned',
];

export const PlantMasterManagement: React.FC = () => {
  const {
    currentUser,
    plantSheds,
    addPlantShed,
    updatePlantShed,
    deletePlantShed,
    addLineToShed,
    removeLineFromShed,
    equipments,
    addEquipment,
    updateEquipment,
    deleteEquipment,
    cameraModels,
    addCameraModel,
    deleteCameraModel,
    toggleCameraModelActive,
    hasPermission,
  } = useApp();

  const canManage = hasPermission('MANAGE_EQUIPMENT');

  const [activeTab, setActiveTab] = useState<'equipment' | 'sheds_lines' | 'models'>('equipment');

  // Feedback banner
  const [banner, setBanner] = useState<{ type: 'success' | 'warning' | 'error'; msg: string } | null>(null);
  const showBanner = (type: 'success' | 'warning' | 'error', msg: string) => {
    setBanner({ type, msg });
    setTimeout(() => setBanner(null), 4000);
  };

  // --- EQUIPMENT FILTERS ---
  const [equipmentSearch, setEquipmentSearch] = useState('');
  const [selectedShedFilter, setSelectedShedFilter] = useState<string>('All');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('All');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('All');

  // Inline Delete Confirmations
  const [confirmDeleteEqId, setConfirmDeleteEqId] = useState<string | null>(null);
  const [confirmDeleteShedId, setConfirmDeleteShedId] = useState<string | null>(null);
  const [confirmDeleteModelId, setConfirmDeleteModelId] = useState<string | null>(null);

  // --- MODAL 1: ADD / EDIT MACHINE ---
  const [showMachineModal, setShowMachineModal] = useState(false);
  const [editingMachineId, setEditingMachineId] = useState<string | null>(null);
  const [eqName, setEqName] = useState('');
  const [eqShed, setEqShed] = useState<string>(plantSheds[0]?.name || 'Shed 1');
  const [eqLine, setEqLine] = useState<string>(plantSheds[0]?.lines[0] || 'Line 1');
  const [eqCategory, setEqCategory] = useState<EquipmentCategory>('Testing & Inspection');
  const [eqStatus, setEqStatus] = useState<EquipmentStatus>('Operational');
  const [eqModel, setEqModel] = useState('');
  const [eqManufacturer, setEqManufacturer] = useState('');
  const [eqSerial, setEqSerial] = useState('');
  const [eqEngineer, setEqEngineer] = useState(currentUser.name);
  const [eqNotes, setEqNotes] = useState('');

  // --- SHEDS STATE ---
  const [showAddShedModal, setShowAddShedModal] = useState(false);
  const [newShedName, setNewShedName] = useState('');
  const [newShedDesc, setNewShedDesc] = useState('');
  const [newShedInitialLines, setNewShedInitialLines] = useState('');
  const [newLineInputs, setNewLineInputs] = useState<Record<string, string>>({});
  const [editingShed, setEditingShed] = useState<{ id: string; name: string; description: string } | null>(null);

  // --- MODELS & CAMERA MODULES STATE ---
  const [showAddModelModal, setShowAddModelModal] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [modelCategoryFilter, setModelCategoryFilter] = useState<string>('All');
  const [newModelNumber, setNewModelNumber] = useState('');
  const [newModelSeries, setNewModelSeries] = useState('');
  const [newModelDesc, setNewModelDesc] = useState('');
  const [newModelCategory, setNewModelCategory] = useState<
    'IP Camera' | 'HD Analog' | 'NVR' | 'PTZ' | 'Camera Module' | 'Accessories'
  >('IP Camera');
  const [newModelDefaultLine, setNewModelDefaultLine] = useState('Line 3');

  // --- MACHINE HANDLERS ---
  const handleOpenAddMachine = () => {
    const targetShed = selectedShedFilter !== 'All' ? selectedShedFilter : plantSheds[0]?.name || 'Shed 1';
    const matchedShedObj = plantSheds.find((s) => s.name === targetShed);
    setEditingMachineId(null);
    setEqName('');
    setEqShed(targetShed);
    setEqLine(matchedShedObj?.lines[0] || 'Line 1');
    setEqCategory('Testing & Inspection');
    setEqStatus('Operational');
    setEqModel('');
    setEqManufacturer('');
    setEqSerial('');
    setEqEngineer(currentUser.name);
    setEqNotes('');
    setShowMachineModal(true);
  };

  const handleOpenEditMachine = (eq: EquipmentMaster) => {
    setEditingMachineId(eq.id);
    setEqName(eq.name);
    setEqShed(eq.shed);
    setEqLine(eq.line);
    setEqCategory(eq.category);
    setEqStatus(eq.status);
    setEqModel(eq.modelNumber);
    setEqManufacturer(eq.manufacturer);
    setEqSerial(eq.serialNumber);
    setEqEngineer(eq.assignedEngineer);
    setEqNotes(eq.notes || '');
    setShowMachineModal(true);
  };

  const handleSaveMachine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eqName.trim()) return;

    if (editingMachineId) {
      updateEquipment(editingMachineId, {
        name: eqName.trim(),
        shed: eqShed,
        line: eqLine,
        category: eqCategory,
        status: eqStatus,
        modelNumber: eqModel.trim() || 'Standard Model',
        manufacturer: eqManufacturer.trim() || 'AIL Dixon Equipment',
        serialNumber: eqSerial.trim() || `SN-${Date.now().toString().slice(-6)}`,
        assignedEngineer: eqEngineer.trim() || currentUser.name,
        notes: eqNotes.trim() || undefined,
      });
      showBanner('success', `Updated machine "${eqName.trim()}".`);
    } else {
      addEquipment({
        name: eqName.trim(),
        shed: eqShed,
        line: eqLine,
        category: eqCategory,
        modelNumber: eqModel.trim() || 'Standard Model',
        manufacturer: eqManufacturer.trim() || 'AIL Dixon Equipment',
        serialNumber: eqSerial.trim() || `SN-${Date.now().toString().slice(-6)}`,
        status: eqStatus,
        assignedEngineer: eqEngineer.trim() || currentUser.name,
        lastMaintenanceDate: '',
        nextCalibrationDate: '',
        operatingHours: 0,
        healthScore: 100,
        notes: eqNotes.trim() || undefined,
      });
      showBanner('success', `Added machine "${eqName.trim()}".`);
    }

    setShowMachineModal(false);
    setEditingMachineId(null);
  };

  const handleExportExcel = () => {
    const rows = filteredEquipments.map((eq) => ({
      'Machine ID': eq.id,
      'Machine Name': eq.name,
      'Serial Number': eq.serialNumber,
      Shed: eq.shed,
      Line: eq.line,
      Category: eq.category,
      'Make / Model': `${eq.manufacturer} · ${eq.modelNumber}`,
      Status: eq.status,
      'Assigned Engineer': eq.assignedEngineer,
      Notes: eq.notes || '',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Plant Master');
    XLSX.writeFile(wb, `Plant_Master_Machines_${getLocalTodayDate()}.xlsx`);
    showBanner('success', `Exported ${rows.length} machine records to Excel.`);
  };

  // --- SHEDS & LINES HANDLERS ---
  const handleCreateShed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShedName.trim()) return;
    const lines = newShedInitialLines
      .split(',')
      .map((l) => l.trim())
      .filter(Boolean);

    addPlantShed({
      name: newShedName.trim(),
      description: newShedDesc.trim() || 'AIL Dixon CP-PLUS Manufacturing Facility',
      lines: lines.length > 0 ? lines : ['Line 1'],
    });

    setNewShedName('');
    setNewShedDesc('');
    setNewShedInitialLines('');
    setShowAddShedModal(false);
  };

  const handleAddLine = (shedId: string) => {
    const lineName = newLineInputs[shedId]?.trim();
    if (!lineName) return;
    addLineToShed(shedId, lineName);
    setNewLineInputs((prev) => ({ ...prev, [shedId]: '' }));
  };

  // --- CAMERA MODELS HANDLERS ---
  const handleOpenAddCameraModule = () => {
    setNewModelNumber('');
    setNewModelSeries('Optical / Sensor Camera Module');
    setNewModelDesc('');
    setNewModelCategory('Camera Module');
    setNewModelDefaultLine('Line 5');
    setShowAddModelModal(true);
  };

  const handleCreateModel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModelNumber.trim()) return;

    addCameraModel({
      modelNumber: newModelNumber.trim(),
      series: newModelSeries.trim() || 'CP-PLUS Series',
      description: newModelDesc.trim() || 'Security surveillance camera system',
      category: newModelCategory,
      defaultLine: newModelDefaultLine,
      active: true,
    });

    setNewModelNumber('');
    setNewModelSeries('');
    setNewModelDesc('');
    setShowAddModelModal(false);
  };

  // --- FILTERED LISTS ---
  const filteredEquipments = useMemo(() => {
    return equipments.filter((eq) => {
      if (selectedShedFilter !== 'All' && eq.shed !== selectedShedFilter) return false;
      if (selectedStatusFilter !== 'All' && eq.status !== selectedStatusFilter) return false;
      if (selectedCategoryFilter !== 'All' && eq.category !== selectedCategoryFilter) return false;
      if (equipmentSearch.trim()) {
        const q = equipmentSearch.toLowerCase().trim();
        return (
          eq.name.toLowerCase().includes(q) ||
          eq.id.toLowerCase().includes(q) ||
          eq.modelNumber.toLowerCase().includes(q) ||
          eq.manufacturer.toLowerCase().includes(q) ||
          eq.serialNumber.toLowerCase().includes(q) ||
          eq.line.toLowerCase().includes(q) ||
          eq.assignedEngineer.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [equipments, selectedShedFilter, selectedStatusFilter, selectedCategoryFilter, equipmentSearch]);

  const filteredModels = useMemo(() => {
    return cameraModels.filter((m) => {
      if (modelCategoryFilter !== 'All' && m.category !== modelCategoryFilter) return false;
      if (!modelSearch) return true;
      const q = modelSearch.toLowerCase();
      return (
        m.modelNumber.toLowerCase().includes(q) ||
        m.series.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [cameraModels, modelCategoryFilter, modelSearch]);

  const allEquipmentShedNames = Array.from(
    new Set([...plantSheds.map((s) => s.name), ...equipments.map((e) => e.shed).filter(Boolean)])
  );

  const allUniqueLines = Array.from(
    new Set([
      ...plantSheds.flatMap((s) => s.lines),
      'Line 1',
      'Line 2',
      'Line 3',
      'Line 4',
      'Line 5',
      'Line 6',
      'Line 7',
      'Line 8',
      'Line 9',
    ])
  );

  const selectedShedObjForForm = plantSheds.find((s) => s.name === eqShed);
  const linesForForm = selectedShedObjForForm?.lines || allUniqueLines;

  const getStatusClass = (status: EquipmentStatus) => {
    if (status === 'Operational') return 'text-green-700 dark:text-emerald-400 font-semibold';
    if (status === 'Under Maintenance') return 'text-red-700 dark:text-rose-400 font-semibold';
    if (status === 'Calibration Due') return 'text-amber-700 dark:text-amber-300 font-semibold';
    return 'text-gray-600 dark:text-slate-400 font-semibold';
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Page Header & Tabs */}
      <div className="bg-white dark:bg-slate-850 border border-gray-200 dark:border-slate-800 rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Plant Master
          </h1>
          <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">
            Manage machines, production sheds, lines, and camera models.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('equipment')}
            className={`px-3.5 py-2 rounded-md text-sm font-semibold border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'equipment'
                ? 'bg-blue-700 border-blue-700 text-white'
                : 'bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800'
            }`}
          >
            <Factory className="w-4 h-4" />
            <span>Machines ({equipments.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sheds_lines')}
            className={`px-3.5 py-2 rounded-md text-sm font-semibold border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'sheds_lines'
                ? 'bg-blue-700 border-blue-700 text-white'
                : 'bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800'
            }`}
          >
            <Building className="w-4 h-4" />
            <span>Sheds &amp; Lines ({plantSheds.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('models')}
            className={`px-3.5 py-2 rounded-md text-sm font-semibold border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'models'
                ? 'bg-blue-700 border-blue-700 text-white'
                : 'bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800'
            }`}
          >
            <Cpu className="w-4 h-4" />
            <span>Models ({cameraModels.length})</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3 rounded-md border flex items-center justify-between gap-2 text-sm ${
            banner.type === 'success'
              ? 'bg-green-50 dark:bg-emerald-500/15 border-green-200 dark:border-emerald-500/40 text-green-800 dark:text-emerald-300'
              : banner.type === 'warning'
              ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/40 text-amber-800 dark:text-amber-300'
              : 'bg-red-50 dark:bg-rose-500/15 border-red-200 dark:border-rose-500/40 text-red-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner.msg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-70 hover:opacity-100"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: MACHINES / EQUIPMENT */}
      {activeTab === 'equipment' && (
        <div className="space-y-4">
          {/* Summary Boxes */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-850 p-4 rounded-lg border border-gray-200 dark:border-slate-800">
              <div className="text-sm text-gray-600 dark:text-slate-400">Total Machines</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white tabular-nums mt-1">
                {equipments.length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-850 p-4 rounded-lg border border-gray-200 dark:border-slate-800">
              <div className="text-sm text-gray-600 dark:text-slate-400">Operational</div>
              <div className="text-2xl font-bold text-green-700 dark:text-emerald-400 tabular-nums mt-1">
                {equipments.filter((e) => e.status === 'Operational').length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-850 p-4 rounded-lg border border-gray-200 dark:border-slate-800">
              <div className="text-sm text-gray-600 dark:text-slate-400">Under Maintenance</div>
              <div className="text-2xl font-bold text-red-700 dark:text-rose-400 tabular-nums mt-1">
                {equipments.filter((e) => e.status === 'Under Maintenance').length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-850 p-4 rounded-lg border border-gray-200 dark:border-slate-800">
              <div className="text-sm text-gray-600 dark:text-slate-400">Active Sheds</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white tabular-nums mt-1">
                {plantSheds.length}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white dark:bg-slate-850 border border-gray-200 dark:border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search machine, code, serial, line..."
                  value={equipmentSearch}
                  onChange={(e) => setEquipmentSearch(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-md pl-9 pr-3 py-2 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400"
                />
              </div>

              <select
                value={selectedShedFilter}
                onChange={(e) => setSelectedShedFilter(e.target.value)}
                className="bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
              >
                <option value="All">All Sheds</option>
                {allEquipmentShedNames.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={selectedCategoryFilter}
                onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                className="bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
              >
                <option value="All">All Categories</option>
                {EQUIPMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={selectedStatusFilter}
                onChange={(e) => setSelectedStatusFilter(e.target.value)}
                className="bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
              >
                <option value="All">All Statuses</option>
                {EQUIPMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-3.5 py-2 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-gray-50 dark:hover:bg-slate-800 text-gray-800 dark:text-slate-200 text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Export Excel</span>
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={handleOpenAddMachine}
                  className="px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Machine</span>
                </button>
              )}
            </div>
          </div>

          {/* Equipment Table */}
          <div className="bg-white dark:bg-slate-850 rounded-lg border border-gray-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 dark:bg-slate-900 text-gray-600 dark:text-slate-400 border-b border-gray-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Code</th>
                    <th className="py-3 px-4 font-semibold">Machine Name</th>
                    <th className="py-3 px-4 font-semibold">Shed / Line</th>
                    <th className="py-3 px-4 font-semibold">Category</th>
                    <th className="py-3 px-4 font-semibold">Make / Model</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Assigned Engineer</th>
                    {canManage && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-slate-800 text-gray-800 dark:text-slate-200">
                  {filteredEquipments.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canManage ? 8 : 7}
                        className="py-8 px-4 text-center text-gray-500 dark:text-slate-400"
                      >
                        No machines found matching the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredEquipments.map((eq) => (
                      <tr key={eq.id} className="hover:bg-gray-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-semibold text-gray-900 dark:text-white whitespace-nowrap">
                          {eq.id}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-gray-900 dark:text-white">{eq.name}</div>
                          <div className="text-xs text-gray-500 dark:text-slate-400">
                            S/N: {eq.serialNumber}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-gray-700 dark:text-slate-300">
                          {eq.shed} · {eq.line}
                        </td>
                        <td className="py-3 px-4 text-gray-600 dark:text-slate-400">{eq.category}</td>
                        <td className="py-3 px-4 text-gray-600 dark:text-slate-400">
                          <div>{eq.manufacturer}</div>
                          <div className="text-xs">{eq.modelNumber}</div>
                        </td>
                        <td className={`py-3 px-4 whitespace-nowrap ${getStatusClass(eq.status)}`}>
                          {eq.status}
                        </td>
                        <td className="py-3 px-4 text-gray-700 dark:text-slate-300">
                          {eq.assignedEngineer}
                        </td>
                        {canManage && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteEqId === eq.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteEquipment(eq.id);
                                    setConfirmDeleteEqId(null);
                                    showBanner('success', `Deleted machine ${eq.id}.`);
                                  }}
                                  className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEqId(null)}
                                  className="px-2 py-1 rounded border border-gray-300 dark:border-slate-700 text-xs"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditMachine(eq)}
                                  className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-600 dark:text-slate-300"
                                  title="Edit machine"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEqId(eq.id)}
                                  className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-rose-500/15 text-red-700 dark:text-rose-400"
                                  title="Delete machine"
                                >
                                  <Trash2 className="w-4 h-4" />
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

      {/* TAB 2: SHEDS AND PRODUCTION LINES */}
      {activeTab === 'sheds_lines' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                Plant Sheds &amp; Production Lines
              </h2>
              <p className="text-sm text-gray-600 dark:text-slate-400">
                Manage factory sheds and assigned production lines.
              </p>
            </div>

            {canManage && (
              <button
                type="button"
                onClick={() => setShowAddShedModal(true)}
                className="px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Shed</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {plantSheds.map((shed) => {
              const shedEquipCount = equipments.filter((e) => e.shed === shed.name).length;
              return (
                <div
                  key={shed.id}
                  className="bg-white dark:bg-slate-850 p-5 rounded-lg border border-gray-200 dark:border-slate-800 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-gray-900 dark:text-white">
                            {shed.name}
                          </h3>
                          <span className="text-xs text-gray-600 dark:text-slate-400">
                            ({shedEquipCount} machines)
                          </span>
                        </div>
                        <p className="text-sm text-gray-600 dark:text-slate-400 mt-0.5">
                          {shed.description}
                        </p>
                      </div>

                      {canManage && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingShed({
                                id: shed.id,
                                name: shed.name,
                                description: shed.description || '',
                              })
                            }
                            className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-800 rounded text-gray-600 dark:text-slate-300"
                            title="Edit shed"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          {confirmDeleteShedId === shed.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  deletePlantShed(shed.id);
                                  setConfirmDeleteShedId(null);
                                }}
                                className="px-2 py-1 rounded bg-red-700 hover:bg-red-800 text-white font-semibold text-xs"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteShedId(null)}
                                className="px-2 py-1 rounded border border-gray-300 dark:border-slate-700 text-xs"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteShedId(shed.id)}
                              className="p-1.5 hover:bg-red-50 dark:hover:bg-rose-500/15 rounded text-red-700 dark:text-rose-400"
                              title="Delete shed"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-gray-600 dark:text-slate-400 mb-2">
                        Assigned Production Lines ({shed.lines.length})
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {shed.lines.map((line) => (
                          <div
                            key={line}
                            className="px-2.5 py-1 rounded border border-gray-300 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 text-gray-800 dark:text-slate-200 flex items-center gap-2 text-sm"
                          >
                            <span>{line}</span>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => removeLineFromShed(shed.id, line)}
                                className="text-gray-400 hover:text-red-700 dark:hover:text-rose-400 font-bold"
                                title={`Remove ${line}`}
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {canManage && (
                    <div className="pt-3 border-t border-gray-200 dark:border-slate-800 flex items-center gap-2">
                      <input
                        type="text"
                        placeholder={`Add new line to ${shed.name}...`}
                        value={newLineInputs[shed.id] || ''}
                        onChange={(e) =>
                          setNewLineInputs((prev) => ({ ...prev, [shed.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddLine(shed.id);
                        }}
                        className="flex-1 bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-1.5 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddLine(shed.id)}
                        className="px-3 py-1.5 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-gray-800 dark:text-slate-200 text-sm font-semibold whitespace-nowrap"
                      >
                        + Add Line
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: CAMERA MODELS MASTER */}
      {activeTab === 'models' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-850 border border-gray-200 dark:border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search model or camera module..."
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-md pl-9 pr-3 py-2 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400"
                />
              </div>

              <select
                value={modelCategoryFilter}
                onChange={(e) => setModelCategoryFilter(e.target.value)}
                className="bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
              >
                <option value="All">All Categories</option>
                <option value="Camera Module">Camera Module</option>
                <option value="IP Camera">IP Camera</option>
                <option value="HD Analog">HD Analog</option>
                <option value="NVR">NVR</option>
                <option value="PTZ">PTZ</option>
                <option value="Accessories">Accessories</option>
              </select>
            </div>

            {canManage && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenAddCameraModule}
                  className="px-3.5 py-2 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-gray-50 dark:hover:bg-slate-800 text-gray-800 dark:text-slate-200 text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Cpu className="w-4 h-4" />
                  <span>+ Add Camera Module</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewModelNumber('');
                    setNewModelSeries('');
                    setNewModelDesc('');
                    setNewModelCategory('IP Camera');
                    setShowAddModelModal(true);
                  }}
                  className="px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Model</span>
                </button>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-850 rounded-lg border border-gray-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 dark:bg-slate-900 text-gray-600 dark:text-slate-400 border-b border-gray-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Model / Module Code</th>
                    <th className="py-3 px-4 font-semibold">Series</th>
                    <th className="py-3 px-4 font-semibold">Category</th>
                    <th className="py-3 px-4 font-semibold">Description</th>
                    <th className="py-3 px-4 font-semibold">Default Line</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    {canManage && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-slate-800 text-gray-800 dark:text-slate-200">
                  {filteredModels.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canManage ? 7 : 6}
                        className="py-8 text-center text-gray-500 dark:text-slate-400"
                      >
                        No models or camera modules found.
                      </td>
                    </tr>
                  ) : (
                    filteredModels.map((m) => (
                      <tr key={m.id} className="hover:bg-gray-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-semibold text-gray-900 dark:text-white">
                          {m.modelNumber}
                        </td>
                        <td className="py-3 px-4">{m.series}</td>
                        <td className="py-3 px-4 text-gray-600 dark:text-slate-400">{m.category}</td>
                        <td className="py-3 px-4 text-gray-600 dark:text-slate-400 max-w-xs truncate" title={m.description}>
                          {m.description}
                        </td>
                        <td className="py-3 px-4">{m.defaultLine || 'Line 3'}</td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => toggleCameraModelActive(m.id)}
                            className={`px-2.5 py-0.5 rounded text-xs font-semibold border ${
                              m.active
                                ? 'bg-green-50 dark:bg-emerald-500/15 text-green-700 dark:text-emerald-300 border-green-200 dark:border-emerald-500/30'
                                : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-400 border-gray-300 dark:border-slate-700'
                            }`}
                          >
                            {m.active ? 'Active' : 'Inactive'}
                          </button>
                        </td>
                        {canManage && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteModelId === m.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteCameraModel(m.id);
                                    setConfirmDeleteModelId(null);
                                  }}
                                  className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteModelId(null)}
                                  className="px-2 py-1 rounded border border-gray-300 dark:border-slate-700 text-xs"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteModelId(m.id)}
                                className="p-1.5 hover:bg-red-50 dark:hover:bg-rose-500/15 rounded text-red-700 dark:text-rose-400"
                                title="Delete model or camera module"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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

      {/* MODAL 1: ADD / EDIT MACHINE */}
      {showMachineModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg max-w-xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-slate-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {editingMachineId ? 'Edit Machine' : 'Add New Machine'}
              </h3>
              <button
                type="button"
                onClick={() => setShowMachineModal(false)}
                className="text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMachine} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Machine Name *
                </label>
                <input
                  type="text"
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                  placeholder="e.g. AOI Vision Tester"
                  required
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Shed *
                  </label>
                  <select
                    value={eqShed}
                    onChange={(e) => {
                      const nextShed = e.target.value;
                      setEqShed(nextShed);
                      const shedObj = plantSheds.find((s) => s.name === nextShed);
                      if (shedObj?.lines[0]) setEqLine(shedObj.lines[0]);
                    }}
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  >
                    {allEquipmentShedNames.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Line *
                  </label>
                  <select
                    value={eqLine}
                    onChange={(e) => setEqLine(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  >
                    {linesForForm.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={eqCategory}
                    onChange={(e) => setEqCategory(e.target.value as EquipmentCategory)}
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  >
                    {EQUIPMENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={eqStatus}
                    onChange={(e) => setEqStatus(e.target.value as EquipmentStatus)}
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  >
                    {EQUIPMENT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Manufacturer / Make
                  </label>
                  <input
                    type="text"
                    value={eqManufacturer}
                    onChange={(e) => setEqManufacturer(e.target.value)}
                    placeholder="e.g. Yamaha, Koh Young"
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Model Number
                  </label>
                  <input
                    type="text"
                    value={eqModel}
                    onChange={(e) => setEqModel(e.target.value)}
                    placeholder="e.g. YSM20R"
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Serial Number
                  </label>
                  <input
                    type="text"
                    value={eqSerial}
                    onChange={(e) => setEqSerial(e.target.value)}
                    placeholder="e.g. SN-123456"
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Assigned Engineer
                  </label>
                  <input
                    type="text"
                    value={eqEngineer}
                    onChange={(e) => setEqEngineer(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={eqNotes}
                  onChange={(e) => setEqNotes(e.target.value)}
                  placeholder="Optional machine details or remarks..."
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-gray-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMachineModal(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm"
                >
                  {editingMachineId ? 'Save Changes' : 'Add Machine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD SHED */}
      {showAddShedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-slate-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Add Production Shed
              </h3>
              <button
                type="button"
                onClick={() => setShowAddShedModal(false)}
                className="text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateShed} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Shed Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Shed 3, Shed 4"
                  value={newShedName}
                  onChange={(e) => setNewShedName(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  placeholder="e.g. SMT & Assembly Area"
                  value={newShedDesc}
                  onChange={(e) => setNewShedDesc(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Initial Lines (Comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Line 5, Line 6, Line 7"
                  value={newShedInitialLines}
                  onChange={(e) => setNewShedInitialLines(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-gray-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddShedModal(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm"
                >
                  Create Shed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD CAMERA MODEL */}
      {showAddModelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-slate-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {newModelCategory === 'Camera Module' ? 'Add Camera Module' : 'Add Camera Model'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModelModal(false)}
                className="text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateModel} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  {newModelCategory === 'Camera Module' ? 'Module Code / Name *' : 'Model Number *'}
                </label>
                <input
                  type="text"
                  placeholder={
                    newModelCategory === 'Camera Module'
                      ? 'e.g. CMOS-4MP-IMX Module'
                      : 'e.g. CP-UNC-T4121-VMDA'
                  }
                  value={newModelNumber}
                  onChange={(e) => setNewModelNumber(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Series
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Guard 4K"
                    value={newModelSeries}
                    onChange={(e) => setNewModelSeries(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={newModelCategory}
                    onChange={(e) =>
                      setNewModelCategory(
                        e.target.value as
                          | 'IP Camera'
                          | 'HD Analog'
                          | 'NVR'
                          | 'PTZ'
                          | 'Camera Module'
                          | 'Accessories'
                      )
                    }
                    className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  >
                    <option value="IP Camera">IP Camera</option>
                    <option value="Camera Module">Camera Module</option>
                    <option value="HD Analog">HD Analog</option>
                    <option value="NVR">NVR</option>
                    <option value="PTZ">PTZ</option>
                    <option value="Accessories">Accessories</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Default Production Line
                </label>
                <select
                  value={newModelDefaultLine}
                  onChange={(e) => setNewModelDefaultLine(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                >
                  {allUniqueLines.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Optional technical description..."
                  value={newModelDesc}
                  onChange={(e) => setNewModelDesc(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-gray-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModelModal(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm"
                >
                  Save Model
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: EDIT SHED */}
      {editingShed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-slate-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Edit Production Shed
              </h3>
              <button
                type="button"
                onClick={() => setEditingShed(null)}
                className="text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editingShed.name.trim()) return;
                updatePlantShed(editingShed.id, {
                  name: editingShed.name.trim(),
                  description: editingShed.description.trim(),
                });
                setEditingShed(null);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Shed Name *
                </label>
                <input
                  type="text"
                  value={editingShed.name}
                  onChange={(e) => setEditingShed({ ...editingShed, name: e.target.value })}
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={editingShed.description}
                  onChange={(e) => setEditingShed({ ...editingShed, description: e.target.value })}
                  className="w-full bg-white dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-gray-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-3 border-t border-gray-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingShed(null)}
                  className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm"
                >
                  Update Shed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
