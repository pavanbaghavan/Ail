import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Sliders,
  Save,
  Download,
  Upload,
  RefreshCw,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';

export const AdminSettings: React.FC = () => {
  const {
    systemConfig,
    updateSystemConfig,
    hasPermission,
    canAccessModule,
    exportDatabaseJson,
    restoreDatabaseJson,
    resetToDefaultData,
  } = useApp();

  const isSuperAdmin = hasPermission('ADMIN_SETTINGS') || canAccessModule('admin_settings');

  const [siteTitle, setSiteTitle] = useState(systemConfig.siteTitle);
  const [facilityName, setFacilityName] = useState(systemConfig.facilityName);
  const [departmentName, setDepartmentName] = useState(systemConfig.departmentName);
  const [supportEmail, setSupportEmail] = useState(systemConfig.supportEmail);
  const [criticalReqManager, setCriticalReqManager] = useState(
    systemConfig.criticalRequestManagerApprovalRequired
  );
  const [maintenanceMode, setMaintenanceMode] = useState(systemConfig.maintenanceMode);
  const [downtimeTarget, setDowntimeTarget] = useState(systemConfig.downtimeTargetMaxDailyMinutes);
  const [attendanceTarget, setAttendanceTarget] = useState(systemConfig.attendanceTargetPercentage);
  const [headerNotice, setHeaderNotice] = useState(systemConfig.headerNotice);
  const [footerText, setFooterText] = useState(systemConfig.footerText);

  // Left-side headers & navigation titles customizer
  const [navLabels, setNavLabels] = useState<Record<string, string>>({
    overview: systemConfig.navLabels?.overview || 'Department Overview',
    plant_master: systemConfig.navLabels?.plant_master || systemConfig.navLabels?.plantMaster || 'Plant Master',
    requests: systemConfig.navLabels?.requests || 'Material Requests',
    inventory: systemConfig.navLabels?.inventory || 'Store & Inventory',
    user_mgmt: systemConfig.navLabels?.user_mgmt || systemConfig.navLabels?.users || 'Users & Permissions',
    audit_log: systemConfig.navLabels?.audit_log || 'Audit Trail',
    admin_settings: systemConfig.navLabels?.admin_settings || systemConfig.navLabels?.admin || 'Website Administration',
    cat_operations: systemConfig.navLabels?.cat_operations || 'Operations',
    cat_governance: systemConfig.navLabels?.cat_governance || 'System Governance',
  });

  const [saveMessage, setSaveMessage] = useState('');
  const [restoreJsonInput, setRestoreJsonInput] = useState('');
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);

  if (!isSuperAdmin) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-4 font-mono text-xs">
        <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-white">Access Denied: Level 1 Super Admin Required</h2>
        <p className="text-slate-400">
          Website Administration, Branding, and Global Approval Rules are restricted strictly to the
          Super Admin. Use the test role switcher in the top right to switch to Rajesh Verma (Super
          Admin).
        </p>
      </div>
    );
  }

  const handleNavLabelChange = (key: string, value: string) => {
    setNavLabels((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleResetNavLabels = () => {
    setNavLabels({
      overview: 'Department Overview',
      plant_master: 'Plant Master',
      requests: 'Material Requests',
      inventory: 'Store & Inventory',
      user_mgmt: 'Users & Permissions',
      audit_log: 'Audit Trail',
      admin_settings: 'Website Administration',
      cat_operations: 'Operations',
      cat_governance: 'System Governance',
    });
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    updateSystemConfig({
      siteTitle,
      facilityName,
      departmentName,
      supportEmail,
      criticalRequestManagerApprovalRequired: criticalReqManager,
      maintenanceMode,
      downtimeTargetMaxDailyMinutes: downtimeTarget,
      attendanceTargetPercentage: attendanceTarget,
      headerNotice,
      footerText,
      navLabels,
    });
    setSaveMessage('System parameters & navigation headers successfully saved.');
    setTimeout(() => setSaveMessage(''), 3000);
  };

  const handleDownloadBackup = () => {
    const json = exportDatabaseJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Dixon_EMS_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleRestoreJson = () => {
    if (!restoreJsonInput.trim()) return;
    const ok = restoreDatabaseJson(restoreJsonInput);
    if (ok) {
      setRestoreFeedback('Database successfully restored from JSON payload.');
      setRestoreJsonInput('');
    } else {
      setRestoreFeedback('Error: Invalid JSON backup format.');
    }
    setTimeout(() => setRestoreFeedback(null), 4000);
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto font-mono text-xs">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-amber-400">
            <span>LEVEL 1 — SUPER ADMIN CONSOLE</span>
            <span>·</span>
            <span>SYSTEM CONFIGURATION & GOVERNANCE</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
            Website Administration & Settings
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Configure Dixon facility branding, approval workflow requirements, KPI target
            thresholds, and database disaster recovery.
          </p>
        </div>

        <div className="px-3.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-2">
          <span>SUPER ADMIN GOD MODE ACTIVE</span>
        </div>
      </div>

      {saveMessage && (
        <div className="p-3 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* Main Settings Form */}
      <form onSubmit={handleSaveConfig} className="bg-slate-850 p-6 rounded-lg border border-slate-800 space-y-6 shadow-sm">
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-2">
            1. Portal Identity & Branding
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-400 mb-1">Site Application Title</label>
              <input
                type="text"
                value={siteTitle}
                onChange={(e) => setSiteTitle(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
                required
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Manufacturing Facility Name</label>
              <input
                type="text"
                value={facilityName}
                onChange={(e) => setFacilityName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-400 mb-1">Department Name</label>
              <input
                type="text"
                value={departmentName}
                onChange={(e) => setDepartmentName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
                required
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Support & Escalation Email</label>
              <input
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Global Header Notification Banner</label>
            <input
              type="text"
              value={headerNotice}
              onChange={(e) => setHeaderNotice(e.target.value)}
              placeholder="e.g. CP-PLUS Nexivue Line 3 Calibration Scheduled for 16:00 Hrs"
              className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Custom Portal Footer Text</label>
            <input
              type="text"
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
            />
          </div>
        </div>

        {/* Approval Workflow Rules */}
        <div className="space-y-4 pt-4 border-t border-slate-800">
          <h3 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-2">
            2. Approval Workflow Configurations
          </h3>

          <div className="space-y-3">
            <div className="flex items-center gap-3 p-3 bg-slate-900 rounded border border-slate-800">
              <input
                type="checkbox"
                id="reqManagerApproval"
                checked={criticalReqManager}
                onChange={(e) => setCriticalReqManager(e.target.checked)}
                className="w-4 h-4 rounded border-slate-700 bg-slate-800 text-amber-500"
              />
              <label htmlFor="reqManagerApproval" className="text-slate-200 cursor-pointer">
                <span className="font-bold">Mandate Final Manager Approval on Critical Requests</span>
                <p className="text-[11px] text-slate-400">
                  When enabled, critical requests must be signed off by both Equipment Incharge AND
                  Plant Manager before Store Keeper is permitted to issue stock.
                </p>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-400 mb-1">
                  Daily Target Downtime Max Ceiling (Minutes)
                </label>
                <input
                  type="number"
                  value={downtimeTarget}
                  onChange={(e) => setDowntimeTarget(parseInt(e.target.value) || 120)}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Target Attendance Benchmark Rate (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={attendanceTarget}
                  onChange={(e) => setAttendanceTarget(parseFloat(e.target.value) || 92)}
                  className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200"
                  required
                />
              </div>
            </div>
          </div>
        </div>

        {/* 3. Left-Side Navigation Headers & Names Customization */}
        <div className="space-y-4 pt-4 border-t border-slate-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div>
              <h3 className="text-sm font-bold text-slate-200">
                3. Left-Side Navigation Headers & Module Names Customization
              </h3>
              <p className="text-[11px] text-slate-400">
                Super Admin can edit left-side headers and module titles across the entire portal in real time.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetNavLabels}
              className="px-2.5 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 shrink-0"
            >
              Reset Default Headers
            </button>
          </div>

          <div className="space-y-4">
            {/* Section Category Headers */}
            <div className="bg-slate-900/60 p-3.5 rounded border border-slate-800 space-y-3">
              <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block">
                Sidebar Category Group Headers
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Category 1 Header</label>
                  <input
                    type="text"
                    value={navLabels.cat_operations || ''}
                    onChange={(e) => handleNavLabelChange('cat_operations', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Category 2 Header</label>
                  <input
                    type="text"
                    value={navLabels.cat_governance || ''}
                    onChange={(e) => handleNavLabelChange('cat_governance', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Individual Module Headers */}
            <div className="bg-slate-900/60 p-3.5 rounded border border-slate-800 space-y-3">
              <span className="text-[11px] font-bold text-slate-200 uppercase tracking-wider block">
                Sidebar Item Labels (Navigation Links)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Overview Dashboard</label>
                  <input
                    type="text"
                    value={navLabels.overview || ''}
                    onChange={(e) => handleNavLabelChange('overview', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-amber-400 mb-1 font-semibold">
                    ★ Shed Equipment & Plant Master
                  </label>
                  <input
                    type="text"
                    value={navLabels.plant_master || ''}
                    onChange={(e) => handleNavLabelChange('plant_master', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Material Requests</label>
                  <input
                    type="text"
                    value={navLabels.requests || ''}
                    onChange={(e) => handleNavLabelChange('requests', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Store &amp; Inventory</label>
                  <input
                    type="text"
                    value={navLabels.inventory || ''}
                    onChange={(e) => handleNavLabelChange('inventory', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Users & Permissions</label>
                  <input
                    type="text"
                    value={navLabels.user_mgmt || ''}
                    onChange={(e) => handleNavLabelChange('user_mgmt', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Audit Trail</label>
                  <input
                    type="text"
                    value={navLabels.audit_log || ''}
                    onChange={(e) => handleNavLabelChange('audit_log', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Website Administration</label>
                  <input
                    type="text"
                    value={navLabels.admin_settings || ''}
                    onChange={(e) => handleNavLabelChange('admin_settings', e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-1.5 text-slate-200 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg flex items-center gap-2 shadow-sm"
          >
            <Save className="w-4 h-4" />
            <span>Save Configuration Changes</span>
          </button>
        </div>
      </form>

      {/* Database Backup & Disaster Recovery */}
      <div className="bg-slate-850 p-6 rounded-lg border border-slate-800 space-y-4">
        <h3 className="text-sm font-bold text-slate-200 border-b border-slate-800 pb-2">
          3. Database Backup & Disaster Recovery (JSON)
        </h3>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleDownloadBackup}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Download Full Database Backup (JSON)</span>
          </button>

          {!confirmResetDemo ? (
            <button
              onClick={() => setConfirmResetDemo(true)}
              className="px-4 py-2 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 border border-rose-500/40 font-bold rounded flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reset Demo Seed Data</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-slate-900 border border-rose-500/40 px-3 py-1.5 rounded">
              <span className="text-rose-300 text-xs font-bold">Restore default demo data?</span>
              <button
                onClick={() => {
                  resetToDefaultData();
                  setConfirmResetDemo(false);
                }}
                className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-xs font-bold"
              >
                Confirm Reset
              </button>
              <button
                onClick={() => setConfirmResetDemo(false)}
                className="px-2 py-1 bg-slate-800 text-slate-300 rounded text-xs"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-800 space-y-2">
          <label className="block text-slate-400">Restore Database from JSON Payload</label>
          <textarea
            value={restoreJsonInput}
            onChange={(e) => setRestoreJsonInput(e.target.value)}
            placeholder="Paste JSON database backup text here..."
            rows={3}
            className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200 font-mono text-[11px]"
          />
          {restoreFeedback && (
            <div className="text-emerald-400 text-xs font-bold">{restoreFeedback}</div>
          )}
          <button
            onClick={handleRestoreJson}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded font-bold"
          >
            Commit Database Restore
          </button>
        </div>
      </div>
    </div>
  );
};
