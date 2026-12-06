import React, { useMemo, useState } from 'react';
import { Lock, Plus, Search } from 'lucide-react';
import {
  AuditActor,
  createSite,
  createSiteAudit,
  recordAuditLog,
  SignatureMetadata,
  updateSite,
  updateSiteAudit,
} from '../lib/ctmsService';
import { downloadCsv, downloadJson, downloadMultiSectionCsv } from '../lib/csvExport';
import { usePrivacy } from '../lib/privacyContext';
import {
  AuditStatus,
  AuditType,
  ClinicalSite,
  IrbStatus,
  MemberRole,
  ROLE_LABELS,
  SCHEMA_LIMITS,
  SiteAudit,
  SiteStatus,
  Trial,
} from '../types/ctms';
import { ESignatureModal } from './ESignatureModal';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';
import { StatusText } from './StatusText';

interface SitesViewProps {
  workspaceId: string;
  uid: string;
  actor: AuditActor;
  userRole: MemberRole;
  trials: Trial[];
  sites: ClinicalSite[];
  siteAudits: SiteAudit[];
  selectedTrialId: string;
  activeSubTab: 'directory' | 'audits';
  onChangeSubTab: (tab: 'directory' | 'audits') => void;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const IRB_STATUSES: IrbStatus[] = ['Pending', 'Submitted', 'Approved', 'Expired'];
const SITE_STATUSES: SiteStatus[] = ['Pending IRB', 'Initiated', 'Enrolling', 'Closed'];
const AUDIT_TYPES: AuditType[] = [
  'Routine QA',
  'For-Cause',
  'Pre-Inspection',
  'Pharmacy & IP',
  'eTMF Readiness',
];
const AUDIT_STATUSES: AuditStatus[] = [
  'Scheduled',
  'In Progress',
  'Findings Open',
  'CAPA Review',
  'Closed',
];

export const SitesView: React.FC<SitesViewProps> = ({
  workspaceId,
  uid,
  actor,
  userRole,
  trials,
  sites,
  siteAudits,
  selectedTrialId,
  activeSubTab,
  onChangeSubTab,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  onToast,
}) => {
  const { requireStrictReAuthForESign } = usePrivacy();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SiteStatus>('ALL');
  const [auditFilter, setAuditFilter] = useState<'ALL' | AuditStatus>('ALL');
  const [editingSite, setEditingSite] = useState<ClinicalSite | null>(null);
  const [editingAudit, setEditingAudit] = useState<SiteAudit | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [eSignRequest, setESignRequest] = useState<{
    title: string;
    actionSummary: string;
    onConfirm: (meta: SignatureMetadata) => Promise<void>;
  } | null>(null);

  // Create site form
  const [trialId, setTrialId] = useState('');
  const [siteNumber, setSiteNumber] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [cityCountry, setCityCountry] = useState('');
  const [principalInvestigator, setPrincipalInvestigator] = useState('');
  const [irbStatus, setIrbStatus] = useState<IrbStatus>('Pending');
  const [status, setStatus] = useState<SiteStatus>('Pending IRB');
  const [targetEnrollment, setTargetEnrollment] = useState('30');

  // Edit site form
  const [editInstitution, setEditInstitution] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editPi, setEditPi] = useState('');
  const [editIrb, setEditIrb] = useState<IrbStatus>('Approved');
  const [editStatus, setEditStatus] = useState<SiteStatus>('Enrolling');
  const [editTarget, setEditTarget] = useState('30');

