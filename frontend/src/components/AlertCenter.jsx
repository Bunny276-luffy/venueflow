import React from 'react';
import { AlertTriangle, CheckCircle, ShieldAlert, X, Trash2 } from 'lucide-react';

function formatTimestamp(ts) {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return date.toLocaleTimeString();
}

export default function AlertCenter({ alerts = [], onResolve, onAcknowledge, onDispatch, onClearResolved }) {
  const sortedAlerts = [...alerts].sort((a, b) => {
    if (a.resolved !== b.resolved) return a.resolved ? 1 : -1;
    const tA = new Date(a.timestamp).getTime() || 0;
    const tB = new Date(b.timestamp).getTime() || 0;
    return tB - tA;
  });

  const resolvedCount = alerts.filter(a => a.resolved).length;

  return (
    <div className="flex flex-col gap-3">
      {resolvedCount > 0 && typeof onClearResolved === 'function' && (
        <button
          type="button"
          onClick={onClearResolved}
          className="flex items-center justify-center gap-2 py-1.5 px-3 bg-slate-800 hover:bg-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-white rounded-lg border border-white/5 transition-colors"
        >
          <Trash2 size={12} />
          Clear Resolved History ({resolvedCount})
        </button>
      )}

      <div className="flex flex-col gap-3 h-[400px] overflow-y-auto pr-2 custom-scrollbar">
        {sortedAlerts.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-slate-500 gap-2">
            <CheckCircle size={32} opacity={0.2} />
            <span className="text-sm font-medium">All zones clear</span>
          </div>
        )}
        {sortedAlerts.map(alert => (
          <div
            key={alert.id}
            className={`p-4 rounded-xl border flex flex-col gap-3 transition-all ${
              alert.resolved
                ? 'bg-slate-900/20 border-white/5 opacity-60'
                : alert.severity === 'danger'
                  ? 'bg-red-500/10 border-red-500/20'
                  : 'bg-amber-500/10 border-amber-500/20'
            }`}
          >
            <div className="flex justify-between items-start gap-2">
              <div className="flex gap-3">
                {alert.severity === 'danger'
                  ? <ShieldAlert className="text-red-500" size={18} />
                  : <AlertTriangle className="text-amber-500" size={18} />}
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-bold text-slate-200">{alert.message}</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] text-slate-500 uppercase tracking-tighter">
                      {formatTimestamp(alert.timestamp)}
                    </span>
                    {alert.resolved && (
                      <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
                        Resolved
                      </span>
                    )}
                    {!alert.resolved && alert.dispatched && (
                      <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-400">
                        Steward Dispatched
                      </span>
                    )}
                    {!alert.resolved && !alert.dispatched && alert.acknowledged && (
                      <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-400">
                        Acknowledged
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {!alert.resolved && (
                <button
                  type="button"
                  onClick={() => onResolve(alert.id)}
                  aria-label="Resolve alert"
                  title="Mark resolved"
                  className="text-slate-500 hover:text-white p-1"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {!alert.resolved && (
              <div className="flex gap-2">
                {!alert.acknowledged && (
                  <button
                    type="button"
                    onClick={() => onAcknowledge(alert.id)}
                    className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 text-[10px] font-bold uppercase rounded-md border border-white/5 transition-colors"
                  >
                    Acknowledge
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDispatch(alert.id)}
                  disabled={Boolean(alert.dispatched)}
                  className="flex-1 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-[10px] font-bold uppercase rounded-md transition-colors shadow-lg shadow-indigo-500/10"
                >
                  {alert.dispatched ? 'Dispatched...' : 'Dispatch Steward'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
