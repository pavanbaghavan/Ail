import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { AuditLogEntry } from '../../types';
import { FileText, Search, Filter, ShieldCheck, Download } from 'lucide-react';

export const AuditLogViewer: React.FC = () => {
  const { auditLogs } = useApp();

  const [search, setSearch] = useState('');
  const [filterModule, setFilterModule] = useState('All');

  const modulesList = [
    'Auth',
    'Requests',
    'Attendance',
    'Downtime',
    'RCA',
    'Workorders',
    'Inventory',
    'User Management',
    'System Config',
  ];

  const filteredLogs = auditLogs.filter((log) => {
    if (filterModule !== 'All' && log.module !== filterModule) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        log.id.toLowerCase().includes(q) ||
        log.userName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        log.entityId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleExportCSV = () => {
    const headers = ['Log ID,Timestamp,Actor,Role,Module,Action,Entity ID,Previous Value,New Value,Details'];
    const rows = filteredLogs.map((l) => [
      `"${l.id}"`,
      `"${l.timestamp}"`,
      `"${l.userName}"`,
      `"${l.userRole}"`,
      `"${l.module}"`,
      `"${l.action}"`,
      `"${l.entityId}"`,
      `"${(l.previousValue || '').replace(/"/g, '""')}"`,
      `"${(l.newValue || '').replace(/"/g, '""')}"`,
      `"${l.details.replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Dixon_Audit_Trail_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto font-mono text-xs">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Audit Trail
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            History of changes, approvals, and user sign-ins across the system.
          </p>
        </div>

        <button
          onClick={handleExportCSV}
          className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg flex items-center gap-2 transition-colors self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-amber-400" />
          <span>Export Audit Log (CSV)</span>
        </button>
      </div>

      {/* Filter Ribbon */}
      <div className="bg-slate-850 p-4 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
          <input
            type="text"
            placeholder="Search by actor, action, entity ID or details..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-slate-200 placeholder-slate-500 text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={filterModule}
            onChange={(e) => setFilterModule(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
          >
            <option value="All">All Functional Modules</option>
            {modulesList.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-slate-850 rounded-lg border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 uppercase text-[10px]">
              <tr>
                <th className="py-3 px-3.5">Log ID</th>
                <th className="py-3 px-3">Date & Time</th>
                <th className="py-3 px-3">Actor / Authority</th>
                <th className="py-3 px-3">Module</th>
                <th className="py-3 px-3">Action Type</th>
                <th className="py-3 px-3">Target Entity</th>
                <th className="py-3 px-3.5">Details & Value Changes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-300 text-[11px]">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-3.5 font-bold text-amber-400">{log.id}</td>
                  <td className="py-2.5 px-3 text-slate-400">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="text-slate-100 font-semibold">{log.userName}</div>
                    <div className="text-[10px] text-slate-400">{log.userRole}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded text-[10px] bg-slate-900 border border-slate-700 text-slate-300">
                      {log.module}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-200">{log.action}</td>
                  <td className="py-2.5 px-3 text-slate-400">{log.entityId}</td>
                  <td className="py-2.5 px-3.5 max-w-md">
                    <div className="text-slate-200">{log.details}</div>
                    {(log.previousValue || log.newValue) && (
                      <div className="text-[10px] text-slate-400 mt-1 flex flex-wrap gap-2">
                        {log.previousValue && (
                          <span className="text-rose-400">Prev: {log.previousValue}</span>
                        )}
                        {log.newValue && (
                          <span className="text-emerald-400">Next: {log.newValue}</span>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