  // Schedule audit form
  const [auditTrialId, setAuditTrialId] = useState('');
  const [auditSiteId, setAuditSiteId] = useState('');
  const [auditType, setAuditType] = useState<AuditType>('Routine QA');
  const [leadAuditor, setLeadAuditor] = useState('');
  const [auditDate, setAuditDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [auditFindingsCount, setAuditFindingsCount] = useState('0');
  const [auditStatus, setAuditStatus] = useState<AuditStatus>('Scheduled');
  const [auditCapaSummary, setAuditCapaSummary] = useState('');

  // Edit audit form
  const [editAuditType, setEditAuditType] = useState<AuditType>('Routine QA');
  const [editLeadAuditor, setEditLeadAuditor] = useState('');
  const [editAuditDate, setEditAuditDate] = useState('');
  const [editAuditFindings, setEditAuditFindings] = useState('0');
  const [editAuditStatus, setEditAuditStatus] = useState<AuditStatus>('Scheduled');
  const [editAuditCapa, setEditAuditCapa] = useState('');

  const isSponsorLead = userRole === 'sponsor_lead';

  const trialById = useMemo(() => {
    const map = new Map<string, Trial>();
    for (const t of trials) map.set(t.id, t);
    return map;
  }, [trials]);

  const siteById = useMemo(() => {
    const map = new Map<string, ClinicalSite>();
    for (const s of sites) map.set(s.id, s);
    return map;
  }, [sites]);

  const filteredSites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sites.filter((s) => {
      if (selectedTrialId !== 'ALL' && s.trialId !== selectedTrialId) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      const protocol = trialById.get(s.trialId)?.protocolCode || '';
      return (
        s.siteNumber.toLowerCase().includes(q) ||
        s.institutionName.toLowerCase().includes(q) ||
        s.cityCountry.toLowerCase().includes(q) ||
        s.principalInvestigator.toLowerCase().includes(q) ||
        protocol.toLowerCase().includes(q)
      );
    });
  }, [sites, selectedTrialId, statusFilter, searchQuery, trialById]);

  const filteredAudits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return siteAudits
      .filter((a) => {
        if (selectedTrialId !== 'ALL' && a.trialId !== selectedTrialId) return false;
        if (auditFilter !== 'ALL' && a.status !== auditFilter) return false;
        if (!q) return true;
        const protocol = trialById.get(a.trialId)?.protocolCode || '';
        const institution = siteById.get(a.siteId)?.institutionName || '';
        return (
          a.siteNumber.toLowerCase().includes(q) ||
          protocol.toLowerCase().includes(q) ||
          institution.toLowerCase().includes(q) ||
          a.auditType.toLowerCase().includes(q) ||
          a.leadAuditor.toLowerCase().includes(q) ||
          a.capaSummary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.auditDate.localeCompare(a.auditDate));
  }, [siteAudits, selectedTrialId, auditFilter, searchQuery, trialById, siteById]);

  const effectiveCreateTrialId =
    trialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');

  const effectiveAuditTrialId =
    auditTrialId ||
    (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || sites[0]?.trialId || '');

  const availableAuditSites = useMemo(
    () => sites.filter((s) => s.trialId === effectiveAuditTrialId),
    [sites, effectiveAuditTrialId]
  );

  const effectiveAuditSiteId = useMemo(() => {
    if (auditSiteId && availableAuditSites.some((s) => s.id === auditSiteId)) {
      return auditSiteId;
    }
    return availableAuditSites[0]?.id || '';
  }, [auditSiteId, availableAuditSites]);

  const handleSubTabChange = (tab: 'directory' | 'audits') => {
    onCloseCreate();
    setSearchQuery('');
    onChangeSubTab(tab);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveCreateTrialId) {
      onToast('error', 'Create a clinical trial protocol before adding sites.');
      return;
    }
    setSubmitting(true);
    try {
      const id = await createSite(workspaceId, uid, {
        trialId: effectiveCreateTrialId,
        siteNumber,
        institutionName,
        cityCountry,
        principalInvestigator,
        irbStatus,
        status,
        targetEnrollment: Number(targetEnrollment) || 30,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Clinical Sites',
        action: 'CREATE',
        entityType: 'ClinicalSite',
        entityId: id,
        summary: `Registered investigative site ${siteNumber.toUpperCase()} (${institutionName}) — ${status}.`,
      });
      onToast('success', `Site ${siteNumber.toUpperCase()} added.`);
      setSiteNumber('');
      setInstitutionName('');
      setCityCountry('');
      setPrincipalInvestigator('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to add clinical site.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditDrawer = (s: ClinicalSite) => {
    setEditingSite(s);
    setEditInstitution(s.institutionName);
    setEditCity(s.cityCountry);
    setEditPi(s.principalInvestigator);
    setEditIrb(s.irbStatus);
    setEditStatus(s.status);
    setEditTarget(String(s.targetEnrollment));
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSite) return;
    setSubmitting(true);
    try {
      await updateSite(workspaceId, editingSite.id, {
        institutionName: editInstitution,
        cityCountry: editCity,
        principalInvestigator: editPi,
        irbStatus: editIrb,
        status: editStatus,
        targetEnrollment: Number(editTarget) || editingSite.targetEnrollment,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Clinical Sites',
        action: editStatus === 'Closed' ? 'CLOSE' : 'UPDATE',
        entityType: 'ClinicalSite',
        entityId: editingSite.id,
        summary: `Updated site ${editingSite.siteNumber} (${editStatus}, IRB: ${editIrb}).`,
      });
      onToast('success', `Site ${editingSite.siteNumber} updated.`);
      setEditingSite(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update clinical site.');
    } finally {
      setSubmitting(false);
    }
  };

  const persistCreateAudit = async (signatureMeta?: SignatureMetadata) => {
    const targetSite = siteById.get(effectiveAuditSiteId);
    if (!effectiveAuditTrialId || !targetSite) return;
    setSubmitting(true);
    try {
      const id = await createSiteAudit(workspaceId, uid, {
        trialId: effectiveAuditTrialId,
        siteId: targetSite.id,
        siteNumber: targetSite.siteNumber,
        auditType,
        leadAuditor,
        auditDate,
        findingsCount: Number(auditFindingsCount) || 0,
        capaSummary: auditCapaSummary,
        status: auditStatus,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Clinical Sites',
        action: auditStatus === 'Closed' ? 'CLOSE' : 'CREATE',
        entityType: 'SiteAudit',
        entityId: id,
        summary: `Logged ${auditType} internal audit for ${targetSite.siteNumber} (${leadAuditor}) — ${auditStatus}.`,
        signatureMeaning: signatureMeta?.signatureMeaning,
        reasonForChange: signatureMeta?.reasonForChange,
      });
      onToast('success', `Audit scheduled for ${targetSite.siteNumber}.`);
      setLeadAuditor('');
      setAuditFindingsCount('0');
      setAuditStatus('Scheduled');
      setAuditCapaSummary('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to schedule site audit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAuditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSite = siteById.get(effectiveAuditSiteId);
    if (!effectiveAuditTrialId || !targetSite) {
      onToast('error', 'Select an active protocol and registered clinical site.');
      return;
    }
    if (auditStatus === 'Closed' && !isSponsorLead) {
      onToast('error', 'Only a Sponsor Lead can mark an internal audit as Closed.');
      return;
    }
    if (auditStatus === 'Closed') {
      setESignRequest({
        title: `Close Site Audit · ${targetSite.siteNumber}`,
        actionSummary: `Record and close ${auditType} internal audit at ${targetSite.siteNumber} (${auditFindingsCount} finding(s)).`,
        onConfirm: persistCreateAudit,
      });
      return;
    }
    await persistCreateAudit();
  };

  const openEditAuditDrawer = (audit: SiteAudit) => {
    setEditingAudit(audit);
    setEditAuditType(audit.auditType);
    setEditLeadAuditor(audit.leadAuditor);
    setEditAuditDate(audit.auditDate);
    setEditAuditFindings(String(audit.findingsCount));
    setEditAuditStatus(audit.status);
    setEditAuditCapa(audit.capaSummary);
  };

  const persistEditAudit = async (signatureMeta?: SignatureMetadata) => {
    if (!editingAudit) return;
    setSubmitting(true);
    try {
      await updateSiteAudit(workspaceId, editingAudit.id, {
        auditType: editAuditType,
        leadAuditor: editLeadAuditor,
        auditDate: editAuditDate,
        findingsCount: Number(editAuditFindings) || 0,
        capaSummary: editAuditCapa,
        status: editAuditStatus,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Clinical Sites',
        action: editAuditStatus === 'Closed' ? 'CLOSE' : 'UPDATE',
        entityType: 'SiteAudit',
        entityId: editingAudit.id,
        summary: `${editAuditStatus === 'Closed' ? 'Closed' : 'Updated'} ${editAuditType} audit for ${editingAudit.siteNumber} (${Number(editAuditFindings) || 0} finding(s), ${editAuditStatus}).`,
        signatureMeaning: signatureMeta?.signatureMeaning,
        reasonForChange: signatureMeta?.reasonForChange,
      });
      onToast(
        'success',
        editAuditStatus === 'Closed' && editingAudit.status !== 'Closed'
          ? `Audit for ${editingAudit.siteNumber} closed by Sponsor Lead.`
          : `Audit for ${editingAudit.siteNumber} updated.`
      );
      setEditingAudit(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update site audit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditAuditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAudit) return;
    if ((editingAudit.status === 'Closed' || editAuditStatus === 'Closed') && !isSponsorLead) {
      onToast('error', 'Only a Sponsor Lead can close or modify closed audits.');
      return;
    }
    if (editAuditStatus === 'Closed' && editingAudit.status !== 'Closed') {
      setESignRequest({
        title: `Sign & Close Audit · ${editingAudit.siteNumber}`,
        actionSummary: `Close ${editAuditType} internal audit at ${editingAudit.siteNumber} with ${Number(editAuditFindings) || 0} finding(s) and CAPA attestation.`,
        onConfirm: persistEditAudit,
      });
      return;
    }
    await persistEditAudit();
  };

  const handleExportCsv = () => {
    if (activeSubTab === 'directory') {
      downloadCsv(
        'meridian-clinical-sites.csv',
        ['Site #', 'Protocol', 'Institution', 'Location', 'PI', 'IRB Status', 'Site Status', 'Enrolled', 'Target'],
        filteredSites.map((s) => [
          s.siteNumber,
          trialById.get(s.trialId)?.protocolCode || s.trialId,
          s.institutionName,
          s.cityCountry,
          s.principalInvestigator,
          s.irbStatus,
          s.status,
          s.enrolledCount,
          s.targetEnrollment,
        ])
      );
    } else {
      downloadCsv(
        'meridian-site-audits.csv',
        ['Site #', 'Protocol', 'Institution', 'Audit Type', 'Lead Auditor', 'Audit Date', 'Findings', 'CAPA Summary', 'Status'],
        filteredAudits.map((a) => [
          a.siteNumber,
          trialById.get(a.trialId)?.protocolCode || a.trialId,
          siteById.get(a.siteId)?.institutionName || '—',
          a.auditType,
          a.leadAuditor,
          a.auditDate,
          a.findingsCount,
          a.capaSummary || 'Pending assessment',
          a.status,
        ])
      );
    }
  };

  const handleExportJson = () => {
    if (activeSubTab === 'directory') {
      downloadJson('meridian-clinical-sites.json', {
        exportedAt: new Date().toISOString(),
        sites: filteredSites.map((s) => ({
          siteNumber: s.siteNumber,
          protocolCode: trialById.get(s.trialId)?.protocolCode || s.trialId,
          institutionName: s.institutionName,
          cityCountry: s.cityCountry,
          principalInvestigator: s.principalInvestigator,
          irbStatus: s.irbStatus,
          status: s.status,
          enrolledCount: s.enrolledCount,
          targetEnrollment: s.targetEnrollment,
        })),
      });
    } else {
      downloadJson('meridian-site-audits.json', {
        exportedAt: new Date().toISOString(),
        siteAudits: filteredAudits.map((a) => ({
          siteNumber: a.siteNumber,
          protocolCode: trialById.get(a.trialId)?.protocolCode || a.trialId,
          institutionName: siteById.get(a.siteId)?.institutionName || '—',
          auditType: a.auditType,
          leadAuditor: a.leadAuditor,
          auditDate: a.auditDate,
          findingsCount: a.findingsCount,
          capaSummary: a.capaSummary,
          status: a.status,
        })),
      });
    }
  };

  const handleExportSitesBundle = () => {
    downloadMultiSectionCsv('meridian-sites-and-audits-dossier.csv', [
      {
        title: 'Investigative Clinical Sites',
        headers: ['Site #', 'Protocol', 'Institution', 'Location', 'PI', 'IRB Status', 'Site Status', 'Enrolled', 'Target'],
        rows: filteredSites.map((s) => [
          s.siteNumber,
          trialById.get(s.trialId)?.protocolCode || s.trialId,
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
        title: 'Internal Clinical Site Audits',
        headers: ['Site #', 'Protocol', 'Institution', 'Audit Type', 'Lead Auditor', 'Audit Date', 'Findings', 'CAPA Summary', 'Status'],
        rows: filteredAudits.map((a) => [
          a.siteNumber,
          trialById.get(a.trialId)?.protocolCode || a.trialId,
          siteById.get(a.siteId)?.institutionName || '—',
          a.auditType,
          a.leadAuditor,
          a.auditDate,
          a.findingsCount,
          a.capaSummary || 'Pending assessment',
          a.status,
        ]),
      },
    ]);
  };

  const isClosedLocked = editingSite?.status === 'Closed' && !isSponsorLead;
  const isAuditClosedLocked = editingAudit?.status === 'Closed' && !isSponsorLead;
  const exportDisabled =
    activeSubTab === 'directory' ? filteredSites.length === 0 : filteredAudits.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Investigative Clinical Sites
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Site activation status, Principal Investigators, IRB readiness, and internal site audit tracking.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => handleSubTabChange('directory')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeSubTab === 'directory'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Site Directory ({sites.length})
          </button>
          <button
            type="button"
            onClick={() => handleSubTabChange('audits')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeSubTab === 'audits'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Site Audits ({siteAudits.length})
          </button>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {activeSubTab === 'directory' ? (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', ...SITE_STATUSES] as const).map((st) => {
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
                    {st === 'ALL' ? 'All Sites' : st}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', ...AUDIT_STATUSES] as const).map((st) => {
                const active = auditFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAuditFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'ALL' ? 'All Audits' : st}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeSubTab === 'directory'
                    ? 'Search site #, institution, PI...'
                    : 'Search site #, auditor, CAPA...'
                }
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              />
            </div>

            {activeSubTab === 'audits' && (
              <button
                type="button"
                onClick={onOpenCreate}
                disabled={sites.length === 0}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Schedule Audit</span>
              </button>
            )}

            <ExportMenu
              moduleName="Clinical Sites"
              onExportCsv={handleExportCsv}
              onExportJson={handleExportJson}
              onExportFullBundle={handleExportSitesBundle}
              fullBundleLabel="Site & Audit Dossier (CSV)"
              disabled={exportDisabled}
            />
          </div>
        </div>

        {activeSubTab === 'directory' ? (
          sites.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <h3 className="text-base font-semibold text-slate-900">No investigative sites registered</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Onboard clinical sites with Principal Investigator and IRB details to begin screening subjects.
              </p>
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Add First Site
              </button>
            </div>
          ) : filteredSites.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">No clinical sites match your current filters</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                }}
                className="mt-3 text-xs font-medium text-blue-700 hover:underline"
              >
                Clear site filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4 whitespace-nowrap">Site #</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Protocol</th>
                    <th className="py-2.5 px-4">Institution &amp; Location</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Principal Investigator</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">IRB Status</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Site Status</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Enrolled / Target</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSites.map((s) => {
                    const protocol = trialById.get(s.trialId)?.protocolCode || '—';
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                          {s.siteNumber}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                          {protocol}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-slate-900 font-medium">{s.institutionName}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">{s.cityCountry}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {s.principalInvestigator}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusText value={s.irbStatus} />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusText value={s.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                          {s.enrolledCount} / {s.targetEnrollment}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditDrawer(s)}
                            className="text-xs font-medium text-blue-700 hover:underline"
                          >
                            Update
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : siteAudits.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <h3 className="text-base font-semibold text-slate-900">No internal site audits logged</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {sites.length === 0
                ? 'Register at least one clinical site before scheduling internal quality or readiness audits.'
                : 'Schedule routine QA, pharmacy, eTMF, or pre-inspection audits and track CAPA remediation through Sponsor Lead sign-off.'}
            </p>
            {sites.length === 0 ? (
              <button
                type="button"
                onClick={() => handleSubTabChange('directory')}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Go to Site Directory
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Schedule First Audit
              </button>
            )}
          </div>
        ) : filteredAudits.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">No site audits match your current filters</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setAuditFilter('ALL');
              }}
              className="mt-3 text-xs font-medium text-blue-700 hover:underline"
            >
              Clear audit filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Site &amp; Protocol</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Audit Type</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Lead Auditor</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Audit Date</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Findings</th>
                  <th className="py-2.5 px-4">CAPA Summary</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredAudits.map((audit) => {
                  const protocol = trialById.get(audit.trialId)?.protocolCode || '—';
                  const institution = siteById.get(audit.siteId)?.institutionName;
                  return (
                    <tr key={audit.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono-tabular font-medium text-slate-900">
                          {audit.siteNumber}
                          <span className="text-slate-400 font-normal"> · {protocol}</span>
                        </p>
                        {institution && (
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[200px]">
                            {institution}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {audit.auditType}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {audit.leadAuditor}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                        {audit.auditDate}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                        {audit.findingsCount}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-md">
                        <p className="line-clamp-2">
                          {audit.capaSummary || 'No findings or CAPA notes recorded yet.'}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText value={audit.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditAuditDrawer(audit)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                        >
                          {audit.status === 'Closed' && !isSponsorLead && (
                            <Lock className="w-3 h-3 text-slate-400" />
                          )}
                          <span>{audit.status === 'Closed' && !isSponsorLead ? 'View' : 'Update'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Site Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'directory'}
        onClose={onCloseCreate}
        title="Add Investigative Site"
        subtitle="Site Qualification & Activation"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Protocol</label>
            <select
              required
              value={effectiveCreateTrialId}
              onChange={(e) => setTrialId(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
            >
              {trials.length === 0 ? (
                <option value="">No protocols available</option>
              ) : (
                trials.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.protocolCode} — {t.phase}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Site Number</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.SITE_NUMBER_MAX}
                value={siteNumber}
                onChange={(e) => setSiteNumber(e.target.value.toUpperCase())}
                placeholder="SITE-104"
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Target Enrollment
              </label>
              <input
                type="number"
                required
                min={1}
                max={50000}
                value={targetEnrollment}
                onChange={(e) => setTargetEnrollment(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Institution Name</label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.INSTITUTION_MAX}
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              placeholder="Johns Hopkins Clinical Research Center"
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City, Country</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.CITY_COUNTRY_MAX}
                value={cityCountry}
                onChange={(e) => setCityCountry(e.target.value)}
                placeholder="Baltimore, US"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Principal Investigator
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                value={principalInvestigator}
                onChange={(e) => setPrincipalInvestigator(e.target.value)}
                placeholder="Dr. Samuel Reyes"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">IRB / Ethics Status</label>
              <select
                value={irbStatus}
                onChange={(e) => setIrbStatus(e.target.value as IrbStatus)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {IRB_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Site Activation Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SiteStatus)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {SITE_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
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
              disabled={submitting || !effectiveCreateTrialId}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Register Site'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit Site Drawer */}
      <SlideOverDrawer
        open={Boolean(editingSite)}
        onClose={() => setEditingSite(null)}
        title={editingSite ? `Manage ${editingSite.siteNumber}` : 'Manage Site'}
        subtitle={editingSite ? trialById.get(editingSite.trialId)?.protocolCode : undefined}
      >
        {editingSite && (
          <form onSubmit={handleEditSubmit} className="space-y-4">
            {isClosedLocked && (
              <div className="p-3 border border-amber-200 bg-amber-50 rounded-md text-xs text-amber-900">
                This site is marked Closed. Only a Sponsor Lead can reopen or edit closed sites.
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Institution Name</label>
              <input
                type="text"
                required
                disabled={isClosedLocked || !isSponsorLead}
                maxLength={SCHEMA_LIMITS.INSTITUTION_MAX}
                value={editInstitution}
                onChange={(e) => setEditInstitution(e.target.value)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City, Country</label>
                <input
                  type="text"
                  required
                  disabled={isClosedLocked || !isSponsorLead}
                  maxLength={SCHEMA_LIMITS.CITY_COUNTRY_MAX}
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Principal Investigator</label>
                <input
                  type="text"
                  required
                  disabled={isClosedLocked || !isSponsorLead}
                  maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                  value={editPi}
                  onChange={(e) => setEditPi(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">IRB Status</label>
                <select
                  disabled={isClosedLocked}
                  value={editIrb}
                  onChange={(e) => setEditIrb(e.target.value as IrbStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {IRB_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Site Status</label>
                <select
                  disabled={isClosedLocked}
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as SiteStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {SITE_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Enrollment</label>
              <input
                type="number"
                required
                min={1}
                max={50000}
                disabled={isClosedLocked || !isSponsorLead}
                value={editTarget}
                onChange={(e) => setEditTarget(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingSite(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || isClosedLocked}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Site'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Schedule Internal Audit Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'audits'}
        onClose={onCloseCreate}
        title="Schedule Internal Site Audit"
        subtitle="Quality Assurance & Inspection Readiness"
      >
        <form onSubmit={handleCreateAuditSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Protocol</label>
              <select
                required
                value={effectiveAuditTrialId}
                onChange={(e) => {
                  setAuditTrialId(e.target.value);
                  setAuditSiteId('');
                }}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {trials.length === 0 ? (
                  <option value="">No protocols available</option>
                ) : (
                  trials.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.protocolCode} — {t.phase}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Site</label>
              <select
                required
                value={effectiveAuditSiteId}
                onChange={(e) => setAuditSiteId(e.target.value)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {availableAuditSites.length === 0 ? (
                  <option value="">No sites registered for protocol</option>
                ) : (
                  availableAuditSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.siteNumber} — {s.institutionName}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Audit Type</label>
              <select
                value={auditType}
                onChange={(e) => setAuditType(e.target.value as AuditType)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {AUDIT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Audit Date</label>
              <input
                type="date"
                required
                value={auditDate}
                onChange={(e) => setAuditDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lead Auditor</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                value={leadAuditor}
                onChange={(e) => setLeadAuditor(e.target.value)}
                placeholder="Victoria Morales, CQA"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Status</label>
              <select
                value={auditStatus}
                onChange={(e) => setAuditStatus(e.target.value as AuditStatus)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {AUDIT_STATUSES.map((st) => (
                  <option
                    key={st}
                    value={st}
                    disabled={st === 'Closed' && !isSponsorLead}
                  >
                    {st === 'Closed' && !isSponsorLead ? 'Closed (Sponsor Lead only)' : st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Initial Findings Count
            </label>
            <input
              type="number"
              required
              min={0}
              max={500}
              value={auditFindingsCount}
              onChange={(e) => setAuditFindingsCount(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Audit Scope / CAPA Summary
            </label>
            <textarea
              rows={4}
              maxLength={SCHEMA_LIMITS.AUDIT_CAPA_MAX}
              value={auditCapaSummary}
              onChange={(e) => setAuditCapaSummary(e.target.value)}
              placeholder="Document audit focus areas, observed findings, or initial CAPA plan..."
              className="w-full p-3 text-sm border border-slate-300 rounded-md"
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
              disabled={submitting || !effectiveAuditTrialId || !effectiveAuditSiteId}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'Scheduling...' : 'Schedule Audit'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Manage / Log Findings / Close Audit Drawer */}
      <SlideOverDrawer
        open={Boolean(editingAudit)}
        onClose={() => setEditingAudit(null)}
        title={editingAudit ? `${editingAudit.siteNumber} Internal Audit` : 'Manage Site Audit'}
        subtitle={
          editingAudit
            ? `${trialById.get(editingAudit.trialId)?.protocolCode || 'Protocol'}${
                siteById.get(editingAudit.siteId)?.institutionName
                  ? ` · ${siteById.get(editingAudit.siteId)?.institutionName}`
                  : ''
              }`
            : undefined
        }
      >
        {editingAudit && (
          <form onSubmit={handleEditAuditSubmit} className="space-y-4">
            {isAuditClosedLocked ? (
              <div className="p-3 border border-amber-200 bg-amber-50 rounded-md text-xs text-amber-900">
                This internal audit is Closed. Only a Sponsor Lead can reopen or edit closed audits.
              </div>
            ) : (
              !isSponsorLead && (
                <div className="p-3 border border-slate-200 bg-slate-50 rounded-md text-xs text-slate-600">
                  Clinical staff can log findings and update CAPA summaries. Sponsor Lead approval is required to close an audit.
                </div>
              )
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Audit Type</label>
                <select
                  disabled={isAuditClosedLocked}
                  value={editAuditType}
                  onChange={(e) => setEditAuditType(e.target.value as AuditType)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {AUDIT_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Audit Date</label>
                <input
                  type="date"
                  required
                  disabled={isAuditClosedLocked}
                  value={editAuditDate}
                  onChange={(e) => setEditAuditDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Lead Auditor</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  disabled={isAuditClosedLocked}
                  maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                  value={editLeadAuditor}
                  onChange={(e) => setEditLeadAuditor(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Findings Count</label>
                <input
                  type="number"
                  required
                  min={0}
                  max={500}
                  disabled={isAuditClosedLocked}
                  value={editAuditFindings}
                  onChange={(e) => setEditAuditFindings(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Audit Status</label>
              <select
                disabled={isAuditClosedLocked}
                value={editAuditStatus}
                onChange={(e) => setEditAuditStatus(e.target.value as AuditStatus)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
              >
                {AUDIT_STATUSES.map((st) => (
                  <option
                    key={st}
                    value={st}
                    disabled={st === 'Closed' && !isSponsorLead}
                  >
                    {st === 'Closed' && !isSponsorLead ? 'Closed (Sponsor Lead only)' : st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Findings &amp; CAPA Summary
              </label>
              <textarea
                rows={5}
                disabled={isAuditClosedLocked}
                maxLength={SCHEMA_LIMITS.AUDIT_CAPA_MAX}
                value={editAuditCapa}
                onChange={(e) => setEditAuditCapa(e.target.value)}
                placeholder="Record audit observations, root causes, and CAPA verification details..."
                className="w-full p-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingAudit(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || isAuditClosedLocked}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting
                  ? 'Saving...'
                  : editAuditStatus === 'Closed' && editingAudit.status !== 'Closed'
                    ? 'Save & Close Audit'
                    : 'Save Audit'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      <ESignatureModal
        open={Boolean(eSignRequest)}
        onClose={() => setESignRequest(null)}
        title={eSignRequest?.title || 'Audit Closure Signature'}
        actionSummary={eSignRequest?.actionSummary || ''}
        defaultMeaning="Regulatory Audit & CAPA Closure"
        requireStrictReAuth={requireStrictReAuthForESign}
        actorName={actor.displayName}
        actorRoleLabel={ROLE_LABELS[actor.role]}
        onConfirm={async (meta) => {
          if (eSignRequest) {
            await eSignRequest.onConfirm(meta);
          }
        }}
      />
    </div>
  );
};
