import React from 'react';
import { FileJson, FileSpreadsheet, Download, ClipboardList } from 'lucide-react';
import { REGULATORY_CAPS } from '../engine/simulation';

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function ExportPanel({ alerts = [], auditLog = [], metrics = {} }) {
  const exportData = (format) => {
    const exportedAt = new Date().toISOString();
    const safeTimestamp = exportedAt.replace(/[:.]/g, '-');
    const safeAlerts = Array.isArray(alerts) ? alerts : [];
    const safeAudit = Array.isArray(auditLog) ? auditLog : [];

    let content = '';
    let fileName = `venueflow-safety-report-${safeTimestamp}`;
    let mimeType = 'text/plain;charset=utf-8;';

    if (format === 'json') {
      const payload = {
        schemaVersion: '5.0',
        engine: 'Standalone Browser Engine + Trained Jülich/MADRAS Physics Model',
        exportedAt,
        regulatoryCaps: REGULATORY_CAPS,
        metrics,
        incidents: safeAlerts,
        safetyOfficerAuditLog: safeAudit,
      };
      content = JSON.stringify(payload, null, 2);
      fileName += '.json';
      mimeType = 'application/json;charset=utf-8;';
    } else {
      const headers = [
        'Record Type',
        'ID',
        'Timestamp',
        'Step / Source',
        'Message / Action',
        'Severity / Category',
        'Status',
        'Note / Detail',
      ];
      const alertRows = safeAlerts.map(a => [
        'INCIDENT',
        a.id,
        a.timestamp,
        a.sourceKey || 'manual',
        a.message,
        a.severity,
        a.resolved ? 'Resolved' : a.dispatched ? 'Dispatched' : a.acknowledged ? 'Acknowledged' : 'Active',
        a.resolutionNote || '',
      ]);
      const auditRows = safeAudit.map(l => [
        'AUDIT_LOG',
        l.id,
        l.timestamp,
        `Step #${l.tick ?? 0}`,
        l.summary,
        l.category,
        'Recorded',
        l.detail || '',
      ]);
      content = [headers, ...alertRows, ...auditRows]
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

  const recentAudit = [...auditLog].slice(-5).reverse();

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-title-group">
          <Download size={14} color="var(--text-muted)" />
          <span className="panel-title">Safety Officer Audit &amp; Export</span>
        </div>
        <span className="kpi-badge neutral">{`${alerts.length} Inc · ${auditLog.length} Log`}</span>
      </div>
      <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        <div className="export-row">
          <button type="button" onClick={() => exportData('csv')} className="ops-btn">
            <FileSpreadsheet size={14} color="var(--color-green)" />
            Export CSV
          </button>
          <button type="button" onClick={() => exportData('json')} className="ops-btn">
            <FileJson size={14} color="var(--color-amber)" />
            Export JSON
          </button>
        </div>

        {recentAudit.length > 0 && (
          <div className="audit-mini-log" aria-label="Recent unified audit log">
            <div className="audit-mini-head">
              <ClipboardList size={12} />
              <span>Unified Audit Trail (Latest 5)</span>
            </div>
            {recentAudit.map(entry => (
              <div className="audit-mini-row" key={entry.id}>
                <span className="audit-mini-cat">{entry.category}</span>
                <span className="audit-mini-text" title={entry.detail || entry.summary}>{entry.summary}</span>
                <span className="audit-mini-tick">{`#${entry.tick ?? 0}`}</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
          <span>RUNTIME</span>
          <span style={{ color: 'var(--color-green)', fontWeight: 700 }}>Offline Browser Engine + ML</span>
        </div>
      </div>
    </div>
  );
}
