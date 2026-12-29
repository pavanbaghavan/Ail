import React from 'react';
import { useApp } from '../../context/AppContext';
import { filterVisibleMaterialRequests } from '../../utils/requestVisibility';
import {
  LayoutDashboard,
  ClipboardList,
  Boxes,
  ShieldCheck,
  FileText,
  Sliders,
  Lock,
  Factory,
  LogOut,
} from 'lucide-react';

export type ModuleKey =
  | 'overview'
  | 'plant_master'
  | 'requests'
  | 'inventory'
  | 'user_mgmt'
  | 'audit_log'
  | 'admin_settings';

interface SidebarProps {
  activeModule: ModuleKey;
  onSelectModule: (key: ModuleKey) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeModule, onSelectModule }) => {
  const { currentUser, requests, systemConfig, canAccessModule, logout } = useApp();

  const navLabels = systemConfig.navLabels || {};
  const visibleRequests = filterVisibleMaterialRequests(requests, currentUser);
  const pendingRequestsCount = visibleRequests.filter(
    (r) =>
      r.status === 'Pending Store Review' ||
      r.status === 'Pending Equipment Incharge Approval' ||
      r.status === 'Pending Manager Approval'
  ).length;

  // Live role + custom allow/deny module access check from AppContext
  const isModuleAccessible = (moduleKey: ModuleKey): boolean => canAccessModule(moduleKey);

  const navItems: {
    category: string;
    items: {
      key: ModuleKey;
      label: string;
      icon: React.ElementType;
      badge?: number | string;
      superAdminOnly?: boolean;
    }[];
  }[] = [
    {
      category: navLabels.cat_operations || 'Operations',
      items: [
        {
          key: 'overview',
          label: navLabels.overview || 'Department Overview',
          icon: LayoutDashboard,
        },
        {
          key: 'plant_master',
          label: navLabels.plant_master || navLabels.plantMaster || 'Plant Master',
          icon: Factory,
        },
        {
          key: 'requests',
          label: navLabels.requests || 'Material Requests',
          icon: ClipboardList,
          badge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
        },
        {
          key: 'inventory',
          label: navLabels.inventory || 'Store & Inventory',
          icon: Boxes,
        },
      ],
    },
    {
      category: navLabels.cat_governance || 'System Governance',
      items: [
        {
          key: 'user_mgmt',
          label: navLabels.user_mgmt || navLabels.users || 'Users & Permissions',
          icon: ShieldCheck,
        },
        {
          key: 'audit_log',
          label: navLabels.audit_log || 'Audit Trail',
          icon: FileText,
        },
        {
          key: 'admin_settings',
          label: navLabels.admin_settings || navLabels.admin || 'Website Administration',
          icon: Sliders,
          superAdminOnly: true,
        },
      ],
    },
  ];

  return (
    <aside className="relative w-60 bg-white dark:bg-slate-950 border-r border-gray-200 dark:border-slate-800 flex flex-col shrink-0 select-none overflow-y-auto">
      <div
        className="absolute top-0 left-0 right-0 h-[3px] pointer-events-none"
        style={{ background: 'linear-gradient(90deg, #0088cc 0%, #0088cc 72%, #f5b800 72%, #f5b800 100%)' }}
        aria-hidden="true"
      />
      {/* Brand Logo & Title */}
      <div className="px-4 pt-4 pb-3 border-b border-gray-200 dark:border-slate-800 flex flex-col items-center gap-1.5 shrink-0">
        <div className="w-full flex items-center justify-center dark:bg-white rounded-md px-2 py-1">
          <img
            src="/assets/aistudio/Ad_85a4c0f0.png"
            alt="Aditya Building the Future"
            referrerPolicy="no-referrer"
            className="h-12 w-auto object-contain shrink-0"
          />
        </div>
        <span className="text-sm font-bold text-[#1f2937] dark:text-slate-100 whitespace-nowrap truncate">
          AIL Dixon Technologies
        </span>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 py-4 px-3 space-y-5" aria-label="Main Navigation">
        {navItems.map((section) => (
          <div key={section.category} className="space-y-1">
            <div className="px-3 text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">
              {section.category}
            </div>
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.key;
              const isAccessible = isModuleAccessible(item.key);
              const isLocked = !isAccessible;

              return (
                <button
                  key={item.key}
                  onClick={() => {
                    if (!isLocked) onSelectModule(item.key);
                  }}
                  disabled={isLocked}
                  title={isLocked ? `Access restricted (${item.label})` : item.label}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm transition-colors ${
                    isActive
                      ? 'bg-[#ebf7fc] dark:bg-sky-950/60 text-[#0070a8] dark:text-sky-200 font-semibold border border-[#b3e0f5] dark:border-sky-800'
                      : isLocked
                      ? 'opacity-40 cursor-not-allowed text-gray-400 dark:text-slate-500 border border-transparent'
                      : 'text-gray-700 dark:text-slate-300 hover:bg-[#f4f7fa] dark:hover:bg-slate-900 hover:text-gray-900 dark:hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-[#0088cc] dark:text-sky-300'
                          : isLocked
                          ? 'text-gray-400 dark:text-slate-600'
                          : 'text-gray-500 dark:text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-2">
                    {item.badge !== undefined && (
                      <span className="text-xs font-bold text-[#dc2626] dark:text-rose-300 tabular-nums">
                        {item.badge}
                      </span>
                    )}
                    {isLocked && <Lock className="w-3.5 h-3.5 text-gray-400 dark:text-slate-600 shrink-0" />}
                  </div>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Signed-in User Summary & Log Out */}
      <div className="p-4 border-t border-gray-200 dark:border-slate-800 space-y-3 shrink-0 bg-gray-50 dark:bg-slate-900/50">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-gray-900 dark:text-slate-100 truncate">
            {currentUser.name.split(' (')[0]}
          </div>
          <div className="text-xs text-gray-500 dark:text-slate-400 truncate">
            {currentUser.role} · {currentUser.employeeId}
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium text-red-700 dark:text-rose-300 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-rose-950/50 border border-gray-300 dark:border-slate-700 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Log Out</span>
        </button>
      </div>
    </aside>
  );
};
