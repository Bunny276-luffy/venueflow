import React, { useState } from 'react';
import { AlertTriangle, CheckCircle, ShieldAlert, Trash2, Check } from 'lucide-react';

function formatTimestamp(ts) {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export default function AlertCenter({
  alerts = [],
  onResolve,
  onAcknowledge,
  onDispatch,
  onClearResolved
}) {
  const [resolvingId, setResolvingId] = useState(null);
  const [noteText, setNoteText] = useState('');

  const sortedAlerts = [...alerts].sort((a, b) => {
    if (a.resolved !== b.resolved) return a.resolved ? 1 : -1;
    const tA = new Date(a.timestamp).getTime() || 0;
    const tB = new Date(b.timestamp).getTime() || 0;
    return tB - tA;
  });

  const activeCount = alerts.filter(a => !a.resolved).length;
  const resolvedCount = alerts.filter(a => a.resolved).length;

  const openResolveForm = (id) => {
    setResolvingId(id);
    setNoteText('');
  };

  const confirmResolve = (e, id) => {
    e.preventDefault();
    onResolve?.(id, noteText.trim() || 'Resolved by operations officer');
    setResolvingId(null);
    setNoteText('');
  };

  return (
    <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <div className="panel-header">
        <div className="panel-title-group">
          <ShieldAlert size={13} color={activeCount > 0 ? '#EF4444' : '#16A34A'} />
          <span className="panel-title">Incident Ledger</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className={`kpi-badge ${activeCount > 0 ? 'critical' : 'safe'}`}>
            {`${activeCount} ACTIVE`}
          </span>
          {resolvedCount > 0 && typeof onClearResolved === 'function' && (
            <button
              type="button"
              onClick={onClearResolved}
              className="ops-btn sm"
              title="Remove resolved incidents from history"
            >
              <Trash2 size={11} />
              {`Clear (${resolvedCount})`}
            </button>
          )}
        </div>
      </div>

      <div className="panel-body" style={{ flex: 1 }}>
        <div className="alert-list scroll-region">
          {sortedAlerts.length === 0 && (
            <div className="empty-state">
              <CheckCircle size={24} color="#16A34A" opacity={0.75} />
              <span style={{ fontSize: 12, fontWeight: 600, color: '#CBD5E1' }}>All zones clear</span>
              <span style={{ fontSize: 10 }}>No density or queue-wait thresholds exceeded.</span>
            </div>
          )}

          {sortedAlerts.map(alert => {
            const isResolving = resolvingId === alert.id;
            return (
              <div
                key={alert.id}
                className={`alert-card ${alert.resolved ? 'resolved' : alert.severity}`}
              >
                <div className="alert-top">
                  <div className="alert-msg-group">
                    {alert.resolved ? (
                      <CheckCircle size={14} color="#16A34A" style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : alert.severity === 'danger' ? (
                      <ShieldAlert size={14} color="#DC2626" style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : (
                      <AlertTriangle size={14} color="#D97706" style={{ flexShrink: 0, marginTop: 1 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div className="alert-message">{alert.message}</div>
                      <div className="alert-meta">
                        <span>{formatTimestamp(alert.timestamp)}</span>
                        {alert.resolved && <span className="kpi-badge safe">Resolved</span>}
                        {!alert.resolved && alert.dispatched && (
                          <span className="kpi-badge neutral" style={{ color: '#93C5FD', borderColor: 'rgba(37,99,235,0.45)' }}>
                            Steward Dispatched
                          </span>
                        )}
                        {!alert.resolved && !alert.dispatched && alert.acknowledged && (
                          <span className="kpi-badge elevated">Acknowledged</span>
                        )}
                        {!alert.resolved && !alert.acknowledged && !alert.dispatched && (
                          <span className={`kpi-badge ${alert.severity === 'danger' ? 'critical' : 'elevated'}`}>
                            Open
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {alert.resolved && alert.resolutionNote && (
                  <div className="alert-note">
                    {`Audit Note: ${alert.resolutionNote}`}
                  </div>
                )}

                {!alert.resolved && !isResolving && (
                  <div className="alert-actions">
                    {!alert.acknowledged && (
                      <button
                        type="button"
                        onClick={() => onAcknowledge?.(alert.id)}
                        className="ops-btn sm"
                      >
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(alert.dispatched)}
                      onClick={() => onDispatch?.(alert.id)}
                      className="ops-btn sm blue"
                    >
                      {alert.dispatched ? 'Dispatched' : 'Dispatch Steward'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openResolveForm(alert.id)}
                      aria-label="Resolve alert"
                      className="ops-btn sm green"
                    >
                      <Check size={11} />
                      Resolve Incident
                    </button>
                  </div>
                )}

                {!alert.resolved && isResolving && (
                  <form className="resolve-form" onSubmit={(e) => confirmResolve(e, alert.id)}>
                    <input
                      type="text"
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Resolution note (e.g., relief lanes opened)"
                      aria-label="Resolution note"
                      className="ops-input"
                      autoFocus
                    />
                    <button type="submit" className="ops-btn sm green">
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setResolvingId(null)}
                      className="ops-btn sm"
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
