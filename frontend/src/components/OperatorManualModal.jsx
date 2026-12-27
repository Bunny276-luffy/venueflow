import React from 'react';
import { X, BookOpen, ShieldCheck, AlertTriangle } from 'lucide-react';

export default function OperatorManualModal({ onClose }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="VenueFlow Operator Manual">
      <div className="modal-card scroll-region">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={18} color="var(--color-blue)" />
            <h2 style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>
              VenueFlow Quick-Reference Operator Manual
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close Operator Manual">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <section className="manual-sec">
            <h3>1. Core Safety Standards (UK SGSA Green Guide &amp; India NDMA)</h3>
            <table className="zone-table">
              <thead>
                <tr>
                  <th>Metric / Rule</th>
                  <th>Operational Limit</th>
                  <th>Plain-English Action</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Turnstile Rate</td>
                  <td className="mono">660 / hr / lane (11/min)</td>
                  <td>Never overstate gate throughput; open relief lanes or convert idle VIP lanes.</td>
                </tr>
                <tr>
                  <td>Level / Stair Flow</td>
                  <td className="mono">82 /m/min · 66 /m/min</td>
                  <td>Physical width sets ceiling; clear pinch obstructions immediately.</td>
                </tr>
                <tr>
                  <td>Crowding Bands</td>
                  <td className="mono">&lt;2.0 Safe · &gt;3.5 Danger</td>
                  <td>Max physical jam cap is <strong>5.5 people/m²</strong> (upstream spillback enforced).</td>
                </tr>
                <tr>
                  <td>Bowl Egress Target</td>
                  <td className="mono">8.0 min normal</td>
                  <td>Use phased Upper-Deck exit holds if stairs or Metro platforms back up.</td>
                </tr>
                <tr>
                  <td>Time Until Bottleneck</td>
                  <td className="mono">&le; 20 min horizon</td>
                  <td>Unified across KPI card &amp; Zone Control; &gt;20m reads <em>No Bottleneck Forecast</em>.</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="manual-sec">
            <h3>2. Two-Tab Matchday Workflow</h3>
            <ol className="manual-steps">
              <li><strong>Select Stadium &amp; Check Fixed Geography:</strong> Pick from 260 Indian venues. Note <em>Exact OSM Gate Layout</em> vs. <em>Capacity-Scaled Layout</em>.</li>
              <li><strong>Enter Bulk Ticket Manifest:</strong> Input total tickets sold, estimated unticketed crowd outside (nearest 50), and ticket-tier % split (Sum = 100%).</li>
              <li><strong>Update Outer Estimates &amp; Wired Turnstiles:</strong> Use inline <code>-500 / -50 / +50 / +500</code> buttons for ground-police estimates and update scanned turnstile tallies.</li>
              <li><strong>Apply &amp; Log Action:</strong> Clicking <em>Apply &amp; Log Action</em> executes real gate/lane/filter updates with before &rarr; after feedback logged to Police Radio.</li>
              <li><strong>Sync to Scenario Testing:</strong> Click <em>Sync &amp; Test Scenario</em> (starts clean at <code>T+00:00</code> with 0 alerts) to drill disruptions and lagged staff tactics.</li>
              <li><strong>Export Audit Ledger:</strong> Export unified CSV or JSON safety officer logs from either workspace (100% offline).</li>
            </ol>
          </section>

          <section className="manual-sec">
            <h3>3. Tactical Response Matrix (Realistic Deployment Lag)</h3>
            <table className="zone-table">
              <thead>
                <tr>
                  <th>Disruption / Risk</th>
                  <th>Recommended Tactic</th>
                  <th>Lag</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>QR Scanner Breakdown</td>
                  <td>VIP / Manual QR Bypass (transfers idle VIP lanes)</td>
                  <td className="mono">2.0 min</td>
                </tr>
                <tr>
                  <td>Double-Train Metro Wave</td>
                  <td>Zig-Zag Metering Hold (150m in Zone Ex)</td>
                  <td className="mono">2.0 min</td>
                </tr>
                <tr>
                  <td>Unticketed Outer Surge</td>
                  <td>Filter tickets 150m back; keep bypass gates LOCKED</td>
                  <td className="mono">1.5 min</td>
                </tr>
                <tr>
                  <td>Opposing Counter-Flow</td>
                  <td>One-Way Concourse Loop</td>
                  <td className="mono">1.5 min</td>
                </tr>
                <tr>
                  <td>Post-Match Metro Back-Pressure</td>
                  <td>Phased Upper-Deck Exit Hold</td>
                  <td className="mono">1.5 min</td>
                </tr>
                <tr>
                  <td>Fallen Spectator Blockage</td>
                  <td>Pre-Position RAMT Medical &amp; Police Team</td>
                  <td className="mono">3.0 min</td>
                </tr>
              </tbody>
            </table>
          </section>

          <div className="manual-note">
            <ShieldCheck size={16} color="var(--color-green)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Training &amp; Offline Scope:</strong> VenueFlow runs 100% offline with zero live CCTV or turnstile hardware attached. Full step-by-step illustrated guide: <code>docs/OPERATOR_MANUAL.md</code>.
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-muted)' }}>
            <AlertTriangle size={14} color="var(--color-amber)" /> Verify emergency actions against local police &amp; NDMA protocols.
          </span>
          <button type="button" className="ops-btn blue" onClick={onClose}>Close Manual</button>
        </div>
      </div>
    </div>
  );
}
