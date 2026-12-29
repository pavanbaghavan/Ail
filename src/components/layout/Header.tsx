import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { filterVisibleMaterialRequests } from '../../utils/requestVisibility';
import { User, ChevronDown, CheckCircle2, Key, X, LogIn, LogOut, AlertCircle, Sun, Moon } from 'lucide-react';

interface HeaderProps {
  activeModuleTitle?: string;
}

export const Header: React.FC<HeaderProps> = ({ activeModuleTitle }) => {
  const { currentUser, setCurrentUser, authenticateWithEmployeeId, logout, users, updateUser, requests, theme, setTheme } = useApp();
  const [showCredentialsModal, setShowCredentialsModal] = useState(false);
  const [myPassword, setMyPassword] = useState(currentUser.password || '');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState(false);

  const [showEmpLoginModal, setShowEmpLoginModal] = useState(false);
  const [empLoginId, setEmpLoginId] = useState('');
  const [empLoginPassword, setEmpLoginPassword] = useState('');
  const [empLoginError, setEmpLoginError] = useState<string | null>(null);

  const visibleRequests = filterVisibleMaterialRequests(requests, currentUser);
  const pendingRequestsCount = visibleRequests.filter(
    (r) =>
      r.status === 'Pending Store Review' ||
      r.status === 'Pending Equipment Incharge Approval' ||
      r.status === 'Pending Manager Approval'
  ).length;

  return (
    <header className="relative h-14 bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 px-6 flex items-center justify-between gap-6 shrink-0 z-30">
      <div
        className="absolute top-0 left-0 right-0 h-[3px] pointer-events-none"
        style={{ background: 'linear-gradient(90deg, #0088cc 0%, #0088cc 50%, #f5b800 50%, #f5b800 68%, #dc2626 68%, #dc2626 100%)' }}
        aria-hidden="true"
      />
      {/* Left: Current Page Title */}
      <div className="min-w-0 flex items-center gap-3">
        <h2 className="text-base font-bold text-[#1f2937] dark:text-slate-100 truncate">
          {activeModuleTitle || 'Department Overview'}
        </h2>
        {pendingRequestsCount > 0 && (
          <span className="hidden md:inline text-xs font-semibold text-[#dc2626] dark:text-rose-400 whitespace-nowrap tabular-nums">
            · {pendingRequestsCount} pending
          </span>
        )}
      </div>

      {/* Right: Simple Everyday Controls */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Theme toggle */}
        <button
          type="button"
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
          className="px-2.5 py-1.5 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        >
          {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{theme === 'light' ? 'Dark' : 'Light'}</span>
        </button>

        {/* Account Switcher Dropdown */}
        <div className="relative group">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 border border-gray-300 dark:border-slate-700 text-xs text-gray-800 dark:text-slate-200 cursor-pointer transition-colors whitespace-nowrap">
            <User className="w-3.5 h-3.5 text-gray-500 dark:text-slate-400 shrink-0" />
            <span className="hidden sm:inline font-medium truncate max-w-[140px]">
              {currentUser.name.split(' (')[0]}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-gray-500 dark:text-slate-400 shrink-0" />
          </div>

          <div className="absolute right-0 top-full mt-1 w-72 bg-white dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-700 shadow-lg p-2 hidden group-hover:block hover:block z-50">
            <div className="px-2 py-1.5 border-b border-gray-200 dark:border-slate-800 mb-1 text-xs font-semibold text-gray-500 dark:text-slate-400">
              Switch Account ({users.length})
            </div>
            <div className="max-h-72 overflow-y-auto space-y-1">
              {users.map((u) => (
                <button
                  key={u.id}
                  onClick={() => setCurrentUser(u)}
                  className={`w-full text-left px-2.5 py-2 rounded text-xs transition-colors flex items-center justify-between ${
                    currentUser.id === u.id
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 font-semibold'
                      : 'hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-700 dark:text-slate-300'
                  }`}
                >
                  <div className="truncate pr-2">
                    <div className="truncate">{u.name}</div>
                    <div className="text-[11px] text-gray-500 dark:text-slate-400 truncate">
                      {u.role} · {u.employeeId}
                    </div>
                  </div>
                  {currentUser.id === u.id && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-300 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Employee ID Sign-In */}
        <button
          onClick={() => {
            setEmpLoginId('');
            setEmpLoginPassword('');
            setEmpLoginError(null);
            setShowEmpLoginModal(true);
          }}
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 border border-gray-300 dark:border-slate-700 text-xs text-gray-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
          title="Sign in with Employee ID and Password"
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>Switch ID</span>
        </button>

        {/* My Password */}
        <button
          onClick={() => {
            setMyPassword(currentUser.password || '');
            setSaveSuccessMsg(false);
            setShowCredentialsModal(true);
          }}
          className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 border border-gray-300 dark:border-slate-700 text-xs text-gray-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
          title="Change Password"
        >
          <Key className="w-3.5 h-3.5" />
          <span>Password</span>
        </button>

        {/* Log Out */}
        <button
          type="button"
          onClick={logout}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-rose-950/50 border border-gray-300 dark:border-slate-700 text-xs text-[#dc2626] dark:text-rose-300 font-semibold transition-colors whitespace-nowrap shrink-0"
          title="Sign out"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Log Out</span>
        </button>

        <span className="h-6 w-px bg-gray-200 dark:bg-slate-700 shrink-0 mx-1" aria-hidden="true" />

        {/* CP PLUS Logo on top right */}
        <div className="flex items-center dark:bg-white rounded px-1.5 py-0.5 shrink-0">
          <img
            src="/assets/aistudio/CPlus_0e6daea3.png"
            alt="CP PLUS"
            referrerPolicy="no-referrer"
            className="h-5 w-auto object-contain shrink-0"
          />
        </div>
      </div>

      {/* Password Modal */}
      {showCredentialsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-slate-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Change Password</h3>
              <button
                onClick={() => setShowCredentialsModal(false)}
                className="text-gray-500 hover:text-gray-900 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-gray-50 dark:bg-slate-850 p-3.5 rounded border border-gray-200 dark:border-slate-800 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-slate-400">Name:</span>
                <span className="text-gray-900 dark:text-white font-semibold">{currentUser.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-slate-400">Employee ID:</span>
                <span className="text-gray-900 dark:text-white">{currentUser.employeeId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-slate-400">Username:</span>
                <span className="text-gray-900 dark:text-white">{currentUser.username}</span>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateUser(currentUser.id, { password: myPassword });
                setCurrentUser({ ...currentUser, password: myPassword });
                setSaveSuccessMsg(true);
                setTimeout(() => {
                  setSaveSuccessMsg(false);
                  setShowCredentialsModal(false);
                }, 1200);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-gray-700 dark:text-slate-300 mb-1 text-sm font-semibold">
                  New Password
                </label>
                <input
                  type="password"
                  value={myPassword}
                  onChange={(e) => setMyPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full bg-white dark:bg-slate-850 border border-gray-300 dark:border-slate-700 rounded-md p-2.5 text-gray-900 dark:text-slate-100 text-sm"
                  required
                />
              </div>

              {saveSuccessMsg && (
                <div className="p-2.5 rounded bg-green-50 dark:bg-emerald-500/15 border border-green-200 dark:border-emerald-500/30 text-green-800 dark:text-emerald-300 text-sm flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Password updated.</span>
                </div>
              )}

              <div className="pt-3 border-t border-gray-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCredentialsModal(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-300 text-sm font-medium hover:bg-gray-50 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm"
                >
                  Save Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Employee ID Sign-In Modal */}
      {showEmpLoginModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 dark:border-slate-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Sign In with Employee ID</h3>
              <button
                onClick={() => setShowEmpLoginModal(false)}
                className="text-gray-500 hover:text-gray-900 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {empLoginError && (
              <div className="p-2.5 rounded bg-red-50 dark:bg-rose-500/15 border border-red-200 dark:border-rose-500/30 text-red-800 dark:text-rose-300 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{empLoginError}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const res = authenticateWithEmployeeId(empLoginId, empLoginPassword);
                if (!res.success) {
                  setEmpLoginError(res.message);
                  return;
                }
                setShowEmpLoginModal(false);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-gray-700 dark:text-slate-300 mb-1 text-sm font-semibold">
                  Employee ID or Username
                </label>
                <input
                  type="text"
                  value={empLoginId}
                  onChange={(e) => setEmpLoginId(e.target.value)}
                  placeholder="Enter Employee ID or username"
                  className="w-full bg-white dark:bg-slate-850 border border-gray-300 dark:border-slate-700 rounded-md p-2.5 text-gray-900 dark:text-slate-100 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-gray-700 dark:text-slate-300 mb-1 text-sm font-semibold">
                  Password
                </label>
                <input
                  type="password"
                  value={empLoginPassword}
                  onChange={(e) => setEmpLoginPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full bg-white dark:bg-slate-850 border border-gray-300 dark:border-slate-700 rounded-md p-2.5 text-gray-900 dark:text-slate-100 text-sm"
                  required
                />
              </div>
              <div className="pt-2 border-t border-gray-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEmpLoginModal(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-300 text-sm font-medium hover:bg-gray-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm"
                >
                  Sign In
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
};
