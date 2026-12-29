import React, { useMemo, useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { UserAccount, UserRole } from '../../types';
import {
  ALL_MODULES_CATALOG,
  ALL_PERMISSIONS_CATALOG,
  AccessOverrideMode,
  canManageAllUserAccess,
  checkUserModuleAccess,
  checkUserPermission,
  getModuleOverrideState,
  getPermissionOverrideState,
  getRoleDefaultModules,
  getRoleDefaultPermissions,
} from '../../config/accessControl';
import {
  PLANT_DEPARTMENTS,
  PlantDepartment,
  normalizePlantDepartment,
} from '../../utils/qrAttendance';
import {
  ShieldCheck,
  Plus,
  Trash2,
  Lock,
  Unlock,
  UserCheck,
  UserX,
  Search,
  ShieldAlert,
  Shield,
  CheckCircle2,
  AlertCircle,
  Edit2,
  X,
  RotateCcw,
  LayoutGrid,
  Sliders,
  Users,
  Eye,
  Check,
  Ban,
} from 'lucide-react';

export const UserManagement: React.FC = () => {
  const {
    users,
    addUser,
    updateUser,
    deleteUser,
    toggleUserActive,
    setUserPermission,
    setUserModuleAccess,
    applyUserAccessPreset,
    bulkUpdateUserAccess,
    plantSheds,
    currentUser,
    setCurrentUser,
  } = useApp();

  const canControlAllUsers = canManageAllUserAccess(currentUser);
  const isSuperAdmin = currentUser.role === 'Super Admin';

  // Top-level tabs: Accounts List | Full Permission & Section Control | Effective Matrix
  const [activeTab, setActiveTab] = useState<'accounts' | 'permissions' | 'matrix'>('accounts');

  // Accounts tab filters
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState<string>('All');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Selected target user for the Permissions & Section Access tab
  const [selectedAccessUserId, setSelectedAccessUserId] = useState<string>(() => {
    const nonSelf = users.find((u) => u.id !== currentUser.id);
    return nonSelf?.id || users[0]?.id || '';
  });
  const [permSearch, setPermSearch] = useState('');
  const [accessCategoryView, setAccessCategoryView] = useState<'both' | 'modules' | 'permissions'>('both');

  // Feedback toast banner
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error' | 'warning'; msg: string } | null>(null);
  const showFeedback = (type: 'success' | 'error' | 'warning', msg: string) => {
    setFeedbackBanner({ type, msg });
    setTimeout(() => setFeedbackBanner(null), 4500);
  };

  // Keep selectedAccessUserId valid if users change
  useEffect(() => {
    if (!users.some((u) => u.id === selectedAccessUserId) && users.length > 0) {
      setSelectedAccessUserId(users[0].id);
    }
  }, [users, selectedAccessUserId]);

  const selectedAccessUser = useMemo(
    () => users.find((u) => u.id === selectedAccessUserId) || users[0] || null,
    [users, selectedAccessUserId]
  );

  // Create New User Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('Line Engineer');
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState<PlantDepartment>('Equipment');
  const [assignedShed, setAssignedShed] = useState(plantSheds[0]?.name || 'Shed 1');
  const [assignedArea, setAssignedArea] = useState('Area 2 - IPC & Nexivue');
  const [assignedLine, setAssignedLine] = useState(plantSheds[0]?.lines[0] || 'Line 1');
  const [newPassword, setNewPassword] = useState('dixon123');

  // Edit User Modal State
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmployeeId, setEditEmployeeId] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('Engineer');
  const [editDepartment, setEditDepartment] = useState<PlantDepartment>('Equipment');
  const [editAssignedShed, setEditAssignedShed] = useState('');
  const [editAssignedArea, setEditAssignedArea] = useState('');
  const [editAssignedLine, setEditAssignedLine] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);

  const rolesList: UserRole[] = [
    'Super Admin',
    'Engineer',
    'Equipment Incharge',
    'Area Incharge',
    'Line Engineer',
    'Store Keeper',
  ];

  const moduleCategories = ['Operations'] as const;
  const permissionCategories = ['Operations'] as const;

  const superAdminCount = useMemo(
    () => users.filter((u) => u.role === 'Super Admin' && u.isActive).length,
    [users]
  );

  const customOverrideUsersCount = useMemo(
    () =>
      users.filter(
        (u) =>
          (u.customPermissions?.length || 0) > 0 ||
          (u.revokedPermissions?.length || 0) > 0 ||
          (u.allowedModules?.length || 0) > 0 ||
          (u.deniedModules?.length || 0) > 0
      ).length,
    [users]
  );

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (filterRole !== 'All' && u.role !== filterRole) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        return (
          u.name.toLowerCase().includes(q) ||
          u.employeeId.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q) ||
          (u.department || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.assignedShed || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, filterRole, search]);

  const handleOpenAdd = () => {
    const randomId = Math.floor(100 + Math.random() * 900);
    const defaultShed = plantSheds[0]?.name || 'Shed 1';
    const defaultLine = plantSheds[0]?.lines[0] || 'Line 1';
    setUsername(`dixon.user${randomId}`);
    setName('');
    setEmail('');
    setPhone('');
    setRole('Line Engineer');
    setEmployeeId(`EMP-${randomId}`);
    setDepartment('Equipment');
    setAssignedShed(defaultShed);
    setAssignedArea('Area 2 - IPC & Nexivue');
    setAssignedLine(defaultLine);
    setNewPassword('dixon123');
    setShowAddModal(true);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canControlAllUsers) return;
    if (users.some((u) => u.employeeId.trim().toLowerCase() === employeeId.trim().toLowerCase())) {
      showFeedback('error', `Employee ID ${employeeId.trim()} already exists. Choose a unique Employee ID.`);
      return;
    }
    addUser({
      username: username.trim(),
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      role,
      employeeId: employeeId.trim(),
      department,
      assignedShed,
      assignedArea: assignedArea.trim(),
      assignedLine,
      password: newPassword.trim() || 'dixon123',
      isActive: true,
    });
    setShowAddModal(false);
    showFeedback(
      'success',
      `Account created for ${name.trim()} (${employeeId.trim()}) in ${department} department.`
    );
  };

  const handleOpenEditUser = (u: UserAccount) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditEmployeeId(u.employeeId);
    setEditUsername(u.username);
    setEditEmail(u.email || '');
    setEditPhone(u.phone || '');
    setEditRole(u.role);
    setEditDepartment(normalizePlantDepartment(u.department));
    setEditAssignedShed(u.assignedShed || plantSheds[0]?.name || 'Shed 1');
    setEditAssignedArea(u.assignedArea || 'Area 2 - IPC & Nexivue');
    setEditAssignedLine(u.assignedLine || plantSheds[0]?.lines[0] || 'Line 1');
    setEditPassword(u.password || '');
    setEditIsActive(u.isActive);
  };

  const handleSaveEditUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !canControlAllUsers) return;

    updateUser(editingUser.id, {
      name: editName.trim(),
      employeeId: editEmployeeId.trim(),
      username: editUsername.trim(),
      email: editEmail.trim(),
      phone: editPhone.trim(),
      role: editRole,
      department: editDepartment,
      assignedShed: editAssignedShed.trim(),
      assignedArea: editAssignedArea.trim(),
      assignedLine: editAssignedLine.trim(),
      ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
      isActive: editIsActive,
    });

    setEditingUser(null);
    showFeedback(
      'success',
      `Updated account for ${editName.trim()} (${editEmployeeId.trim()}) · Dept: ${editDepartment}.`
    );
  };

  const handleOpenUserAccessControl = (userId: string) => {
    setSelectedAccessUserId(userId);
    setActiveTab('permissions');
  };

  const handleCategoryModulesBatch = (category: string, mode: AccessOverrideMode) => {
    if (!selectedAccessUser) return;
    const keys = ALL_MODULES_CATALOG.filter((m) => m.category === category).map((m) => m.key);
    const nextAllowed = (selectedAccessUser.allowedModules || []).filter((k) => !keys.includes(k));
    const nextDenied = (selectedAccessUser.deniedModules || []).filter((k) => !keys.includes(k));
    if (mode === 'allow') nextAllowed.push(...keys);
    if (mode === 'deny') nextDenied.push(...keys);
    const res = bulkUpdateUserAccess(
      selectedAccessUser.id,
      { allowedModules: nextAllowed, deniedModules: nextDenied },
      `Set all ${category} sections to ${mode.toUpperCase()} for ${selectedAccessUser.name}.`
    );
    showFeedback(res.success ? 'success' : 'error', res.message);
  };

  const handleCategoryPermissionsBatch = (category: string, mode: AccessOverrideMode) => {
    if (!selectedAccessUser) return;
    const keys = ALL_PERMISSIONS_CATALOG.filter((p) => p.category === category).map((p) => p.key);
    const nextCustom = (selectedAccessUser.customPermissions || []).filter((k) => !keys.includes(k));
    const nextRevoked = (selectedAccessUser.revokedPermissions || []).filter((k) => !keys.includes(k));
    if (mode === 'allow') nextCustom.push(...keys);
    if (mode === 'deny') nextRevoked.push(...keys);
    const res = bulkUpdateUserAccess(
      selectedAccessUser.id,
      { customPermissions: nextCustom, revokedPermissions: nextRevoked },
      `Set all ${category} permissions to ${mode.toUpperCase()} for ${selectedAccessUser.name}.`
    );
    showFeedback(res.success ? 'success' : 'error', res.message);
  };

  const countUserOverrides = (u: UserAccount) => {
    const grants = (u.customPermissions?.length || 0) + (u.allowedModules?.length || 0);
    const denies = (u.revokedPermissions?.length || 0) + (u.deniedModules?.length || 0);
    return { grants, denies };
  };

  const canDeleteTargetUser = (u: UserAccount) => {
    if (!canControlAllUsers) return false;
    if (u.id === currentUser.id) return false;
    if (u.role === 'Super Admin' && superAdminCount <= 1) return false;
    return true;
  };

  // Restricted Guard if user is not Engineer / Super Admin / USER_CRUD
  if (!canControlAllUsers) {
    return (
      <div className="p-8 max-w-xl mx-auto my-8 bg-slate-850 border border-slate-800 rounded-xl text-center space-y-4 font-mono text-xs">
        <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-white">Restricted Access — User &amp; Permission Control</h2>
        <p className="text-slate-400 leading-relaxed">
          Full user management, section locking, and granular permission control are restricted to{' '}
          <span className="text-amber-300 font-semibold">Super Admin</span> and{' '}
          <span className="text-blue-300 font-semibold">Engineer</span> accounts (or accounts delegated{' '}
          <code className="text-cyan-300">USER_CRUD</code>).
        </p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto font-mono">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-amber-400">
            <span>FULL USER ACCESS &amp; PERMISSION CONTROL</span>
            <span>·</span>
            <span>ENGINEER &amp; SUPER ADMIN GOVERNANCE</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
            User Accounts, Section Access &amp; Permission Center
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Full control for <span className="text-blue-300 font-semibold">Engineer</span> and{' '}
            <span className="text-amber-300 font-semibold">Super Admin</span> to create, edit, activate/deactivate, delete users, and allow or deny any page or permission per user.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>{currentUser.role} Full Control Active</span>
          </span>
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Create User Account</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <div className="bg-slate-850 p-3.5 rounded-lg border border-slate-800">
          <div className="text-slate-400 text-[11px]">Total User Accounts</div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">{users.length}</div>
          <div className="text-[10px] text-emerald-400 mt-0.5">
            {users.filter((u) => u.isActive).length} Active · {users.filter((u) => !u.isActive).length} Deactivated
          </div>
        </div>
        <div className="bg-slate-850 p-3.5 rounded-lg border border-slate-800">
          <div className="text-slate-400 text-[11px]">Custom Access Profiles</div>
          <div className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{customOverrideUsersCount}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Users with custom allow/deny rules</div>
        </div>
        <div className="bg-slate-850 p-3.5 rounded-lg border border-slate-800">
          <div className="text-slate-400 text-[11px]">Controllable Sections</div>
          <div className="text-2xl font-bold text-cyan-400 mt-1 tabular-nums">{ALL_MODULES_CATALOG.length}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Individual sidebar pages</div>
        </div>
        <div className="bg-slate-850 p-3.5 rounded-lg border border-slate-800">
          <div className="text-slate-400 text-[11px]">Feature Permissions</div>
          <div className="text-2xl font-bold text-blue-400 mt-1 tabular-nums">{ALL_PERMISSIONS_CATALOG.length}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Granular action controls</div>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : feedbackBanner.type === 'warning'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{feedbackBanner.msg}</span>
          </div>
          <button onClick={() => setFeedbackBanner(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-900 rounded-lg border border-slate-800 text-xs">
        <button
          onClick={() => setActiveTab('accounts')}
          className={`px-3.5 py-2 rounded transition-colors flex items-center gap-1.5 ${
            activeTab === 'accounts'
              ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>User Accounts ({users.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('permissions')}
          className={`px-3.5 py-2 rounded transition-colors flex items-center gap-1.5 ${
            activeTab === 'permissions'
              ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Permissions &amp; Section Control</span>
        </button>
        <button
          onClick={() => setActiveTab('matrix')}
          className={`px-3.5 py-2 rounded transition-colors flex items-center gap-1.5 ${
            activeTab === 'matrix'
              ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span>Live Effective Access Matrix</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: USER ACCOUNTS DIRECTORY & MANAGEMENT                           */}
      {/* ===================================================================== */}
      {activeTab === 'accounts' && (
        <div className="space-y-4">
          <div className="bg-slate-850 p-4 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
              <input
                type="text"
                placeholder="Search by name, Employee ID, username, role, shed..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-slate-200 placeholder-slate-500 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-bold"
              >
                <option value="All">All User Roles</option>
                {rolesList.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-3.5">Emp ID</th>
                    <th className="py-3 px-3">User Identity</th>
                    <th className="py-3 px-3">Role &amp; Assignment</th>
                    <th className="py-3 px-3">Effective Access Summary</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3.5 text-right">Full Control Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {filteredUsers.map((u) => {
                    const isCurrent = currentUser.id === u.id;
                    const { grants, denies } = countUserOverrides(u);
                    const allowedModCount = ALL_MODULES_CATALOG.filter((m) => checkUserModuleAccess(u, m.key)).length;
                    const enabledPermCount = ALL_PERMISSIONS_CATALOG.filter((p) => checkUserPermission(u, p.key)).length;

                    return (
                      <tr key={u.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-3.5 font-bold text-slate-200">{u.employeeId}</td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                            <span>{u.name}</span>
                            {isCurrent && (
                              <span className="text-[9px] px-1.5 py-0.2 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded font-bold">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            @{u.username}{u.email ? ` · ${u.email}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-bold inline-block ${
                                u.role === 'Super Admin'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : u.role === 'Engineer'
                                  ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                                  : u.role === 'Equipment Incharge'
                                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                                  : u.role === 'Store Keeper'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-slate-800 text-slate-300 border border-slate-700'
                              }`}
                            >
                              {u.role}
                            </span>
                            <span
                              className="text-[9px] px-1.5 py-0.5 rounded font-bold border bg-slate-900 text-slate-300 border-slate-700"
                            >
                              {normalizePlantDepartment(u.department)}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1">
                            {u.assignedShed || 'All Sheds'} · {u.assignedLine || 'Plant-wide'}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-[11px] text-slate-200 font-semibold">
                            {allowedModCount}/{ALL_MODULES_CATALOG.length} Sections · {enabledPermCount}/{ALL_PERMISSIONS_CATALOG.length} Perms
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {grants > 0 && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                                +{grants} Custom Allow
                              </span>
                            )}
                            {denies > 0 && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 font-bold">
                                -{denies} Custom Deny
                              </span>
                            )}
                            {grants === 0 && denies === 0 && (
                              <span className="text-[10px] text-slate-500">Standard role defaults</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`text-[9px] px-2 py-0.5 rounded font-bold ${
                              u.isActive
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                            }`}
                          >
                            {u.isActive ? 'Active' : 'Deactivated'}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenUserAccessControl(u.id)}
                              className="px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 rounded text-[11px] font-bold flex items-center gap-1 transition-colors"
                              title="Manage all sections & permissions for this user"
                            >
                              <Shield className="w-3 h-3" />
                              <span>Manage Access</span>
                            </button>

                            <button
                              onClick={() => handleOpenEditUser(u)}
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded text-[11px] font-semibold flex items-center gap-1"
                              title="Edit Name, Employee ID, Role, Password & Shed"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>

                            <button
                              onClick={() => {
                                setCurrentUser(u);
                                showFeedback('success', `Switched active session to ${u.name} (${u.role}) to preview permissions.`);
                              }}
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded text-[11px]"
                              title="Switch active session to test this user's permissions live"
                            >
                              Switch To
                            </button>

                            {!isCurrent && (
                              <button
                                onClick={() => {
                                  toggleUserActive(u.id);
                                  showFeedback(
                                    'warning',
                                    `${u.name} (${u.employeeId}) ${u.isActive ? 'deactivated' : 're-activated'}.`
                                  );
                                }}
                                className="p-1.5 hover:bg-slate-700 rounded text-slate-400 hover:text-slate-200 border border-transparent hover:border-slate-700"
                                title={u.isActive ? 'Deactivate Account' : 'Activate Account'}
                              >
                                {u.isActive ? (
                                  <UserX className="w-3.5 h-3.5 text-amber-400" />
                                ) : (
                                  <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                              </button>
                            )}

                            {canDeleteTargetUser(u) && (
                              confirmDeleteUserId === u.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => {
                                      deleteUser(u.id);
                                      setConfirmDeleteUserId(null);
                                      showFeedback('warning', `Deleted user account ${u.name} (${u.employeeId}).`);
                                    }}
                                    className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-[10px] font-bold"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteUserId(null)}
                                    className="px-1.5 py-1 bg-slate-800 text-slate-300 rounded text-[10px]"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setConfirmDeleteUserId(u.id)}
                                  className="p-1.5 hover:bg-slate-700 rounded text-slate-400 hover:text-rose-400"
                                  title="Delete user account"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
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

      {/* ===================================================================== */}
      {/* TAB 2: FULL PERMISSIONS & SECTION ACCESS CONTROL CENTER               */}
      {/* ===================================================================== */}
      {activeTab === 'permissions' && selectedAccessUser && (
        <div className="space-y-5">
          {/* Target User Picker & Quick Presets Bar */}
          <div className="bg-slate-850 p-5 rounded-xl border border-slate-800 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="block text-[10px] text-slate-400 uppercase mb-1">
                    Select User to Configure Access
                  </label>
                  <select
                    value={selectedAccessUser.id}
                    onChange={(e) => setSelectedAccessUserId(e.target.value)}
                    className="bg-slate-900 border border-amber-500/40 rounded-lg px-3 py-2 text-slate-100 font-bold text-xs min-w-[260px]"
                  >
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.employeeId} — {u.name} ({u.role}){!u.isActive ? ' [Inactive]' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pt-4 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300">
                    Role: <strong className="text-amber-300">{selectedAccessUser.role}</strong>
                  </span>
                  <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300">
                    Shed: <strong className="text-cyan-300">{selectedAccessUser.assignedShed || 'All'}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleOpenEditUser(selectedAccessUser)}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold flex items-center gap-1"
                  >
                    <Edit2 className="w-3 h-3" />
                    <span>Edit Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentUser(selectedAccessUser);
                      showFeedback('success', `Switched to ${selectedAccessUser.name} — verify sidebar & actions live.`);
                    }}
                    className="px-2.5 py-1 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/40 font-semibold flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Test as This User</span>
                  </button>
                </div>
              </div>

              {/* One-Click Presets */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const res = applyUserAccessPreset(selectedAccessUser.id, 'full');
                    showFeedback(res.success ? 'success' : 'error', res.message);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Grant Full Access</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = applyUserAccessPreset(selectedAccessUser.id, 'readonly');
                    showFeedback(res.success ? 'warning' : 'error', res.message);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-bold text-xs flex items-center gap-1.5 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Read-Only Lock</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = applyUserAccessPreset(selectedAccessUser.id, 'default');
                    showFeedback(res.success ? 'success' : 'error', res.message);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Role Defaults</span>
                </button>
              </div>
            </div>

            {/* Quick User Selector Pills + View Filter */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {users.map((u) => {
                  const active = u.id === selectedAccessUser.id;
                  const { grants, denies } = countUserOverrides(u);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setSelectedAccessUserId(u.id)}
                      className={`px-2.5 py-1 rounded text-[11px] border transition-colors flex items-center gap-1.5 ${
                        active
                          ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      <span>{u.name.split(' (')[0]}</span>
                      <span className={`text-[9px] ${active ? 'text-slate-900' : 'text-slate-400'}`}>
                        ({u.employeeId})
                      </span>
                      {(grants > 0 || denies > 0) && (
                        <span
                          className={`text-[9px] px-1 rounded font-bold ${
                            active ? 'bg-slate-950/20 text-slate-950' : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {grants > 0 ? `+${grants}` : ''}
                          {grants > 0 && denies > 0 ? '/' : ''}
                          {denies > 0 ? `-${denies}` : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-slate-900 p-1 rounded border border-slate-800 text-[11px]">
                  {(
                    [
                      { k: 'both', l: 'All Controls' },
                      { k: 'modules', l: `Sections (${ALL_MODULES_CATALOG.length})` },
                      { k: 'permissions', l: `Actions (${ALL_PERMISSIONS_CATALOG.length})` },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.k}
                      type="button"
                      onClick={() => setAccessCategoryView(item.k)}
                      className={`px-2 py-0.5 rounded font-semibold ${
                        accessCategoryView === item.k
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item.l}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={permSearch}
                    onChange={(e) => setPermSearch(e.target.value)}
                    placeholder="Filter rules..."
                    className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-slate-200 placeholder-slate-500 text-xs w-36"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION A: SIDEBAR PAGE / MODULE ACCESS CONTROL (16 MODULES) */}
          {(accessCategoryView === 'both' || accessCategoryView === 'modules') && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <LayoutGrid className="w-4 h-4 text-cyan-400" />
                    <span>Sidebar Sections &amp; Page Access Control</span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Allow or Deny access to any sidebar section for{' '}
                    <strong className="text-amber-300">{selectedAccessUser.name}</strong>. Changes lock/unlock navigation immediately.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {moduleCategories.map((cat) => {
                  const items = ALL_MODULES_CATALOG.filter((m) => {
                    if (m.category !== cat) return false;
                    if (!permSearch.trim()) return true;
                    const q = permSearch.toLowerCase();
                    return (
                      m.label.toLowerCase().includes(q) ||
                      m.key.toLowerCase().includes(q) ||
                      m.desc.toLowerCase().includes(q)
                    );
                  });
                  if (items.length === 0) return null;

                  return (
                    <div key={cat} className="bg-slate-850 rounded-xl border border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">{cat}</span>
                        <div className="flex items-center gap-1 text-[10px]">
                          <button
                            type="button"
                            onClick={() => handleCategoryModulesBatch(cat, 'allow')}
                            className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-semibold"
                          >
                            Allow All
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCategoryModulesBatch(cat, 'default')}
                            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                          >
                            Default
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCategoryModulesBatch(cat, 'deny')}
                            className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-semibold"
                          >
                            Deny All
                          </button>
                        </div>
                      </div>

                      <div className="divide-y divide-slate-800/80">
                        {items.map((mod) => {
                          const override = getModuleOverrideState(selectedAccessUser, mod.key);
                          const effective = checkUserModuleAccess(selectedAccessUser, mod.key);
                          const roleDefault = getRoleDefaultModules(selectedAccessUser.role).includes(mod.key);

                          return (
                            <div
                              key={mod.key}
                              className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/30 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-slate-100">{mod.label}</span>
                                  <span
                                    className={`text-[9px] px-1.5 py-0.5 rounded font-bold border ${
                                      effective
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                        : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                    }`}
                                  >
                                    {effective ? 'Accessible' : 'Blocked'}
                                  </span>
                                  {override !== 'default' ? (
                                    <span
                                      className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                                        override === 'allow'
                                          ? 'bg-cyan-500/15 text-cyan-300'
                                          : 'bg-rose-500/20 text-rose-300'
                                      }`}
                                    >
                                      {override === 'allow' ? 'Custom Allow' : 'Custom Deny'}
                                    </span>
                                  ) : (
                                    <span className="text-[9px] text-slate-500">
                                      Role default: {roleDefault ? 'Allow' : 'Locked'}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5">{mod.desc}</div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                                {(
                                  [
                                    { mode: 'allow', label: 'Allow' },
                                    { mode: 'default', label: 'Default' },
                                    { mode: 'deny', label: 'Deny' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.mode}
                                    type="button"
                                    onClick={() => {
                                      const res = setUserModuleAccess(selectedAccessUser.id, mod.key, opt.mode);
                                      showFeedback(res.success ? 'success' : 'error', res.message);
                                    }}
                                    className={`px-2.5 py-1 rounded text-[10px] font-bold transition-colors ${
                                      override === opt.mode
                                        ? opt.mode === 'allow'
                                          ? 'bg-emerald-600 text-white shadow-sm'
                                          : opt.mode === 'deny'
                                          ? 'bg-rose-600 text-white shadow-sm'
                                          : 'bg-slate-700 text-white shadow-sm'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SECTION B: GRANULAR FEATURE & ACTION PERMISSIONS (20 PERMISSIONS) */}
          {(accessCategoryView === 'both' || accessCategoryView === 'permissions') && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Shield className="w-4 h-4 text-amber-400" />
                  <span>Granular Feature &amp; Action Permissions</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Control Operations permissions for{' '}
                  <strong className="text-amber-300">{selectedAccessUser.name}</strong>.
                </p>
              </div>

              <div className="space-y-4">
                {permissionCategories.map((cat) => {
                  const perms = ALL_PERMISSIONS_CATALOG.filter((p) => {
                    if (p.category !== cat) return false;
                    if (!permSearch.trim()) return true;
                    const q = permSearch.toLowerCase();
                    return (
                      p.label.toLowerCase().includes(q) ||
                      p.key.toLowerCase().includes(q) ||
                      p.desc.toLowerCase().includes(q)
                    );
                  });
                  if (perms.length === 0) return null;

                  return (
                    <div key={cat} className="bg-slate-850 rounded-xl border border-slate-800 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-300 uppercase tracking-wider">{cat}</span>
                        <div className="flex items-center gap-1 text-[10px]">
                          <button
                            type="button"
                            onClick={() => handleCategoryPermissionsBatch(cat, 'allow')}
                            className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-semibold"
                          >
                            Allow All
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCategoryPermissionsBatch(cat, 'default')}
                            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                          >
                            Default
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCategoryPermissionsBatch(cat, 'deny')}
                            className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-semibold"
                          >
                            Deny All
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-slate-800/60">
                        {perms.map((perm) => {
                          const override = getPermissionOverrideState(selectedAccessUser, perm.key);
                          const effective = checkUserPermission(selectedAccessUser, perm.key);
                          const roleDefault = getRoleDefaultPermissions(selectedAccessUser.role).includes(perm.key);

                          return (
                            <div
                              key={perm.key}
                              className="p-3.5 bg-slate-850 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/40 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-slate-100">{perm.label}</span>
                                  <span
                                    className={`text-[9px] px-1.5 py-0.5 rounded font-bold border ${
                                      effective
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                        : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                    }`}
                                  >
                                    {effective ? 'ON' : 'OFF'}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                                  <code className="text-cyan-400/90 bg-slate-900 px-1 py-0.2 rounded">{perm.key}</code>
                                  <span>·</span>
                                  <span>
                                    {override === 'allow'
                                      ? 'Custom Allow'
                                      : override === 'deny'
                                      ? 'Custom Deny'
                                      : `Default: ${roleDefault ? 'ON' : 'OFF'}`}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 mt-1">{perm.desc}</div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0 bg-slate-900 p-0.5 rounded-lg border border-slate-800 self-start sm:self-center">
                                {(
                                  [
                                    { mode: 'allow', label: 'Allow' },
                                    { mode: 'default', label: 'Default' },
                                    { mode: 'deny', label: 'Deny' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.mode}
                                    type="button"
                                    onClick={() => {
                                      const res = setUserPermission(selectedAccessUser.id, perm.key, opt.mode);
                                      showFeedback(res.success ? 'success' : 'error', res.message);
                                    }}
                                    className={`px-2 py-1 rounded text-[10px] font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                      override === opt.mode
                                        ? opt.mode === 'allow'
                                          ? 'bg-emerald-600 text-white'
                                          : opt.mode === 'deny'
                                          ? 'bg-rose-600 text-white'
                                          : 'bg-slate-700 text-white'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: LIVE EFFECTIVE ACCESS MATRIX (ALL USERS AT A GLANCE)           */}
      {/* ===================================================================== */}
      {activeTab === 'matrix' && (
        <div className="bg-slate-850 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
          <div className="p-4 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">Live Effective Access Matrix (Per User)</h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Shows live resolved access including Engineer &amp; Super Admin custom Allow/Deny overrides. Click any user row to edit their permissions.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px]">
              <span className="text-emerald-400 font-bold flex items-center gap-1">
                <Check className="w-3 h-3" /> Role Default ON
              </span>
              <span className="text-cyan-300 font-bold flex items-center gap-1">
                <Check className="w-3 h-3" /> Custom Allow
              </span>
              <span className="text-rose-400 font-bold flex items-center gap-1">
                <Ban className="w-3 h-3" /> Custom Deny
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-900 z-10 min-w-[180px]">User / Role</th>
                  {[
                    { k: 'overview', label: 'Overview' },
                    { k: 'plant_master', label: 'Plant Master' },
                    { k: 'requests', label: 'Requests' },
                    { k: 'inventory', label: 'Store' },
                  ].map((col) => (
                    <th key={col.k} className="py-2.5 px-2 text-center">
                      {col.label}
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right">Configure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-3 sticky left-0 bg-slate-850 z-10 border-r border-slate-800/60">
                      <div className="font-bold text-slate-100">{u.name.split(' (')[0]}</div>
                      <div className="text-[10px] text-slate-400">
                        {u.employeeId} · {u.role}
                      </div>
                    </td>
                    {[
                      'overview',
                      'plant_master',
                      'requests',
                      'inventory',
                    ].map((modKey) => {
                      const eff = checkUserModuleAccess(u, modKey);
                      const ov = getModuleOverrideState(u, modKey);
                      return (
                        <td key={modKey} className="py-2.5 px-2 text-center">
                          {ov === 'allow' ? (
                            <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold text-[10px]">
                              ✓+
                            </span>
                          ) : ov === 'deny' ? (
                            <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold text-[10px]">
                              ✕
                            </span>
                          ) : eff ? (
                            <span className="text-emerald-400 font-bold">✓</span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenUserAccessControl(u.id)}
                        className="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-[10px] font-bold"
                      >
                        Edit Access
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: CREATE NEW USER ACCOUNT (ENGINEER & SUPER ADMIN)             */}
      {/* ===================================================================== */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">Create User Account</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Employee ID *</label>
                  <input
                    type="text"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    placeholder="e.g. 403650 or EMP-301"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Username *</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rahul Verma"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  />
                </div>
              </div>

              {/* Department & Role */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-cyan-300 mb-1 font-bold">Department *</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as PlantDepartment)}
                    className="w-full bg-slate-900 border border-cyan-500/40 rounded p-2 text-slate-100 font-bold"
                  >
                    {PLANT_DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Assigned Role *</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-200 font-bold"
                  >
                    {rolesList.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Email Address (Optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Optional — leave blank if not available"
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 placeholder-slate-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Assigned Shed</label>
                  <select
                    value={assignedShed}
                    onChange={(e) => {
                      const nextShed = e.target.value;
                      setAssignedShed(nextShed);
                      const shedObj = plantSheds.find((s) => s.name === nextShed);
                      if (shedObj && shedObj.lines.length > 0 && !shedObj.lines.includes(assignedLine)) {
                        setAssignedLine(shedObj.lines[0]);
                      }
                    }}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-semibold"
                  >
                    {plantSheds.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Assigned Line</label>
                  <select
                    value={assignedLine}
                    onChange={(e) => setAssignedLine(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-semibold"
                  >
                    {Array.from(
                      new Set([
                        ...(plantSheds.find((s) => s.name === assignedShed)?.lines || []),
                        ...plantSheds.flatMap((s) => s.lines),
                        ...(assignedLine ? [assignedLine] : []),
                      ])
                    ).map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Assigned Area</label>
                  <input
                    type="text"
                    value={assignedArea}
                    onChange={(e) => setAssignedArea(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Login Password</label>
                  <input
                    type="text"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Default: dixon123"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-mono"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: EDIT USER ACCOUNT (ENGINEER & SUPER ADMIN FULL CONTROL)      */}
      {/* ===================================================================== */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-base font-bold text-white">Edit User Account</h3>
                  <div className="text-[11px] text-slate-400">
                    Account ID: <span className="font-mono text-amber-300">{editingUser.id}</span>
                  </div>
                </div>
              </div>
              <button onClick={() => setEditingUser(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditUser} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Employee ID *</label>
                  <input
                    type="text"
                    value={editEmployeeId}
                    onChange={(e) => setEditEmployeeId(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Username (Login ID) *</label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Email Address (Optional)</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Optional"
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 placeholder-slate-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Role Hierarchy *</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    disabled={!isSuperAdmin && editingUser.role === 'Super Admin' && superAdminCount <= 1}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-semibold"
                  >
                    {rolesList.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-cyan-300 mb-1 font-bold">Department *</label>
                  <select
                    value={editDepartment}
                    onChange={(e) => setEditDepartment(e.target.value as PlantDepartment)}
                    className="w-full bg-slate-850 border border-cyan-500/40 rounded p-2 text-slate-100 font-bold"
                  >
                    {PLANT_DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Assigned Shed</label>
                  <select
                    value={editAssignedShed}
                    onChange={(e) => {
                      const nextShed = e.target.value;
                      setEditAssignedShed(nextShed);
                      const shedObj = plantSheds.find((s) => s.name === nextShed);
                      if (shedObj && shedObj.lines.length > 0 && !shedObj.lines.includes(editAssignedLine)) {
                        setEditAssignedLine(shedObj.lines[0]);
                      }
                    }}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-semibold"
                  >
                    {plantSheds.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                    {!plantSheds.some((s) => s.name === editAssignedShed) && editAssignedShed && (
                      <option value={editAssignedShed}>{editAssignedShed}</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Assigned Line</label>
                  <select
                    value={editAssignedLine}
                    onChange={(e) => setEditAssignedLine(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-semibold"
                  >
                    {Array.from(
                      new Set([
                        ...(plantSheds.find((s) => s.name === editAssignedShed)?.lines || []),
                        ...plantSheds.flatMap((s) => s.lines),
                        ...(editAssignedLine ? [editAssignedLine] : []),
                      ])
                    ).map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Assigned Area</label>
                  <input
                    type="text"
                    value={editAssignedArea}
                    onChange={(e) => setEditAssignedArea(e.target.value)}
                    className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Account Password / Access Key</label>
                <input
                  type="text"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Enter new password (leave blank to retain current)"
                  className="w-full bg-slate-850 border border-slate-700 rounded p-2 text-slate-200 font-mono"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsActive}
                    onChange={(e) => setEditIsActive(e.target.checked)}
                    disabled={editingUser.id === currentUser.id}
                    className="rounded bg-slate-850 border-slate-700 text-amber-500"
                  />
                  <span>Account Active (Allow Login &amp; System Access)</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    const targetId = editingUser.id;
                    setEditingUser(null);
                    handleOpenUserAccessControl(targetId);
                  }}
                  className="text-amber-300 hover:text-amber-200 underline font-semibold"
                >
                  Open Section &amp; Permission Rules →
                </button>
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded bg-slate-800 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Save Account Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
