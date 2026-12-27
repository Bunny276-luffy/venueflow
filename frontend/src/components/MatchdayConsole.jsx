import React, { useMemo, useState } from 'react';
import {
  Search,
  Lock,
  Ticket,
  Radio,
  AlertTriangle,
  CheckCircle,
  DoorOpen,
  Users,
  Plus,
  Minus,
  Send,
  FileSpreadsheet,
  FileJson,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import catalogData from '../data/india_stadiums_catalog.json';
import eventsData from '../data/india_stadium_events.json';
import { assessPreMatchRisk, getTicketSplitSum, normalizeTicketSplit } from '../engine/prematch_risk';
import { REGULATORY_CAPS, roundTo50 } from '../engine/simulation';

const SIZE_FILTERS = ['All', 'Mega (65k+)', 'Large (35k–65k)', 'Medium (10k–35k)', 'Small (<10k)'];
const MAX_TICKETS_INPUT = 250000;

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export default function MatchdayConsole({
  stadium,
  onSelectStadium,
  manifest,
  onChangeManifest,
  gateStates,
  onChangeGateState,
  outerEstimates,
  onAdjustOuter,
  radioLog,
  onLogOrder,
  armedTactics = { perimeterFilter: false, phasedHold: false },
  onArmTactic,
  onSendToSimulator,
  hasUnsyncedChanges = false,
}) {
  const [search, setSearch] = useState('');
  const [sizeFilter, setSizeFilter] = useState('All');
  const [customOrder, setCustomOrder] = useState('');
  const [acceptedId, setAcceptedId] = useState(null);
  const [inputNotice, setInputNotice] = useState('');
  const [showRiskDetails, setShowRiskDetails] = useState(false);
  const [directiveDelta, setDirectiveDelta] = useState('');

  const filteredStadiums = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (catalogData.stadiums || []).filter(s => {
      if (sizeFilter !== 'All' && s.tier_size !== sizeFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.city || '').toLowerCase().includes(q) ||
        (s.state || '').toLowerCase().includes(q) ||
        (s.sport_types || []).join(' ').toLowerCase().includes(q)
      );
    });
  }, [search, sizeFilter]);

  const linkedEvents = useMemo(
    () => (eventsData.events || []).filter(e => e.stadium_id === stadium?.stadium_id),
    [stadium?.stadium_id]
  );

  const isExactOsm = Boolean(stadium?.profile_engine_key);
  const seatCap = Math.max(500, Number(stadium?.seating_capacity) || 10000);
  const totalTickets = Math.max(0, Math.min(MAX_TICKETS_INPUT, Math.round(Number(manifest.ticketsSold) || 0)));
  const ticketedAdmitCap = Math.min(totalTickets, seatCap);
  const totalEntered = gateStates.reduce((s, g) => s + Math.max(0, Number(g.scannedTotal) || 0), 0);
  const totalOuterEst = outerEstimates.reduce((s, z) => s + Math.max(0, Number(z.estimate) || 0), 0);
  const openGateGroups = gateStates.filter(g => g.status === 'Open' && g.lanes > 0).length;
  const openLanesTotal = gateStates.reduce((s, g) => s + (g.status === 'Open' ? g.lanes : 0), 0);
  const totalTurnstileRateMin = openLanesTotal * REGULATORY_CAPS.turnstilePaxPerMin;
  const splitSum = getTicketSplitSum(manifest.ticketSplit);

  // Exact parity: pass real `gateStates` array directly — NEVER multiply by mapped_gates_total / 5!
  const risk = useMemo(
    () =>
      assessPreMatchRisk({
        stadium,
        ticketsSold: totalTickets,
        unticketedOuterEstimate: manifest.unticketedOuter,
        ticketSplit: manifest.ticketSplit,
        gateStates,
      }),
    [stadium, totalTickets, manifest, gateStates]
  );

  // Single highest-priority Plain-English Directive Banner
  const primaryDirective = useMemo(() => {
    if (risk.blocked) {
      return {
        id: 'all-gates-closed',
        severity: 'critical',
        cause: `All perimeter gates are CLOSED (0 people/min).`,
        directive: `Open at least ${risk.recommendedMinGates} gate group(s) immediately before exterior arrivals build.`,
      };
    }
    if (manifest.unticketedOuter >= 250) {
      return {
        id: 'unticketed-filter',
        severity: 'critical',
        cause: `~${roundTo50(manifest.unticketedOuter).toLocaleString()} (±50) unticketed fans reported outside perimeter`,
        directive: `Filter tickets 150m back at outer zig-zag barricades. Turnstiles lock at ${ticketedAdmitCap.toLocaleString()} seats — do NOT open bypass gates.`,
      };
    }
    if (totalTickets > seatCap) {
      return {
        id: 'oversold-cap',
        severity: 'critical',
        cause: `Bulk tickets (${totalTickets.toLocaleString()}) exceed certified seating (${seatCap.toLocaleString()})`,
        directive: 'Turnstiles hard-capped at certified seating limit. Notify police command before gate opening.',
      };
    }
    const maxZoneOuter = outerEstimates.reduce((b, z) => (!b || z.estimate > b.estimate ? z : b), null);
    const generalRate = gateStates
      .filter(g => g.tier.includes('General') || g.tier.includes('Student'))
      .reduce((s, g) => s + (g.status === 'Open' ? g.lanes * REGULATORY_CAPS.turnstilePaxPerMin : 0), 0);
    const closedGates = gateStates.filter(g => g.status === 'Closed');
    if (maxZoneOuter && maxZoneOuter.estimate >= 400 && (generalRate === 0 || maxZoneOuter.estimate / Math.max(1, generalRate) >= 3)) {
      const waitLabel = generalRate === 0 ? 'BLOCKED' : `~${Math.round(maxZoneOuter.estimate / generalRate)} min wait`;
      return {
        id: 'outer-wave-overload',
        severity: generalRate === 0 || maxZoneOuter.estimate / Math.max(1, generalRate) >= 15 ? 'critical' : 'warning',
        cause: `${maxZoneOuter.label} (~${roundTo50(maxZoneOuter.estimate).toLocaleString()} ±50) exceeds General QR rate (${generalRate} people/min → ${waitLabel})`,
        directive: closedGates.length > 0
          ? `Hold 150m zig-zag barricade and open ${closedGates[0].name} (2 min steward setup lag).`
          : `Hold 150m zig-zag barricade and reassign idle VIP lanes to General Overflow.`,
      };
    }
    if (risk.estBowlEgressMin > REGULATORY_CAPS.normalBowlEgressMin) {
      return {
        id: 'egress-caution',
        severity: risk.riskScore >= 40 ? 'warning' : 'warning',
        cause: `Estimated vomitory egress (${risk.estBowlEgressMin} min) exceeds SGSA 8-minute benchmark`,
        directive: 'Plan phased post-match upper-deck holds and keep all exit stairs free of obstructions.',
      };
    }
    return {
      id: 'balanced',
      severity: 'safe',
      cause: `Open turnstiles (${totalTurnstileRateMin.toLocaleString()} people/min) handle current outer crowd (~${roundTo50(totalOuterEst).toLocaleString()} ±50)`,
      directive: 'Maintain current staffing. Update turnstile tally and ±50 outer estimates as arrivals continue.',
    };
  }, [risk, manifest.unticketedOuter, totalTickets, seatCap, ticketedAdmitCap, outerEstimates, gateStates, totalTurnstileRateMin, totalOuterEst]);

  const applyEventPreset = (ev) => {
    const isOver = ev.reported_attendance > seatCap;
    onChangeManifest({
      ticketsSold: Math.min(seatCap, ev.reported_attendance),
      unticketedOuter: isOver ? ev.reported_attendance - seatCap : ev.ticket_allocation_type === 'Free_Unreserved_Pass' ? roundTo50(seatCap * 0.25) : 0,
      ticketSplit: ev.ticket_allocation_type === 'Free_Unreserved_Pass'
        ? { general: 68, vipPavilion: 8, studentConcession: 16, accreditedStaff: 8 }
        : { general: 62, vipPavilion: 18, studentConcession: 14, accreditedStaff: 6 },
    });
    onLogOrder('EVENT_LOAD', `Loaded historical ticket benchmark: ${ev.event_name} (${ev.event_date})`);
  };

  const handleApplyDirective = () => {
    const beforeRate = totalTurnstileRateMin;
    const beforeScore = risk.riskScore;
    setAcceptedId(primaryDirective.id);
    if (primaryDirective.id === 'all-gates-closed') {
      const nextGs = gateStates.map(g => ({ ...g, status: 'Open', lanes: Math.max(4, g.lanes) }));
      nextGs.forEach(g => onChangeGateState(g.id, { status: 'Open', lanes: g.lanes }));
      const afterRate = nextGs.reduce((s, g) => s + g.lanes * REGULATORY_CAPS.turnstilePaxPerMin, 0);
      setDirectiveDelta(`Throughput: ${beforeRate} → ${afterRate} people/min`);
      onLogOrder('DIRECTIVE_APPLIED', `Opened closed perimeter gates (${beforeRate} → ${afterRate} people/min)`, primaryDirective.cause);
    } else if (primaryDirective.id === 'outer-wave-overload') {
      const closed = gateStates.find(g => g.status === 'Closed');
      if (closed) {
        const newLanes = Math.max(4, closed.lanes);
        onChangeGateState(closed.id, { status: 'Open', lanes: newLanes, tier: 'General Overflow' });
        const afterRate = beforeRate + newLanes * REGULATORY_CAPS.turnstilePaxPerMin;
        setDirectiveDelta(`Opened ${closed.name}: ${beforeRate} → ${afterRate} people/min`);
        onLogOrder('DIRECTIVE_APPLIED', `Opened ${closed.name} as General Overflow (${beforeRate} → ${afterRate} people/min)`, primaryDirective.cause);
      } else {
        const vip = gateStates.find(g => g.tier.includes('VIP') && g.lanes > 2);
        const gen = gateStates.find(g => g.tier.includes('General'));
        if (vip && gen) {
          onChangeGateState(vip.id, { lanes: vip.lanes - 2 });
          onChangeGateState(gen.id, { lanes: Math.min(14, gen.lanes + 2), tier: 'General Overflow' });
          setDirectiveDelta(`Transferred 2 lanes: ${vip.name} → ${gen.name} (total turnstiles conserved)`);
          onLogOrder('DIRECTIVE_APPLIED', `Transferred 2 idle lanes from ${vip.name} to ${gen.name}`, primaryDirective.cause);
        } else {
          onLogOrder('DIRECTIVE_APPLIED', primaryDirective.directive, primaryDirective.cause);
        }
      }
    } else if (primaryDirective.id === 'unticketed-filter') {
      onArmTactic?.('perimeterFilter', true);
      setDirectiveDelta(`150m outer zig-zag ticket filter ARMED (Risk baseline ${beforeScore}/100)`);
      onLogOrder('DIRECTIVE_APPLIED', 'Activated 150m outer zig-zag ticket filter (armed for Scenario Testing)', primaryDirective.cause);
    } else if (primaryDirective.id === 'oversold-cap') {
      onChangeManifest({ ...manifest, ticketsSold: seatCap });
      setDirectiveDelta(`Tickets capped: ${totalTickets.toLocaleString()} → ${seatCap.toLocaleString()}`);
      onLogOrder('DIRECTIVE_APPLIED', `Clamped ticket manifest to certified seating capacity (${seatCap.toLocaleString()})`, primaryDirective.cause);
    } else if (primaryDirective.id === 'egress-caution') {
      onArmTactic?.('phasedHold', true);
      setDirectiveDelta('Phased upper-deck exit hold ARMED for Scenario Testing');
      onLogOrder('DIRECTIVE_APPLIED', 'Armed phased upper-deck exit hold (synced to Scenario Testing)', primaryDirective.cause);
    } else {
      onLogOrder('DIRECTIVE_APPLIED', primaryDirective.directive, primaryDirective.cause);
    }
  };

  const handleSendRadio = (e) => {
    e.preventDefault();
    const txt = customOrder.trim().slice(0, 240);
    if (!txt) return;
    onLogOrder('RADIO_ORDER', txt, 'Manual operator PA / police radio instruction');
    setCustomOrder('');
  };

  const handleExport = (fmt) => {
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    let content = '';
    let mime = 'text/plain;charset=utf-8;';
    if (fmt === 'json') {
      content = JSON.stringify({
        schemaVersion: '5.0',
        workspace: 'Gate Operations (Offline)',
        exportedAt: new Date().toISOString(),
        stadium: {
          stadium_id: stadium.stadium_id,
          name: stadium.name,
          city: stadium.city,
          state: stadium.state,
          osm_id: stadium.osm_id,
          seating_capacity: stadium.seating_capacity,
          topology: isExactOsm ? 'Exact OSM Gate Layout' : 'Estimated Layout',
        },
        manifest,
        totalEnteredTurnstiles: totalEntered,
        roundedOuterEstimateTotal: totalOuterEst,
        openGates: openGateGroups,
        openLanesTotal,
        turnstileRatePeoplePerMin: totalTurnstileRateMin,
        gates: gateStates,
        outerApproaches: outerEstimates,
        riskAssessment: risk,
        safetyOfficerLog: radioLog,
      }, null, 2);
      mime = 'application/json;charset=utf-8;';
    } else {
      const headers = ['ID', 'Timestamp', 'Category', 'Order / Action', 'Detail'];
      const rows = radioLog.map(r => [r.id, r.timestamp, r.category, r.summary, r.detail || '']);
      content = [headers, ...rows].map(row => row.map(escapeCsvCell).join(',')).join('\n');
      mime = 'text/csv;charset=utf-8;';
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `venueflow-gate-ops-log-${ts}.${fmt}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleBulkTicketsChange = (raw) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const clamped = Math.max(0, Math.min(MAX_TICKETS_INPUT, Math.round(val)));
    onChangeManifest({ ...manifest, ticketsSold: clamped });
    if (clamped > seatCap) {
      setInputNotice(`Tickets sold (${clamped.toLocaleString()}) exceed seating (${seatCap.toLocaleString()}). Entry capped at ${seatCap.toLocaleString()}.`);
    } else {
      setInputNotice('');
    }
  };

  const handleScannedChange = (gateId, rawVal) => {
    const v = Math.max(0, Math.round(Number(rawVal) || 0));
    const otherSum = gateStates.filter(g => g.id !== gateId).reduce((s, g) => s + Math.max(0, Number(g.scannedTotal) || 0), 0);
    const maxAllowed = Math.max(0, ticketedAdmitCap - otherSum);
    const clamped = Math.min(v, maxAllowed);
    onChangeGateState(gateId, { scannedTotal: clamped });
    if (v > maxAllowed) {
      setInputNotice(`Turnstile tally capped at ${ticketedAdmitCap.toLocaleString()} ticketed seats sold.`);
    } else {
      setInputNotice('');
    }
  };

  // Allow typing raw percentages without jumping sibling fields mid-keystroke!
  const updateTierRaw = (key, raw) => {
    const n = Math.max(0, Math.min(100, Math.round(Number(raw) || 0)));
    onChangeManifest({
      ...manifest,
      ticketSplit: { ...manifest.ticketSplit, [key]: n },
    });
  };

  const nearestTransit = stadium?.transit_proximity?.nearest_station || 'Unmapped';

  return (
    <div className="console-shell" aria-label="Gate Operations Control Console">
      {/* Clean 4-Card KPI Strip */}
      <section className="kpi-strip-4">
        <div className="kpi-card accent-blue">
          <div className="kpi-top">
            <span className="kpi-label">Ticketed Inside (Tallied)</span>
            <Users size={15} color="var(--color-blue)" />
          </div>
          <div className="kpi-value-row">
            <span className="kpi-value">{totalEntered.toLocaleString()}</span>
            <span className="kpi-unit">{`/ ${ticketedAdmitCap.toLocaleString()} cap`}</span>
          </div>
          <div className="meter-track">
            <div className="meter-fill" style={{ width: `${Math.min(100, Math.round((totalEntered / Math.max(1, ticketedAdmitCap)) * 100))}%`, background: 'var(--color-blue)' }} />
          </div>
          <div className="kpi-foot">
            <span>Hard-capped at seats sold</span>
            <span>Wired QR tally</span>
          </div>
        </div>

        <div className={`kpi-card ${totalOuterEst >= 1000 ? 'accent-amber' : 'accent-green'}`}>
          <div className="kpi-top">
            <span className="kpi-label">Outer Approach Est. (±50)</span>
            <span className="kpi-badge neutral">Police Est.</span>
          </div>
          <div className="kpi-value-row">
            <span className="kpi-value">{`~${roundTo50(totalOuterEst).toLocaleString()}`}</span>
            <span className="kpi-unit">±50 people</span>
          </div>
          <div className="kpi-foot" style={{ marginTop: 2 }}>
            <span>Rounded to nearest 50</span>
            <span>{`Unticketed: ~${roundTo50(manifest.unticketedOuter).toLocaleString()}`}</span>
          </div>
        </div>

        <div className={`kpi-card accent-${risk.riskTier.key === 'critical' ? 'red' : risk.riskTier.key === 'surge' ? 'orange' : risk.riskTier.key === 'elevated' ? 'amber' : 'green'}`}>
          <div className="kpi-top">
            <span className="kpi-label">SGSA / NDMA Risk Score</span>
            <span className={`kpi-badge ${risk.riskTier.key}`}>{`${risk.riskScore}/100`}</span>
          </div>
          <div className="kpi-value-row">
            <span className="kpi-value" style={{ fontSize: 18, color: risk.riskTier.color }}>
              {risk.riskTier.label.split(' — ')[0]}
            </span>
          </div>
          <div className="kpi-foot" style={{ marginTop: 2 }}>
            <span>{`Egress est: ${risk.estBowlEgressMin} min`}</span>
            <span>{`Peak wait: ${risk.blocked ? 'BLOCKED' : `${risk.estPeakQueueWaitMin} min`}`}</span>
          </div>
        </div>

        <div className={`kpi-card accent-${risk.blocked ? 'red' : 'green'}`}>
          <div className="kpi-top">
            <span className="kpi-label">Turnstile Processing Rate</span>
            <DoorOpen size={15} color={risk.blocked ? 'var(--color-red)' : 'var(--color-green)'} />
          </div>
          <div className="kpi-value-row">
            <span className="kpi-value" style={{ color: risk.blocked ? 'var(--color-red)' : 'var(--text-primary)' }}>
              {risk.blocked ? '0' : totalTurnstileRateMin.toLocaleString()}
            </span>
            <span className="kpi-unit">{risk.blocked ? 'BLOCKED' : 'people/min'}</span>
          </div>
          <div className="kpi-foot" style={{ marginTop: 2 }}>
            <span>{`${openGateGroups}/${gateStates.length} groups (${openLanesTotal} lanes)`}</span>
            <span>660/hr per lane</span>
          </div>
        </div>
      </section>

      {/* Single Primary Plain-English Action Directive Banner */}
      <div className={`directive-banner ${primaryDirective.severity}`} role="status">
        {primaryDirective.severity === 'safe' ? (
          <CheckCircle size={18} color="var(--color-green)" style={{ flexShrink: 0 }} />
        ) : (
          <AlertTriangle size={18} color={primaryDirective.severity === 'critical' ? 'var(--color-red)' : 'var(--color-amber)'} style={{ flexShrink: 0 }} />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="directive-title">{`CAUSE: ${primaryDirective.cause}`}</div>
          <div className="directive-sub">
            {`ACTION: ${primaryDirective.directive}`}
            {armedTactics.perimeterFilter ? ' [150m Ticket Filter ARMED]' : ''}
            {armedTactics.phasedHold ? ' [Phased Deck Hold ARMED]' : ''}
            {directiveDelta ? ` — ${directiveDelta}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          {primaryDirective.severity !== 'safe' && (
            <button
              type="button"
              className={`ops-btn sm ${acceptedId === primaryDirective.id ? 'green' : ''}`}
              onClick={handleApplyDirective}
            >
              {acceptedId === primaryDirective.id ? 'Applied & Logged' : 'Apply & Log Action'}
            </button>
          )}
          <button type="button" className="ops-btn blue sm" onClick={onSendToSimulator}>
            {hasUnsyncedChanges ? 'Sync & Test Scenario' : 'Open Scenario Testing'}
            <ArrowRight size={13} />
          </button>
        </div>
      </div>

      {inputNotice && (
        <div className="validation-warn" role="alert">{inputNotice}</div>
      )}

      {/* Spacious 2-Column Operational Workspace */}
      <div className="console-2col">
        {/* Left Column: Venue & Immutable Geo + Bulk Ticket Manifest + SGSA Breakdown */}
        <div className="col-stack">
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <Lock size={14} color="var(--color-blue)" />
                <span className="panel-title">Stadium &amp; Fixed Geography</span>
              </div>
              <span className={`kpi-badge ${isExactOsm ? 'safe' : 'elevated'}`}>
                {isExactOsm ? 'Exact OSM' : 'Capacity-Scaled Layout'}
              </span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div className="search-input-wrap">
                <Search size={14} color="var(--text-dim)" />
                <input
                  type="text"
                  className="ops-input search-input"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search 260 real Indian stadiums..."
                  aria-label="Search Indian stadiums"
                />
              </div>
              <div className="chip-filter-row">
                {SIZE_FILTERS.map(sz => (
                  <button
                    type="button"
                    key={sz}
                    className={`filter-chip ${sizeFilter === sz ? 'active' : ''}`}
                    onClick={() => setSizeFilter(sz)}
                  >
                    {sz.split(' ')[0]}
                  </button>
                ))}
              </div>
              <select
                aria-label="Select stadium"
                className="ops-select"
                value={stadium?.stadium_id || ''}
                onChange={e => {
                  const found = catalogData.stadiums.find(s => s.stadium_id === e.target.value);
                  if (found) onSelectStadium(found);
                }}
              >
                {filteredStadiums.slice(0, 120).map(s => (
                  <option key={s.stadium_id} value={s.stadium_id}>
                    {`${s.name} (${s.city} · ${Number(s.seating_capacity).toLocaleString()})`}
                  </option>
                ))}
              </select>

              <div className="geo-spec-list">
                <div className="geo-spec-row">
                  <span className="geo-spec-label">Layout Precision</span>
                  <span className="geo-spec-value">{isExactOsm ? 'Exact OSM Gate Layout' : 'Capacity-Scaled Layout'}</span>
                </div>
                <div className="geo-spec-row">
                  <span className="geo-spec-label">Seating / Safe Cap</span>
                  <span className="geo-spec-value">{`${Number(stadium?.seating_capacity || 0).toLocaleString()} / ${Number(stadium?.safe_operational_capacity || 0).toLocaleString()}`}</span>
                </div>
                <div className="geo-spec-row">
                  <span className="geo-spec-label">Mapped Gates / OSM ID</span>
                  <span className="geo-spec-value">{`${stadium?.mapped_gates_total ?? 'Unmapped'} · ${stadium?.osm_id || 'N/A'}`}</span>
                </div>
                <div className="geo-spec-row">
                  <span className="geo-spec-label">Footprint Area</span>
                  <span className="geo-spec-value">{stadium?.polygon_area_m2 ? `${Math.round(stadium.polygon_area_m2).toLocaleString()} m²` : 'Unmapped'}</span>
                </div>
                <div className="geo-spec-row">
                  <span className="geo-spec-label">Nearest Transit</span>
                  <span className="geo-spec-value">{nearestTransit}</span>
                </div>
              </div>
              <div className="formula-note">
                {`${stadium?.city}, ${stadium?.state}. ${stadium?.transit_proximity?.note || ''}`}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <Ticket size={14} color="var(--color-blue)" />
                <span className="panel-title">Bulk Ticket Manifest</span>
              </div>
              <span className={`kpi-badge ${splitSum === 100 ? 'safe' : 'elevated'}`}>
                {`Split: ${splitSum}%`}
              </span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {linkedEvents.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span className="field-label" style={{ marginBottom: 0 }}>Historical Reference Events</span>
                  {linkedEvents.map(ev => (
                    <button
                      type="button"
                      key={ev.event_id}
                      onClick={() => applyEventPreset(ev)}
                      className="anomaly-btn"
                      title={ev.crowd_control_lesson}
                    >
                      <span className="anomaly-btn-main">{ev.event_name}</span>
                      <span className={`kpi-badge ${ev.record_type === 'crowd_incident' ? 'critical' : 'safe'}`}>
                        {ev.record_type === 'crowd_incident' ? 'Incident' : 'Load'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label htmlFor="bulk-tickets" className="field-label">
                  {`Total Tickets / Passes Sold (Formatted: ${totalTickets.toLocaleString()})`}
                </label>
                <input
                  id="bulk-tickets"
                  type="number"
                  className="ops-input mono"
                  min={0}
                  max={MAX_TICKETS_INPUT}
                  value={manifest.ticketsSold}
                  onChange={e => handleBulkTicketsChange(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="unticketed-outer" className="field-label">
                  Estimated Unticketed Crowd Outside (Rounded to nearest 50)
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="unticketed-outer"
                    type="number"
                    className="ops-input mono"
                    min={0}
                    step={50}
                    value={manifest.unticketedOuter}
                    onBlur={e => onChangeManifest({ ...manifest, unticketedOuter: roundTo50(e.target.value) })}
                    onChange={e => onChangeManifest({ ...manifest, unticketedOuter: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                  />
                  <button type="button" className="ops-btn sm amber" onClick={() => onChangeManifest({ ...manifest, unticketedOuter: roundTo50(manifest.unticketedOuter + 500) })}>+500</button>
                  <button type="button" className="ops-btn sm" onClick={() => onChangeManifest({ ...manifest, unticketedOuter: Math.max(0, roundTo50(manifest.unticketedOuter - 500)) })}>-500</button>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                  <span className="field-label" style={{ marginBottom: 0 }}>Ticket-Tier Share (%)</span>
                  {splitSum !== 100 && (
                    <button
                      type="button"
                      className="ops-btn sm amber"
                      onClick={() => onChangeManifest({ ...manifest, ticketSplit: normalizeTicketSplit(manifest.ticketSplit) })}
                    >
                      Normalize to 100%
                    </button>
                  )}
                </div>
                <div className="tier-grid">
                  {[
                    { key: 'general', label: 'General' },
                    { key: 'vipPavilion', label: 'VIP / Pavilion' },
                    { key: 'studentConcession', label: 'Student' },
                    { key: 'accreditedStaff', label: 'Staff / Pass' },
                  ].map(t => (
                    <div key={t.key} className="geo-spec-row">
                      <span className="geo-spec-label">{t.label}</span>
                      <input
                        type="number"
                        aria-label={`${t.label} ticket share %`}
                        className="ops-input mono"
                        style={{ width: 62, padding: '3px 6px', textAlign: 'right' }}
                        min={0}
                        max={100}
                        value={manifest.ticketSplit[t.key]}
                        onChange={e => updateTierRaw(t.key, e.target.value)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="panel">
            <button
              type="button"
              className="accordion-toggle"
              style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}
              aria-expanded={showRiskDetails}
              onClick={() => setShowRiskDetails(prev => !prev)}
            >
              <span>{`View SGSA / NDMA Breakdown (${risk.reasons.length} notes)`}</span>
              {showRiskDetails ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
            {showRiskDetails && (
              <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--border-hairline)' }}>
                {risk.reasons.map((r, i) => (
                  <div key={i} className="risk-reason-row">
                    <AlertTriangle size={14} color={risk.riskTier.color} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{r}</span>
                  </div>
                ))}
                <div className="formula-note">
                  Deterministic UK SGSA Green Guide &amp; India NDMA equations (exact open lanes: {openLanesTotal} × 11 = {totalTurnstileRateMin.toLocaleString()} people/min).
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: ±50 Outer Crowd Steppers + Gate Overrides + Police Radio Log */}
        <div className="col-stack">
          <div className="panel">
            <div className="panel-header">
              <span className="panel-title">Outer Crowd Estimates (Rounded to ±50)</span>
              <span className="kpi-badge neutral">Ground Police</span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {outerEstimates.map(z => (
                <div key={z.id} className="outer-stepper-card" style={{ padding: '8px 10px' }}>
                  <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--text-primary)', marginBottom: 6 }}>{z.label}</div>
                  <div className="compact-stepper-row">
                    {[-500, -50].map(delta => (
                      <button
                        type="button"
                        key={delta}
                        className="ops-btn sm"
                        onClick={() => onAdjustOuter(z.id, delta)}
                        aria-label={`${z.label} ${delta}`}
                      >
                        {delta}
                      </button>
                    ))}
                    <span className="compact-stepper-val" style={{ color: z.estimate >= 1200 ? 'var(--color-red)' : z.estimate >= 600 ? 'var(--color-amber)' : 'var(--color-green)' }}>
                      {`~${roundTo50(z.estimate).toLocaleString()} (±50)`}
                    </span>
                    {[50, 500].map(delta => (
                      <button
                        type="button"
                        key={delta}
                        className="ops-btn sm amber"
                        onClick={() => onAdjustOuter(z.id, delta)}
                        aria-label={`${z.label} +${delta}`}
                      >
                        {`+${delta}`}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <span className="panel-title">Wired Turnstile Tally &amp; Manual Gate Control</span>
              <span className="kpi-badge safe">Synced to Scenarios</span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {gateStates.map(g => (
                <div key={g.id} className={`gate-override-row ${g.status === 'Closed' ? 'closed' : ''}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div>
                      <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>{g.name}</strong>
                      <span className="mono" style={{ marginLeft: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                        {`${g.status === 'Open' ? g.lanes * REGULATORY_CAPS.turnstilePaxPerMin : 0} people/min`}
                      </span>
                    </div>
                    <span className={`kpi-badge ${g.status === 'Open' && g.lanes > 0 ? 'safe' : 'critical'}`}>
                      {g.status === 'Open' && g.lanes > 0 ? 'Open' : 'Closed'}
                    </span>
                  </div>

                  <div className="gate-override-controls">
                    <label className="mini-input-label">
                      <span>Tallied In:</span>
                      <input
                        type="number"
                        className="ops-input mono"
                        style={{ width: 88, padding: '4px 7px' }}
                        min={0}
                        max={ticketedAdmitCap}
                        step={50}
                        value={g.scannedTotal}
                        onChange={e => handleScannedChange(g.id, e.target.value)}
                      />
                    </label>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <button type="button" className="ops-btn sm" aria-label={`Close lane ${g.name}`} onClick={() => onChangeGateState(g.id, { lanes: Math.max(0, g.lanes - 1) })}>
                        <Minus size={12} />
                      </button>
                      <span className="mono" style={{ fontSize: 12, fontWeight: 700, minWidth: 42, textAlign: 'center' }}>{`${g.lanes}L`}</span>
                      <button type="button" className="ops-btn sm green" aria-label={`Open lane ${g.name}`} onClick={() => onChangeGateState(g.id, { lanes: Math.min(14, g.lanes + 1), status: 'Open' })}>
                        <Plus size={12} />
                      </button>
                    </div>

                    <select
                      aria-label={`Ticket tier for ${g.name}`}
                      className="ops-select"
                      style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                      value={g.tier}
                      onChange={e => onChangeGateState(g.id, { tier: e.target.value })}
                    >
                      <option>General</option>
                      <option>General Overflow</option>
                      <option>Student / General</option>
                      <option>VIP / Pavilion</option>
                      <option>Accredited Staff</option>
                    </select>

                    <button
                      type="button"
                      className={`ops-btn sm ${g.status === 'Open' ? 'red' : 'green'}`}
                      onClick={() => onChangeGateState(g.id, { status: g.status === 'Open' ? 'Closed' : 'Open' })}
                    >
                      {g.status === 'Open' ? 'Lock Gate' : 'Open Gate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div className="panel-title-group">
                <Radio size={14} color="var(--color-blue)" />
                <span className="panel-title">Police Radio / PA Override Log</span>
              </div>
              <span className="kpi-badge neutral">{`${radioLog.length} Entries`}</span>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <form onSubmit={handleSendRadio} style={{ display: 'flex', gap: 7 }}>
                <input
                  type="text"
                  maxLength={240}
                  className="ops-input"
                  value={customOrder}
                  onChange={e => setCustomOrder(e.target.value)}
                  placeholder="Type PA or police order (e.g., Filter tickets at Gate 1)..."
                  aria-label="Custom police radio or PA instruction"
                />
                <button type="submit" className="ops-btn blue sm" style={{ flexShrink: 0 }}>
                  <Send size={12} /> Log Order
                </button>
              </form>

              <div className="export-row">
                <button type="button" className="ops-btn" onClick={() => handleExport('csv')}>
                  <FileSpreadsheet size={14} color="var(--color-green)" /> Export CSV
                </button>
                <button type="button" className="ops-btn" onClick={() => handleExport('json')}>
                  <FileJson size={14} color="var(--color-amber)" /> Export JSON
                </button>
              </div>

              <div className="audit-mini-log scroll-region" style={{ maxHeight: 230, overflowY: 'auto' }}>
                {[...radioLog].reverse().map(r => (
                  <div key={r.id} style={{ padding: '6px 4px', borderBottom: '1px solid var(--border-hairline)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontFamily: 'var(--font-mono)' }}>
                      <span style={{ color: 'var(--color-blue)', fontWeight: 700 }}>{r.category}</span>
                      <span style={{ color: 'var(--text-dim)' }}>{new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-primary)', marginTop: 2 }}>{r.summary}</div>
                    {r.detail && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.detail}</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
