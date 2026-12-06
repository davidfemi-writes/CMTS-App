import React, { useMemo, useState } from 'react';
import { Search, Sparkles } from 'lucide-react';
import { AuditActor, createTrial, recordAuditLog, updateTrial } from '../lib/ctmsService';
import { downloadCsv, downloadJson, downloadMultiSectionCsv } from '../lib/csvExport';
import { seedSamplePortfolio } from '../lib/seedSamplePortfolio';
import {
  AdverseEvent,
  ClinicalSite,
  MemberRole,
  MonitoringReport,
  ProtocolDeviation,
  SCHEMA_LIMITS,
  Trial,
  TrialPhase,
  TrialStatus,
  Workspace,
} from '../types/ctms';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';
import { StatusText } from './StatusText';

interface PortfolioViewProps {
  workspace: Workspace;
  uid: string;
  actor: AuditActor;
  userRole: MemberRole;
  trials: Trial[];
  sites: ClinicalSite[];
  adverseEvents: AdverseEvent[];
  deviations: ProtocolDeviation[];
  monitoringReports: MonitoringReport[];
  loading: boolean;
  selectedTrialId: string;
  onSelectTrialId: (id: string) => void;
  onNavigateSites: (trialId: string) => void;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const PHASES: TrialPhase[] = ['Phase I', 'Phase II', 'Phase III', 'Phase IV'];
const TRIAL_STATUSES: TrialStatus[] = ['Planning', 'Recruiting', 'Active', 'On Hold', 'Closed'];

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  workspace,
  uid,
  actor,
  userRole,
  trials,
  sites,
  adverseEvents,
  deviations,
  monitoringReports,
  loading,
  selectedTrialId,
  onSelectTrialId,
  onNavigateSites,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TrialStatus>('ALL');
  const [editingTrial, setEditingTrial] = useState<Trial | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Create form state
  const [protocolCode, setProtocolCode] = useState('');
  const [title, setTitle] = useState('');
  const [therapeuticArea, setTherapeuticArea] = useState('Oncology');
  const [phase, setPhase] = useState<TrialPhase>('Phase III');
  const [status, setStatus] = useState<TrialStatus>('Planning');
  const [targetEnrollment, setTargetEnrollment] = useState('120');
  const [sponsorLead, setSponsorLead] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Edit form state
  const [editTitle, setEditTitle] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editPhase, setEditPhase] = useState<TrialPhase>('Phase III');
  const [editStatus, setEditStatus] = useState<TrialStatus>('Active');
  const [editTarget, setEditTarget] = useState('100');
  const [editLead, setEditLead] = useState('');
  const [editStartDate, setEditStartDate] = useState('');

  const scopedTrials = useMemo(() => {
    if (selectedTrialId === 'ALL') return trials;
    return trials.filter((t) => t.id === selectedTrialId);
  }, [trials, selectedTrialId]);

  const filteredTrials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTrials.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.protocolCode.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.therapeuticArea.toLowerCase().includes(q) ||
        t.sponsorLead.toLowerCase().includes(q)
      );
    });
  }, [scopedTrials, searchQuery, statusFilter]);

  const kpis = useMemo(() => {
    const activeCount = scopedTrials.filter(
      (t) => t.status === 'Active' || t.status === 'Recruiting'
    ).length;
    const totalTarget = scopedTrials.reduce((sum, t) => sum + t.targetEnrollment, 0);
    const totalEnrolled = scopedTrials.reduce((sum, t) => sum + t.enrolledCount, 0);
    const activeIds = new Set(scopedTrials.map((t) => t.id));

    const openSaes = adverseEvents.filter(
      (ae) =>
        (selectedTrialId === 'ALL' || activeIds.has(ae.trialId)) &&
        ae.seriousness === 'SAE' &&
        ae.reviewStatus !== 'Resolved'
    ).length;
    const openDeviations = deviations.filter(
      (d) =>
        (selectedTrialId === 'ALL' || activeIds.has(d.trialId)) &&
        d.status !== 'Closed'
    ).length;
    const pendingMvr = monitoringReports.filter(
      (m) =>
        (selectedTrialId === 'ALL' || activeIds.has(m.trialId)) &&
        m.status !== 'Signed Off'
    ).length;

    const pct = totalTarget > 0 ? Math.round((totalEnrolled / totalTarget) * 100) : 0;

    return {
      activeCount,
      totalTrials: scopedTrials.length,
      totalEnrolled,
      totalTarget,
      pct,
      openSafety: openSaes + openDeviations,
      openSaes,
      openDeviations,
      pendingMvr,
    };
  }, [scopedTrials, adverseEvents, deviations, monitoringReports, selectedTrialId]);

  const siteCountsByTrial = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sites) {
      map.set(s.trialId, (map.get(s.trialId) || 0) + 1);
    }
    return map;
  }, [sites]);

  const handleLoadSample = async () => {
    if (workspace.seeded || seeding) return;
    setSeeding(true);
    try {
      await seedSamplePortfolio(workspace.id, uid);
      onToast('success', 'Sample multi-center trial portfolio loaded.');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Failed to load sample portfolio.');
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!protocolCode.trim() || !title.trim() || !sponsorLead.trim()) {
      onToast('error', 'Protocol code, title, and sponsor lead are required.');
      return;
    }
    setSubmitting(true);
    try {
      const id = await createTrial(workspace.id, uid, {
        protocolCode,
        title,
        therapeuticArea,
        phase,
        status,
        targetEnrollment: Number(targetEnrollment) || 100,
        sponsorLead,
        startDate,
      });
      await recordAuditLog(workspace.id, actor, {
        module: 'Portfolio & Studies',
        action: 'CREATE',
        entityType: 'Trial',
        entityId: id,
        summary: `Registered study protocol ${protocolCode.toUpperCase()} (${phase}, target ${Number(targetEnrollment) || 100} subjects).`,
      });
      onToast('success', `Protocol ${protocolCode.toUpperCase()} created.`);
      setProtocolCode('');
      setTitle('');
      setSponsorLead('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to create protocol.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditDrawer = (t: Trial) => {
    setEditingTrial(t);
    setEditTitle(t.title);
    setEditArea(t.therapeuticArea);
    setEditPhase(t.phase);
    setEditStatus(t.status);
    setEditTarget(String(t.targetEnrollment));
    setEditLead(t.sponsorLead);
    setEditStartDate(t.startDate);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrial) return;
    setSubmitting(true);
    try {
      await updateTrial(workspace.id, editingTrial.id, {
        title: editTitle,
        therapeuticArea: editArea,
        phase: editPhase,
        status: editStatus,
        targetEnrollment: Number(editTarget) || editingTrial.targetEnrollment,
        sponsorLead: editLead,
        startDate: editStartDate,
      });
      await recordAuditLog(workspace.id, actor, {
        module: 'Portfolio & Studies',
        action: editStatus === 'Closed' ? 'CLOSE' : 'UPDATE',
        entityType: 'Trial',
        entityId: editingTrial.id,
        summary: `Updated study protocol ${editingTrial.protocolCode} (${editStatus}, target ${Number(editTarget) || editingTrial.targetEnrollment}).`,
      });
      onToast('success', `${editingTrial.protocolCode} updated.`);
      setEditingTrial(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update protocol.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'meridian-trial-portfolio.csv',
      ['Protocol', 'Title', 'Therapeutic Area', 'Phase', 'Status', 'Sites', 'Enrolled', 'Target', 'Sponsor Lead', 'Start Date'],
      filteredTrials.map((t) => [
        t.protocolCode,
        t.title,
        t.therapeuticArea,
        t.phase,
        t.status,
        siteCountsByTrial.get(t.id) || 0,
        t.enrolledCount,
        t.targetEnrollment,
        t.sponsorLead,
        t.startDate,
      ])
    );
  };

  const handleExportJson = () => {
    downloadJson('meridian-trial-portfolio.json', {
      exportedAt: new Date().toISOString(),
      workspaceName: workspace.name,
      kpis,
      trials: filteredTrials.map((t) => ({
        protocolCode: t.protocolCode,
        title: t.title,
        therapeuticArea: t.therapeuticArea,
        phase: t.phase,
        status: t.status,
        sitesCount: siteCountsByTrial.get(t.id) || 0,
        enrolledCount: t.enrolledCount,
        targetEnrollment: t.targetEnrollment,
        sponsorLead: t.sponsorLead,
        startDate: t.startDate,
      })),
    });
  };

  const handleExportFullBundle = () => {
    const trialCodeById = new Map(trials.map((t) => [t.id, t.protocolCode]));
    downloadMultiSectionCsv('meridian-full-portfolio-dossier.csv', [
      {
        title: 'Trial Portfolio',
        headers: ['Protocol', 'Title', 'Area', 'Phase', 'Status', 'Enrolled', 'Target', 'Sponsor Lead', 'Start Date'],
        rows: filteredTrials.map((t) => [
          t.protocolCode,
          t.title,
          t.therapeuticArea,
          t.phase,
          t.status,
          t.enrolledCount,
          t.targetEnrollment,
          t.sponsorLead,
          t.startDate,
        ]),
      },
      {
        title: 'Investigative Sites',
        headers: ['Site #', 'Protocol', 'Institution', 'Location', 'PI', 'IRB Status', 'Site Status', 'Enrolled', 'Target'],
        rows: sites.map((s) => [
          s.siteNumber,
          trialCodeById.get(s.trialId) || s.trialId,
          s.institutionName,
          s.cityCountry,
          s.principalInvestigator,
          s.irbStatus,
          s.status,
          s.enrolledCount,
          s.targetEnrollment,
        ]),
      },
      {
        title: 'Adverse Events (AE/SAE)',
        headers: ['Subject', 'Site #', 'Protocol', 'Term', 'Seriousness', 'CTCAE', 'Causality', 'Review Status', 'Onset'],
        rows: adverseEvents.map((ae) => [
          ae.subjectCode,
          ae.siteNumber,
          trialCodeById.get(ae.trialId) || ae.trialId,
          ae.term,
          ae.seriousness,
          ae.ctcaeGrade,
          ae.causality,
          ae.reviewStatus,
          ae.onsetDate,
        ]),
      },
      {
        title: 'Protocol Deviations',
        headers: ['Subject', 'Site #', 'Protocol', 'Category', 'Severity', 'Status', 'Detected', 'CAPA Notes'],
        rows: deviations.map((d) => [
          d.subjectCode,
          d.siteNumber,
          trialCodeById.get(d.trialId) || d.trialId,
          d.category,
          d.severity,
          d.status,
          d.detectedDate,
          d.capaNotes,
        ]),
      },
      {
        title: 'Monitoring Reports',
        headers: ['Site #', 'Protocol', 'Visit Type', 'CRA Monitor', 'Visit Date', 'Open Findings', 'Status'],
        rows: monitoringReports.map((m) => [
          m.siteNumber,
          trialCodeById.get(m.trialId) || m.trialId,
          m.visitType,
          m.craName,
          m.visitDate,
          m.openFindings,
          m.status,
        ]),
      },
    ]);
  };

  const isClosedLocked = editingTrial?.status === 'Closed' && userRole !== 'sponsor_lead';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Clinical Trial Portfolio
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Sponsor-wide study protocols, accrual progress, and operational readiness.
          </p>
        </div>
        {!workspace.seeded && trials.length === 0 && !loading && (
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{seeding ? 'Loading Sample Data...' : 'Load Sample Clinical Portfolio'}</span>
          </button>
        )}
      </div>

      {/* 4-column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Active &amp; Recruiting Trials</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1.5">
            {kpis.activeCount}{' '}
            <span className="text-xs font-normal text-slate-500">/ {kpis.totalTrials} total</span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Enrolled / Target Subjects</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1.5">
            {kpis.totalEnrolled}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {kpis.totalTarget} ({kpis.pct}%)
            </span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Open SAEs &amp; Deviations</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1.5">
            {kpis.openSafety}{' '}
            <span className="text-xs font-normal text-slate-500">
              ({kpis.openSaes} SAE · {kpis.openDeviations} Dev)
            </span>
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Pending Monitoring Reports</p>
          <p className="font-mono-tabular text-2xl font-semibold text-slate-900 mt-1.5">
            {kpis.pendingMvr}{' '}
            <span className="text-xs font-normal text-slate-500">awaiting sign-off</span>
          </p>
        </div>
      </section>

      {/* Filter Toolbar & High-Density Table */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(['ALL', ...TRIAL_STATUSES] as const).map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All Studies' : st}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search protocol, title, lead..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              />
            </div>
            <ExportMenu
              moduleName="Portfolio & Studies"
              onExportCsv={handleExportCsv}
              onExportJson={handleExportJson}
              onExportFullBundle={handleExportFullBundle}
              fullBundleLabel="Full Portfolio Dossier (CSV)"
              disabled={filteredTrials.length === 0}
            />
          </div>
        </div>

        {loading ? (
          <div className="divide-y divide-slate-100">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-11 px-4 flex items-center gap-4 animate-pulse">
                <div className="h-3 w-24 bg-slate-200 rounded" />
                <div className="h-3 flex-1 bg-slate-100 rounded" />
                <div className="h-3 w-20 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : trials.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-base font-semibold text-slate-900">No clinical trials in workspace</h3>
            <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
              Create your first study protocol to begin onboarding investigative sites, or load the sample multi-center oncology and cardiology portfolio.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenCreate}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
              >
                Create First Protocol
              </button>
              {!workspace.seeded && (
                <button
                  type="button"
                  onClick={handleLoadSample}
                  disabled={seeding}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors"
                >
                  {seeding ? 'Loading...' : 'Load Sample Portfolio'}
                </button>
              )}
            </div>
          </div>
        ) : filteredTrials.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">No trials match your current filters</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                onSelectTrialId('ALL');
              }}
              className="mt-3 text-xs font-medium text-blue-700 hover:underline"
            >
              Reset study filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Protocol</th>
                  <th className="py-2.5 px-4">Study Title &amp; Area</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Phase</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Sites</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Accrual</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Sponsor Lead</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Start Date</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTrials.map((t) => {
                  const sitesCount = siteCountsByTrial.get(t.id) || 0;
                  const pct = t.targetEnrollment > 0 ? Math.min(100, Math.round((t.enrolledCount / t.targetEnrollment) * 100)) : 0;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectTrialId(selectedTrialId === t.id ? 'ALL' : t.id)}
                          className="hover:text-blue-700 hover:underline text-left"
                        >
                          {t.protocolCode}
                        </button>
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <p className="text-slate-900 font-medium line-clamp-1">{t.title}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{t.therapeuticArea}</p>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                        {t.phase}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText value={t.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                        {sitesCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                        {t.enrolledCount} / {t.targetEnrollment}{' '}
                        <span className="text-slate-400">({pct}%)</span>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{t.sponsorLead}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                        {t.startDate}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onNavigateSites(t.id)}
                            className="text-xs font-medium text-blue-700 hover:underline"
                          >
                            Sites
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditDrawer(t)}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create Trial Drawer */}
      <SlideOverDrawer
        open={createOpen}
        onClose={onCloseCreate}
        title="Create New Clinical Trial"
        subtitle="Study Protocol Registration"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Protocol Code
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.PROTOCOL_CODE_MAX}
                value={protocolCode}
                onChange={(e) => setProtocolCode(e.target.value.toUpperCase())}
                placeholder="MRD-ONC-302"
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Therapeutic Area
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.THERAPEUTIC_AREA_MAX}
                value={therapeuticArea}
                onChange={(e) => setTherapeuticArea(e.target.value)}
                placeholder="Oncology"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Official Protocol Title
            </label>
            <textarea
              required
              rows={2}
              maxLength={SCHEMA_LIMITS.TRIAL_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Randomized Phase III Multicenter Study of..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phase</label>
              <select
                value={phase}
                onChange={(e) => setPhase(e.target.value as TrialPhase)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {PHASES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TrialStatus)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {TRIAL_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Target Enrollment
              </label>
              <input
                type="number"
                required
                min={1}
                max={100000}
                value={targetEnrollment}
                onChange={(e) => setTargetEnrollment(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Study Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Sponsor Medical / Operations Lead
            </label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
              value={sponsorLead}
              onChange={(e) => setSponsorLead(e.target.value)}
              placeholder="Dr. Elena Vance"
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onCloseCreate}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Create Protocol'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit Trial Drawer */}
      <SlideOverDrawer
        open={Boolean(editingTrial)}
        onClose={() => setEditingTrial(null)}
        title={editingTrial ? `Manage ${editingTrial.protocolCode}` : 'Edit Trial'}
        subtitle={editingTrial ? `${editingTrial.phase} · ${editingTrial.therapeuticArea}` : undefined}
      >
        {editingTrial && (
          <form onSubmit={handleEditSubmit} className="space-y-4">
            {isClosedLocked && (
              <div className="p-3 border border-amber-200 bg-amber-50 rounded-md text-xs text-amber-900">
                This protocol is marked Closed. Only a Sponsor Lead can amend closed study records.
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol Title</label>
              <textarea
                required
                rows={2}
                disabled={isClosedLocked || userRole !== 'sponsor_lead'}
                maxLength={SCHEMA_LIMITS.TRIAL_TITLE_MAX}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Therapeutic Area</label>
                <input
                  type="text"
                  required
                  disabled={isClosedLocked || userRole !== 'sponsor_lead'}
                  maxLength={SCHEMA_LIMITS.THERAPEUTIC_AREA_MAX}
                  value={editArea}
                  onChange={(e) => setEditArea(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phase</label>
                <select
                  disabled={isClosedLocked || userRole !== 'sponsor_lead'}
                  value={editPhase}
                  onChange={(e) => setEditPhase(e.target.value as TrialPhase)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {PHASES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Study Status</label>
                <select
                  disabled={isClosedLocked}
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as TrialStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {TRIAL_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Enrollment</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={100000}
                  disabled={isClosedLocked || userRole !== 'sponsor_lead'}
                  value={editTarget}
                  onChange={(e) => setEditTarget(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sponsor Lead</label>
                <input
                  type="text"
                  required
                  disabled={isClosedLocked || userRole !== 'sponsor_lead'}
                  maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                  value={editLead}
                  onChange={(e) => setEditLead(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  disabled={isClosedLocked || userRole !== 'sponsor_lead'}
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingTrial(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || isClosedLocked}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>
    </div>
  );
};
