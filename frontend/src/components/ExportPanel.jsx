import React from 'react';
import { FileJson, FileSpreadsheet, Download } from 'lucide-react';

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

export default function ExportPanel({ alerts = [], metrics = {}, apiStatus = null }) {
  const exportData = (format) => {
    const exportedAt = new Date().toISOString();
    const safeTimestamp = exportedAt.replace(/[:.]/g, '-');
    const safeAlerts = Array.isArray(alerts) ? alerts : [];

    let content = '';
    let fileName = `matchday-report-${safeTimestamp}`;
    let mimeType = 'text/plain;charset=utf-8;';

    if (format === 'json') {
      const payload = {
        schemaVersion: '3.0',
        exportedAt,
        metrics,
        incidents: safeAlerts
      };
      content = JSON.stringify(payload, null, 2);
      fileName += '.json';
      mimeType = 'application/json;charset=utf-8;';
    } else {
      const headers = [
        'ID',
        'Source',
        'Timestamp',
        'Message',
        'Severity',
        'Status',
        'Acknowledged',
        'Dispatched',
        'Resolved At',
        'Resolution Note'
      ];
      const rows = safeAlerts.map(a => [
        a.id,
        a.sourceKey || 'manual',
        a.timestamp,
        a.message,
        a.severity,
        a.resolved ? 'Resolved' : 'Active',
        a.acknowledged ? 'Yes' : 'No',
        a.dispatched ? 'Yes' : 'No',
        a.resolvedAt || '',
        a.resolutionNote || ''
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
    <div className="panel">
      <div className="panel-header">
        <div className="panel-title-group">
          <Download size={13} color="#94A3B8" />
          <span className="panel-title">Matchday Report Export</span>
        </div>
        <span className="kpi-badge neutral">{`${alerts.length} RECORDS`}</span>
      </div>
      <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="export-row">
          <button
            type="button"
            onClick={() => exportData('csv')}
            className="ops-btn"
          >
            <FileSpreadsheet size={14} color="#16A34A" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportData('json')}
            className="ops-btn"
          >
            <FileJson size={14} color="#D97706" />
            Export JSON
          </button>
        </div>
        {apiStatus && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}>
            <span>ENGINE HOST</span>
            <span style={{ color: apiStatus.ok ? '#86EFAC' : '#FCD34D' }}>{apiStatus.label}</span>
          </div>
        )}
      </div>
    </div>
  );
}
