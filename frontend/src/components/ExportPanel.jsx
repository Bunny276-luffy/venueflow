import React from 'react';
import { FileJson, FileSpreadsheet } from 'lucide-react';

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function ExportPanel({ alerts = [], metrics = {} }) {
  const exportData = (format) => {
    const exportedAt = new Date().toISOString();
    const safeTimestamp = exportedAt.replace(/[:.]/g, '-');
    const safeAlerts = Array.isArray(alerts) ? alerts : [];

    let content = '';
    let fileName = `matchday-report-${safeTimestamp}`;
    let mimeType = 'text/plain;charset=utf-8;';

    if (format === 'json') {
      const payload = {
        timestamp: exportedAt,
        metrics,
        incidents: safeAlerts
      };
      content = JSON.stringify(payload, null, 2);
      fileName += '.json';
      mimeType = 'application/json;charset=utf-8;';
    } else {
      const headers = ['ID', 'Timestamp', 'Message', 'Severity', 'Status', 'Acknowledged', 'Dispatched'];
      const rows = safeAlerts.map(a => [
        a.id,
        a.timestamp,
        a.message,
        a.severity,
        a.resolved ? 'Resolved' : 'Active',
        a.acknowledged ? 'Yes' : 'No',
        a.dispatched ? 'Yes' : 'No'
      ]);
      content = [headers, ...rows]
        .map(row => row.map(escapeCsvCell).join(','))
        .join('\n');
      fileName += '.csv';
      mimeType = 'text/csv;charset=utf-8;';
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4 bg-slate-900/50 p-6 rounded-2xl border border-white/5 backdrop-blur-xl">
      <div className="flex justify-between items-center">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Matchday Incident Report</h3>
        <span className="text-[10px] font-mono text-slate-500">{alerts.length} records</span>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => exportData('csv')}
          className="flex-1 flex items-center justify-center gap-2 py-3 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-xl border border-white/5 transition-all"
        >
          <FileSpreadsheet size={16} className="text-emerald-500" />
          Export CSV
        </button>
        <button
          type="button"
          onClick={() => exportData('json')}
          className="flex-1 flex items-center justify-center gap-2 py-3 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-xl border border-white/5 transition-all"
        >
          <FileJson size={16} className="text-amber-500" />
          Export JSON
        </button>
      </div>
    </div>
  );
}
