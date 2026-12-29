import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginScreen } from './components/auth/LoginScreen';
import { PublicMaterialRequestPortal } from './components/requests/PublicMaterialRequestPortal';
import { Sidebar, ModuleKey } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { OverviewDashboard } from './components/modules/OverviewDashboard';
import { PlantMasterManagement } from './components/modules/PlantMasterManagement';
import { RequestManagement } from './components/modules/RequestManagement';
import { InventoryManagement } from './components/modules/InventoryManagement';
import { UserManagement } from './components/modules/UserManagement';
import { AuditLogViewer } from './components/modules/AuditLogViewer';
import { AdminSettings } from './components/modules/AdminSettings';
import { Lock } from 'lucide-react';

const MODULE_ORDER: ModuleKey[] = [
  'overview',
  'plant_master',
  'requests',
  'inventory',
  'user_mgmt',
  'audit_log',
  'admin_settings',
];

const DEFAULT_MODULE_TITLES: Record<ModuleKey, string> = {
  overview: 'Department Overview',
  plant_master: 'Plant Master',
  requests: 'Material Requests',
  inventory: 'Store & Inventory',
  user_mgmt: 'Users & Permissions',
  audit_log: 'Audit Trail',
  admin_settings: 'Website Administration',
};

const MainShell: React.FC = () => {
  const { isAuthenticated, canAccessModule, systemConfig } = useApp();
  const [activeModule, setActiveModule] = useState<ModuleKey>('overview');
  const [showLogin, setShowLogin] = useState(false);

  useEffect(() => {
    setShowLogin(false);
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (!canAccessModule(activeModule)) {
      const firstAllowed = MODULE_ORDER.find((key) => canAccessModule(key));
      if (firstAllowed) {
        setActiveModule(firstAllowed);
      }
    }
  }, [isAuthenticated, activeModule, canAccessModule]);

  if (!isAuthenticated) {
    if (showLogin) {
      return <LoginScreen onBackToRequest={() => setShowLogin(false)} />;
    }
    return <PublicMaterialRequestPortal onOpenLogin={() => setShowLogin(true)} />;
  }

  const navLabels = systemConfig.navLabels || {};
  const activeTitle =
    navLabels[activeModule] ||
    (activeModule === 'plant_master' ? navLabels.plantMaster : undefined) ||
    (activeModule === 'user_mgmt' ? navLabels.users : undefined) ||
    (activeModule === 'admin_settings' ? navLabels.admin : undefined) ||
    DEFAULT_MODULE_TITLES[activeModule];

  const handleNavigate = (moduleKey: string) => {
    if (MODULE_ORDER.includes(moduleKey as ModuleKey) && canAccessModule(moduleKey)) {
      setActiveModule(moduleKey as ModuleKey);
    }
  };

  const renderContent = () => {
    if (!canAccessModule(activeModule)) {
      return (
        <div className="flex flex-col items-center justify-center h-full py-20 text-center space-y-3">
          <div className="p-3 rounded-full bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-slate-100">Access Restricted</h3>
          <p className="text-sm text-gray-600 dark:text-slate-400 max-w-md">
            Your account does not have permission to view this module. Contact an administrator if you need access.
          </p>
        </div>
      );
    }

    switch (activeModule) {
      case 'overview':
        return <OverviewDashboard onNavigate={handleNavigate} />;
      case 'plant_master':
        return <PlantMasterManagement />;
      case 'requests':
        return <RequestManagement />;
      case 'inventory':
        return <InventoryManagement />;
      case 'user_mgmt':
        return <UserManagement />;
      case 'audit_log':
        return <AuditLogViewer />;
      case 'admin_settings':
        return <AdminSettings />;
      default:
        return <OverviewDashboard onNavigate={handleNavigate} />;
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#f4f7fa] dark:bg-slate-900 text-gray-900 dark:text-slate-100">
      <Sidebar activeModule={activeModule} onSelectModule={setActiveModule} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header activeModuleTitle={activeTitle} />
        <main className="flex-1 overflow-y-auto p-6 bg-[#f4f7fa] dark:bg-slate-900">
          {renderContent()}
        </main>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainShell />
    </AppProvider>
  );
}
