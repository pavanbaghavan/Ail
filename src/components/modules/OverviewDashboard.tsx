import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { ModuleKey } from '../layout/Sidebar';
import {
  filterVisibleMaterialRequests,
  isEqDepartmentUser,
} from '../../utils/requestVisibility';
import { ArrowRight } from 'lucide-react';

interface OverviewProps {
  onNavigate: (module: ModuleKey) => void;
}

export const OverviewDashboard: React.FC<OverviewProps> = ({ onNavigate }) => {
  const {
    currentUser,
    requests,
    inventory,
    equipments,
    plantSheds,
  } = useApp();

  const canViewRequests = isEqDepartmentUser(currentUser);
  const visibleRequests = useMemo(
    () => filterVisibleMaterialRequests(requests, currentUser),
    [requests, currentUser]
  );

  const pendingRequests = visibleRequests.filter(
    (r) =>
      r.status === 'Pending Store Review' ||
      r.status === 'Pending Equipment Incharge Approval' ||
      r.status === 'Pending Manager Approval'
  );

  const lowStockItems = inventory.filter((i) => i.currentStock <= i.minimumStock);
  const operationalCount = equipments.filter((e) => e.status === 'Operational').length;
  const criticalPendingCount = pendingRequests.filter((p) => p.priority === 'Critical').length;

  const getStatusTextClass = (status: string) => {
    if (status === 'Operational') return 'text-green-700 dark:text-emerald-400 font-semibold';
    if (status === 'Under Maintenance') return 'text-red-700 dark:text-rose-400 font-semibold';
    if (status === 'Calibration Due') return 'text-amber-700 dark:text-amber-300 font-semibold';
    return 'text-gray-600 dark:text-slate-400';
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Simple Page Header */}
      <div className="bg-white dark:bg-slate-850 border border-gray-200 dark:border-slate-800 rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Department Overview
          </h1>
          <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">
            Daily summary for Shed {plantSheds.map((s) => s.name.replace(/^Shed\s*/i, '')).join(', ')} equipment, material requests, and store inventory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('requests')}
            className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-gray-800 dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
          >
            Material Requests
          </button>
          <button
            type="button"
            onClick={() => onNavigate('plant_master')}
            className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-gray-800 dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
          >
            Plant Master
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Store &amp; Inventory
          </button>
        </div>
      </div>

      {/* Simple Summary Numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('requests')}
          className="bg-white dark:bg-slate-850 hover:bg-gray-50 dark:hover:bg-slate-800 p-5 rounded-lg border border-gray-200 dark:border-slate-800 text-left transition-colors"
        >
          <div className="text-sm text-gray-600 dark:text-slate-400">Pending Approvals</div>
          <div className="text-3xl font-bold text-gray-900 dark:text-white tabular-nums mt-2">
            {pendingRequests.length}
          </div>
          <div className="text-xs text-gray-500 dark:text-slate-400 mt-1">
            {criticalPendingCount} critical requests
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="bg-white dark:bg-slate-850 hover:bg-gray-50 dark:hover:bg-slate-800 p-5 rounded-lg border border-gray-200 dark:border-slate-800 text-left transition-colors"
        >
          <div className="text-sm text-gray-600 dark:text-slate-400">Low-Stock Spares</div>
          <div className="text-3xl font-bold text-red-700 dark:text-rose-400 tabular-nums mt-2">
            {lowStockItems.length}
          </div>
          <div className="text-xs text-gray-500 dark:text-slate-400 mt-1">
            Below minimum stock level
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('plant_master')}
          className="bg-white dark:bg-slate-850 hover:bg-gray-50 dark:hover:bg-slate-800 p-5 rounded-lg border border-gray-200 dark:border-slate-800 text-left transition-colors"
        >
          <div className="text-sm text-gray-600 dark:text-slate-400">Operational Machines</div>
          <div className="text-3xl font-bold text-green-700 dark:text-emerald-400 tabular-nums mt-2">
            {operationalCount}
            <span className="text-base font-normal text-gray-500 dark:text-slate-400">
              {' '}
              / {equipments.length}
            </span>
          </div>
          <div className="text-xs text-gray-500 dark:text-slate-400 mt-1">
            Ready for production
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="bg-white dark:bg-slate-850 hover:bg-gray-50 dark:hover:bg-slate-800 p-5 rounded-lg border border-gray-200 dark:border-slate-800 text-left transition-colors"
        >
          <div className="text-sm text-gray-600 dark:text-slate-400">Store Inventory Items</div>
          <div className="text-3xl font-bold text-gray-900 dark:text-white tabular-nums mt-2">
            {inventory.length}
          </div>
          <div className="text-xs text-gray-500 dark:text-slate-400 mt-1">
            Across {plantSheds.length} active sheds
          </div>
        </button>
      </div>

      {/* Main Content Split: Equipment Table + Pending Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Equipment Table */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-850 rounded-lg border border-gray-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <h2 className="text-base font-bold text-gray-900 dark:text-white">
              Equipment Status
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('plant_master')}
              className="text-sm text-blue-700 dark:text-blue-300 hover:underline font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <span>View all ({equipments.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 dark:bg-slate-900 text-gray-600 dark:text-slate-400 border-b border-gray-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-semibold">Machine Name</th>
                  <th className="py-3 px-4 font-semibold">Shed / Line</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-800 text-gray-800 dark:text-slate-200">
                {equipments.slice(0, 8).map((eq) => (
                  <tr
                    key={eq.id}
                    className="hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3 px-4 font-semibold text-gray-900 dark:text-white">
                      {eq.name}
                    </td>
                    <td className="py-3 px-4 text-gray-600 dark:text-slate-300">
                      {eq.shed} · {eq.line}
                    </td>
                    <td className="py-3 px-4 text-gray-600 dark:text-slate-400">
                      {eq.category}
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${getStatusTextClass(eq.status)}`}>
                      {eq.status === 'Under Maintenance' ? 'Maintenance' : eq.status}
                    </td>
                  </tr>
                ))}
                {equipments.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 px-4 text-center text-gray-500 dark:text-slate-400">
                      No equipment records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pending Requests Queue */}
        <div className="bg-white dark:bg-slate-850 rounded-lg border border-gray-200 dark:border-slate-800 flex flex-col">
          <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-gray-900 dark:text-white">
              Pending Requests
            </h2>
            {canViewRequests && (
              <button
                type="button"
                onClick={() => onNavigate('requests')}
                className="text-sm text-blue-700 dark:text-blue-300 hover:underline font-medium whitespace-nowrap"
              >
                All ({visibleRequests.length})
              </button>
            )}
          </div>

          <div className="divide-y divide-gray-200 dark:divide-slate-800 flex-1">
            {!canViewRequests ? (
              <div className="p-6 text-center text-sm text-gray-600 dark:text-slate-400">
                Material requests are visible only to Equipment Department staff.
              </div>
            ) : pendingRequests.length === 0 ? (
              <div className="p-6 text-center text-sm text-gray-600 dark:text-slate-400">
                No pending requests right now.
              </div>
            ) : (
              pendingRequests.slice(0, 5).map((req) => (
                <div key={req.id} className="px-5 py-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-gray-900 dark:text-white">
                      {req.id}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        req.priority === 'Critical'
                          ? 'text-red-700 dark:text-rose-400'
                          : 'text-gray-600 dark:text-slate-400'
                      }`}
                    >
                      {req.priority}
                    </span>
                  </div>
                  <div className="text-sm text-gray-800 dark:text-slate-200 truncate">
                    {req.items?.[0]?.materialName || req.materialName || 'Material Request'} (
                    {req.items?.[0]?.requestedQty ?? req.requestedQty ?? 1} qty
                    {req.items && req.items.length > 1 ? ` +${req.items.length - 1} more` : ''})
                  </div>
                  <div className="text-xs text-gray-500 dark:text-slate-400 truncate">
                    {req.requesterName.split(' (')[0]} · {req.productionLine}
                  </div>
                  <div className="text-xs text-amber-700 dark:text-amber-300 font-medium">
                    {req.status}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-4 border-t border-gray-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate('requests')}
              className="w-full py-2 px-4 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-sm font-semibold text-gray-800 dark:text-slate-100 transition-colors"
            >
              Open Material Requests
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
