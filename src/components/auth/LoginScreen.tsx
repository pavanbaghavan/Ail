import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Lock, LogIn, Moon, Sun, User } from 'lucide-react';

interface LoginScreenProps {
  onBackToRequest?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onBackToRequest }) => {
  const { authenticateWithEmployeeId, systemConfig, theme, setTheme } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const result = authenticateWithEmployeeId(identifier, password);
    if (!result.success) {
      setErrorMsg(result.message);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fa] dark:bg-slate-900 text-gray-900 dark:text-slate-100 flex flex-col justify-between">
      {/* Simple Top Bar */}
      <header className="relative h-14 px-6 border-b border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between gap-4">
        <div
          className="absolute top-0 left-0 right-0 h-[3px] pointer-events-none"
          style={{ background: 'linear-gradient(90deg, #0088cc 0%, #0088cc 50%, #f5b800 50%, #f5b800 68%, #dc2626 68%, #dc2626 100%)' }}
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
          <span className="hidden sm:inline text-base font-bold text-[#1f2937] dark:text-slate-100 whitespace-nowrap truncate">
            AIL Dixon Technologies
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {onBackToRequest && (
            <button
              type="button"
              onClick={onBackToRequest}
              className="px-3 py-1.5 rounded-md border border-[#0088cc]/40 bg-[#ebf7fc] dark:bg-sky-950/60 hover:bg-[#d6eef9] dark:hover:bg-sky-900/60 text-[#006da3] dark:text-sky-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Material Request</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="px-3 py-1.5 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
          </button>

          <span className="h-6 w-px bg-gray-200 dark:bg-slate-700 shrink-0" aria-hidden="true" />

          <div className="flex items-center dark:bg-white rounded px-1.5 py-0.5 shrink-0">
            <img
              src="/assets/aistudio/CPlus_0e6daea3.png"
              alt="CP PLUS"
              referrerPolicy="no-referrer"
              className="h-5 w-auto object-contain shrink-0"
            />
          </div>
        </div>
      </header>

      {/* Simple Centered Sign-In Card */}
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div
            className="h-1 w-full"
            style={{ background: 'linear-gradient(90deg, #0088cc 0%, #0088cc 50%, #f5b800 50%, #f5b800 68%, #dc2626 68%, #dc2626 100%)' }}
            aria-hidden="true"
          />
          <div className="p-8 space-y-6">
          <div className="flex items-center justify-center gap-4 dark:bg-white rounded-md px-3 py-2">
            <img
              src="/assets/aistudio/Ad_85a4c0f0.png"
              alt="Aditya Building the Future"
              referrerPolicy="no-referrer"
              className="h-14 w-auto object-contain shrink-0"
            />
            <span className="h-9 w-px bg-gray-200 shrink-0" aria-hidden="true" />
            <img
              src="/assets/aistudio/CPlus_0e6daea3.png"
              alt="CP PLUS"
              referrerPolicy="no-referrer"
              className="h-7 w-auto object-contain shrink-0"
            />
          </div>

          <div className="space-y-1 text-center">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Sign In
            </h1>
            <p className="text-sm text-gray-600 dark:text-slate-400">
              {systemConfig.departmentName}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-md bg-red-50 dark:bg-rose-500/15 border border-red-200 dark:border-rose-500/35 text-red-800 dark:text-rose-300 text-sm flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-employee-id"
                className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5"
              >
                Employee ID or Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-gray-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-employee-id"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter Employee ID or username"
                  className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 focus:border-blue-700 rounded-md pl-9 pr-3 py-2.5 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400 dark:placeholder-slate-500"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 focus:border-blue-700 rounded-md pl-9 pr-10 py-2.5 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400 dark:placeholder-slate-500"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-slate-200"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-md bg-[#0088cc] hover:bg-[#006da3] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors mt-2"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </button>

            {onBackToRequest && (
              <button
                type="button"
                onClick={onBackToRequest}
                className="w-full py-2 px-4 rounded-md border border-gray-300 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-800 text-gray-700 dark:text-slate-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Material Request Form (No Login Needed)</span>
              </button>
            )}
          </form>
          </div>
        </div>
      </main>

      {/* Simple Footer */}
      <footer className="py-4 px-6 border-t border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs text-gray-500 dark:text-slate-400 text-center">
        {systemConfig.footerText}
      </footer>
    </div>
  );
};
