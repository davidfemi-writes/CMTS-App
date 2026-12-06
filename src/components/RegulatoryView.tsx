import React, { useMemo, useState } from 'react';
import { AlertTriangle, Clock, Search } from 'lucide-react';
import {
  AuditActor,
  createMonitoringReport,
  createRegulatoryDoc,
  recordAuditLog,
  SignatureMetadata,
  updateMonitoringReport,
  updateRegulatoryDoc,
} from '../lib/ctmsService';
import { downloadCsv, downloadJson, downloadMultiSectionCsv } from '../lib/csvExport';
import { usePrivacy } from '../lib/privacyContext';
import {
  MemberRole,
  MonitoringReport,
  MonitorReportStatus,
  MonitorVisitType,
  RegDocCategory,
  RegDocStatus,
  RegulatoryDoc,
  ROLE_LABELS,
  SCHEMA_LIMITS,
  Trial,
} from '../types/ctms';
import { ESignatureModal } from './ESignatureModal';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';
import { StatusText } from './StatusText';

interface RegulatoryViewProps {
  workspaceId: string;
  uid: string;
  actor: AuditActor;
  userRole: MemberRole;
  trials: Trial[];
  regulatoryDocs: RegulatoryDoc[];
  monitoringReports: MonitoringReport[];
  selectedTrialId: string;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const DOC_CATEGORIES: RegDocCategory[] = [
  'IRB Approval',
  'Form FDA 1572',
  'Investigator Brochure',
  'Informed Consent',
  'Delegation Log',
  'Lab Certification',
];
const DOC_STATUSES: RegDocStatus[] = ['Draft', 'Submitted', 'Approved', 'Expiring'];
const VISIT_TYPES: MonitorVisitType[] = ['SQV', 'SIV', 'IMV', 'COV'];
const MVR_STATUSES: MonitorReportStatus[] = ['Scheduled', 'Draft', 'Submitted', 'Signed Off'];

export const RegulatoryView: React.FC<RegulatoryViewProps> = ({
  workspaceId,
  uid,
  actor,
  userRole,
  trials,
  regulatoryDocs,
  monitoringReports,
  selectedTrialId,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  onToast,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const { requireStrictReAuthForESign } = usePrivacy();
  const [subTab, setSubTab] = useState<'docs' | 'mvr'>('docs');
  const [docFilter, setDocFilter] = useState<'ALL' | RegDocStatus>('ALL');
  const [mvrFilter, setMvrFilter] = useState<'ALL' | MonitorReportStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingDoc, setEditingDoc] = useState<RegulatoryDoc | null>(null);
  const [editingMvr, setEditingMvr] = useState<MonitoringReport | null>(null);
  const [eSignRequest, setESignRequest] = useState<{
    title: string;
    actionSummary: string;
    onConfirm: (meta: SignatureMetadata) => Promise<void>;
  } | null>(null);

  // Create doc form
  const [docTrialId, setDocTrialId] = useState('');
  const [docSiteNum, setDocSiteNum] = useState('SITE-101');
  const [docCategory, setDocCategory] = useState<RegDocCategory>('IRB Approval');
  const [docTitle, setDocTitle] = useState('');
  const [docVersion, setDocVersion] = useState('v1.0');
  const [docExpDate, setDocExpDate] = useState('');
  const [docStatus, setDocStatus] = useState<RegDocStatus>('Submitted');

  // Edit doc form
  const [editDocTitle, setEditDocTitle] = useState('');
  const [editDocVersion, setEditDocVersion] = useState('');
  const [editDocExp, setEditDocExp] = useState('');
  const [editDocStatus, setEditDocStatus] = useState<RegDocStatus>('Approved');

  // Create MVR form
  const [mvrTrialId, setMvrTrialId] = useState('');
  const [mvrSiteNum, setMvrSiteNum] = useState('SITE-101');
  const [mvrType, setMvrType] = useState<MonitorVisitType>('IMV');
  const [mvrCra, setMvrCra] = useState('');
  const [mvrDate, setMvrDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mvrFindings, setMvrFindings] = useState('0');
  const [mvrStatus, setMvrStatus] = useState<MonitorReportStatus>('Draft');
  const [mvrSummary, setMvrSummary] = useState('');

  // Edit MVR form
  const [editMvrFindings, setEditMvrFindings] = useState('0');
  const [editMvrStatus, setEditMvrStatus] = useState<MonitorReportStatus>('Draft');
  const [editMvrSummary, setEditMvrSummary] = useState('');

  const trialById = useMemo(() => {
    const map = new Map<string, Trial>();
    for (const t of trials) map.set(t.id, t);
    return map;
  }, [trials]);

  const effectiveDocTrialId =
    docTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');
  const effectiveMvrTrialId =
    mvrTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return regulatoryDocs.filter((d) => {
      if (selectedTrialId !== 'ALL' && d.trialId !== selectedTrialId) return false;
      if (docFilter !== 'ALL' && d.status !== docFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.siteNumber.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
      );
    });
  }, [regulatoryDocs, selectedTrialId, docFilter, searchQuery]);

  const filteredMvrs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monitoringReports.filter((m) => {
      if (selectedTrialId !== 'ALL' && m.trialId !== selectedTrialId) return false;
      if (mvrFilter !== 'ALL' && m.status !== mvrFilter) return false;
      if (!q) return true;
      return (
        m.siteNumber.toLowerCase().includes(q) ||
        m.craName.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q)
      );
    });
  }, [monitoringReports, selectedTrialId, mvrFilter, searchQuery]);

  const expirationAlerts = useMemo(() => {
    const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
    const expired: { doc: RegulatoryDoc; daysDiff: number }[] = [];
    const within30: { doc: RegulatoryDoc; daysDiff: number }[] = [];
    const within60: { doc: RegulatoryDoc; daysDiff: number }[] = [];

    for (const d of regulatoryDocs) {
      if (selectedTrialId !== 'ALL' && d.trialId !== selectedTrialId) continue;
      if (!d.expirationDate) {
        if (d.status === 'Expiring') {
          within30.push({ doc: d, daysDiff: 0 });
        }
        continue;
      }
      const expMs = Date.parse(`${d.expirationDate}T00:00:00Z`);
      if (Number.isNaN(expMs)) continue;
      const daysDiff = Math.ceil((expMs - todayMs) / (1000 * 60 * 60 * 24));
      if (daysDiff < 0) {
        expired.push({ doc: d, daysDiff });
      } else if (daysDiff <= 30) {
        within30.push({ doc: d, daysDiff });
      } else if (daysDiff <= 60) {
        within60.push({ doc: d, daysDiff });
      }
    }

    const watchlist = [
      ...expired.map((item) => ({ ...item, bucket: 'Expired' as const })),
      ...within30.map((item) => ({ ...item, bucket: 'Expiring <= 30d' as const })),
      ...within60.map((item) => ({ ...item, bucket: 'Expiring 31-60d' as const })),
    ].sort((a, b) => a.daysDiff - b.daysDiff);

    return { expired, within30, within60, watchlist };
  }, [regulatoryDocs, selectedTrialId, todayIso]);

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveDocTrialId) {
      onToast('error', 'Create a protocol first.');
      return;
    }
    setSubmitting(true);
    try {
      const id = await createRegulatoryDoc(workspaceId, uid, {
        trialId: effectiveDocTrialId,
        siteNumber: docSiteNum,
        category: docCategory,
        title: docTitle,
        version: docVersion,
        expirationDate: docExpDate,
        status: docStatus,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Regulatory & MVR',
        action: 'CREATE',
        entityType: 'RegulatoryDoc',
        entityId: id,
        summary: `Added eTMF document "${docTitle}" (${docCategory} ${docVersion}) for ${docSiteNum}.`,
      });
      onToast('success', 'Regulatory document added to eTMF.');
      setDocTitle('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to add regulatory doc.');
    } finally {
      setSubmitting(false);
    }
  };

  const openDocDrawer = (d: RegulatoryDoc) => {
    setEditingDoc(d);
    setEditDocTitle(d.title);
    setEditDocVersion(d.version);
    setEditDocExp(d.expirationDate);
    setEditDocStatus(d.status);
  };

  const handleEditDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setSubmitting(true);
    try {
      await updateRegulatoryDoc(workspaceId, editingDoc.id, {
        title: editDocTitle,
        version: editDocVersion,
        expirationDate: editDocExp,
        status: editDocStatus,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Regulatory & MVR',
        action: editDocStatus === 'Approved' ? 'APPROVE' : 'UPDATE',
        entityType: 'RegulatoryDoc',
        entityId: editingDoc.id,
        summary: `Updated eTMF "${editDocTitle}" (${editDocVersion}) to ${editDocStatus}${editDocExp ? ` (exp ${editDocExp})` : ''}.`,
      });
      onToast('success', 'Regulatory document updated.');
      setEditingDoc(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update document.');
    } finally {
      setSubmitting(false);
    }
  };

  const persistCreateMvr = async (signatureMeta?: SignatureMetadata) => {
    setSubmitting(true);
    try {
      const id = await createMonitoringReport(workspaceId, uid, {
        trialId: effectiveMvrTrialId,
        siteNumber: mvrSiteNum,
        visitType: mvrType,
        craName: mvrCra,
        visitDate: mvrDate,
        openFindings: Number(mvrFindings) || 0,
        status: mvrStatus,
        summary: mvrSummary,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Regulatory & MVR',
        action: mvrStatus === 'Signed Off' ? 'SIGN_OFF' : 'CREATE',
        entityType: 'MonitoringReport',
        entityId: id,
        summary: `Filed ${mvrType} monitoring report for ${mvrSiteNum} (${mvrCra}) — ${mvrStatus}.`,
        signatureMeaning: signatureMeta?.signatureMeaning,
        reasonForChange: signatureMeta?.reasonForChange,
      });
      onToast('success', 'Monitoring visit report filed.');
      setMvrCra('');
      setMvrSummary('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to file monitoring report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateMvr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveMvrTrialId) {
      onToast('error', 'Create a protocol first.');
      return;
    }
    if (mvrStatus === 'Signed Off') {
      setESignRequest({
        title: `Sign Off ${mvrType} Report · ${mvrSiteNum}`,
        actionSummary: `File and electronically sign ${mvrType} monitoring visit report for ${mvrSiteNum} (${mvrCra}).`,
        onConfirm: persistCreateMvr,
      });
      return;
    }
    await persistCreateMvr();
  };

  const openMvrDrawer = (m: MonitoringReport) => {
    setEditingMvr(m);
    setEditMvrFindings(String(m.openFindings));
    setEditMvrStatus(m.status);
    setEditMvrSummary(m.summary);
  };

  const persistEditMvr = async (signatureMeta?: SignatureMetadata) => {
    if (!editingMvr) return;
    setSubmitting(true);
    try {
      await updateMonitoringReport(workspaceId, editingMvr.id, {
        openFindings: Number(editMvrFindings) || 0,
        status: editMvrStatus,
        summary: editMvrSummary,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Regulatory & MVR',
        action: editMvrStatus === 'Signed Off' ? 'SIGN_OFF' : 'UPDATE',
        entityType: 'MonitoringReport',
        entityId: editingMvr.id,
        summary: `Updated ${editingMvr.visitType} report for ${editingMvr.siteNumber} to ${editMvrStatus}.`,
        signatureMeaning: signatureMeta?.signatureMeaning,
        reasonForChange: signatureMeta?.reasonForChange,
      });
      onToast('success', 'Monitoring report updated.');
      setEditingMvr(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update monitoring report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditMvr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMvr) return;
    if (editMvrStatus === 'Signed Off' && editingMvr.status !== 'Signed Off') {
      setESignRequest({
        title: `Sign Off ${editingMvr.visitType} Report · ${editingMvr.siteNumber}`,
        actionSummary: `Electronically sign monitoring visit report for ${editingMvr.siteNumber} (${Number(editMvrFindings) || 0} open finding(s)).`,
        onConfirm: persistEditMvr,
      });
      return;
    }
    await persistEditMvr();
  };

  const handleExportCsv = () => {
    if (subTab === 'docs') {
      downloadCsv(
        'meridian-regulatory-etmf.csv',
        ['Site #', 'Protocol', 'Category', 'Title', 'Version', 'Expiration', 'Status'],
        filteredDocs.map((d) => [
          d.siteNumber,
          trialById.get(d.trialId)?.protocolCode || d.trialId,
          d.category,
          d.title,
          d.version,
          d.expirationDate || 'N/A',
          d.status,
        ])
      );
    } else {
      downloadCsv(
        'meridian-monitoring-reports.csv',
        ['Site #', 'Protocol', 'Visit Type', 'CRA Monitor', 'Visit Date', 'Open Findings', 'Status', 'Summary'],
        filteredMvrs.map((m) => [
          m.siteNumber,
          trialById.get(m.trialId)?.protocolCode || m.trialId,
          m.visitType,
          m.craName,
          m.visitDate,
          m.openFindings,
          m.status,
          m.summary,
        ])
      );
    }
  };

  const handleExportJson = () => {
    if (subTab === 'docs') {
      downloadJson('meridian-regulatory-etmf.json', {
        exportedAt: new Date().toISOString(),
        regulatoryDocs: filteredDocs.map((d) => ({
          siteNumber: d.siteNumber,
          protocolCode: trialById.get(d.trialId)?.protocolCode || d.trialId,
          category: d.category,
          title: d.title,
          version: d.version,
          expirationDate: d.expirationDate,
          status: d.status,
        })),
      });
    } else {
      downloadJson('meridian-monitoring-reports.json', {
        exportedAt: new Date().toISOString(),
        monitoringReports: filteredMvrs.map((m) => ({
          siteNumber: m.siteNumber,
          protocolCode: trialById.get(m.trialId)?.protocolCode || m.trialId,
          visitType: m.visitType,
          craName: m.craName,
          visitDate: m.visitDate,
          openFindings: m.openFindings,
          status: m.status,
          summary: m.summary,
        })),
      });
    }
  };

  const handleExportRegulatoryBundle = () => {
    downloadMultiSectionCsv('meridian-regulatory-and-mvr-dossier.csv', [
      {
        title: 'eTMF Regulatory Documents',
        headers: ['Site #', 'Protocol', 'Category', 'Title', 'Version', 'Expiration', 'Status'],
        rows: filteredDocs.map((d) => [
          d.siteNumber,
          trialById.get(d.trialId)?.protocolCode || d.trialId,
          d.category,
          d.title,
          d.version,
          d.expirationDate || 'N/A',
          d.status,
        ]),
      },
      {
        title: 'Monitoring Visit Reports',
        headers: ['Site #', 'Protocol', 'Visit Type', 'CRA Monitor', 'Visit Date', 'Open Findings', 'Status', 'Summary'],
        rows: filteredMvrs.map((m) => [
          m.siteNumber,
          trialById.get(m.trialId)?.protocolCode || m.trialId,
          m.visitType,
          m.craName,
          m.visitDate,
          m.openFindings,
          m.status,
          m.summary,
        ]),
      },
    ]);
  };

  const mvrLocked = editingMvr?.status === 'Signed Off' && userRole !== 'sponsor_lead';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Regulatory Documents &amp; Monitoring Reports
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Essential eTMF binder compliance, IRB expirations, and CRA monitoring visit sign-offs.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('docs')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === 'docs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            eTMF Documents ({regulatoryDocs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mvr')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === 'mvr' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monitoring Reports ({monitoringReports.length})
          </button>
        </div>
      </div>

      {subTab === 'docs' && (
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              {expirationAlerts.expired.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              ) : (
                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
              )}
              <h2 className="text-sm font-semibold text-slate-900">
                Automated Regulatory Expiration Watchlist
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600">
              <span>
                Expired:{' '}
                <strong className="font-mono-tabular text-red-700">
                  {expirationAlerts.expired.length}
                </strong>
              </span>
              <span>
                Expiring &le;30d:{' '}
                <strong className="font-mono-tabular text-amber-700">
                  {expirationAlerts.within30.length}
                </strong>
              </span>
              <span>
                Expiring 31–60d:{' '}
                <strong className="font-mono-tabular text-blue-700">
                  {expirationAlerts.within60.length}
                </strong>
              </span>
            </div>
          </div>

          {expirationAlerts.watchlist.length === 0 ? (
            <p className="text-xs text-slate-500">
              No regulatory documents are expired or expiring within the next 60 days.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
              {expirationAlerts.watchlist.map(({ doc: alertDoc, daysDiff, bucket }) => (
                <div
                  key={alertDoc.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        {alertDoc.siteNumber}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono-tabular text-slate-600">
                        {trialById.get(alertDoc.trialId)?.protocolCode || '—'}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-medium text-slate-900 truncate">{alertDoc.title}</span>
                      <span className="font-mono-tabular text-slate-500">({alertDoc.version})</span>
                    </div>
                    <p className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                      {bucket} ·{' '}
                      {daysDiff < 0
                        ? `${Math.abs(daysDiff)}d overdue (expired ${alertDoc.expirationDate})`
                        : alertDoc.expirationDate
                        ? `Due ${alertDoc.expirationDate} (${daysDiff}d remaining)`
                        : 'Flagged Expiring'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <StatusText
                      value={daysDiff < 0 ? 'Expired' : 'Expiring'}
                    />
                    <button
                      type="button"
                      onClick={() => openDocDrawer(alertDoc)}
                      className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 whitespace-nowrap"
                    >
                      Renew / Update
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {subTab === 'docs' ? (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', ...DOC_STATUSES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setDocFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    docFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All Documents' : st}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', ...MVR_STATUSES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setMvrFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    mvrFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All Visits' : st}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, site, CRA..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md"
              />
            </div>
            <ExportMenu
              moduleName="Regulatory & MVR"
              onExportCsv={handleExportCsv}
              onExportJson={handleExportJson}
              onExportFullBundle={handleExportRegulatoryBundle}
              fullBundleLabel="eTMF & MVR Dossier (CSV)"
              disabled={subTab === 'docs' ? filteredDocs.length === 0 : filteredMvrs.length === 0}
            />
          </div>
        </div>

        {subTab === 'docs' ? (
          filteredDocs.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <h3 className="text-base font-semibold text-slate-900">No regulatory documents tracked</h3>
              <p className="text-sm text-slate-500 mt-1">
                Add IRB approvals, Form FDA 1572 filings, and ICF versions to monitor readiness.
              </p>
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Add Regulatory Document
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4 whitespace-nowrap">Site #</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Protocol</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                    <th className="py-2.5 px-4">Document Title</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Version</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Expiration</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredDocs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                        {d.siteNumber}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                        {trialById.get(d.trialId)?.protocolCode || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{d.category}</td>
                      <td className="py-3 px-4 font-medium text-slate-900">{d.title}</td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                        {d.version}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText value={d.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                        {d.expirationDate || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDocDrawer(d)}
                          className="text-xs font-medium text-blue-700 hover:underline"
                        >
                          Update
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredMvrs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <h3 className="text-base font-semibold text-slate-900">No monitoring visit reports</h3>
            <p className="text-sm text-slate-500 mt-1">
              Schedule or submit SQV, SIV, IMV, and COV site monitoring reports.
            </p>
            <button
              type="button"
              onClick={onOpenCreate}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              File Monitoring Report
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Site #</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Protocol</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Visit</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">CRA Monitor</th>
                  <th className="py-2.5 px-4">Findings Summary</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Findings</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Visit Date</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredMvrs.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                      {m.siteNumber}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                      {trialById.get(m.trialId)?.protocolCode || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-medium text-slate-800 whitespace-nowrap">
                      {m.visitType}
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{m.craName}</td>
                    <td className="py-3 px-4 max-w-md text-slate-600 line-clamp-1">{m.summary}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                      {m.openFindings}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText value={m.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                      {m.visitDate}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openMvrDrawer(m)}
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create Drawer */}
      <SlideOverDrawer
        open={createOpen}
        onClose={onCloseCreate}
        title={subTab === 'docs' ? 'Add Regulatory eTMF Document' : 'File Monitoring Visit Report'}
        subtitle={subTab === 'docs' ? 'Essential Trial Master File' : 'CRA Site Oversight'}
      >
        {subTab === 'docs' ? (
          <form onSubmit={handleCreateDoc} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
                <select
                  required
                  value={effectiveDocTrialId}
                  onChange={(e) => setDocTrialId(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {trials.map((t) => (
                    <option key={t.id} value={t.id}>{t.protocolCode}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Site Number</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.SITE_NUMBER_MAX}
                  value={docSiteNum}
                  onChange={(e) => setDocSiteNum(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value as RegDocCategory)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {DOC_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Version</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.REG_VERSION_MAX}
                  value={docVersion}
                  onChange={(e) => setDocVersion(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Document Title</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.REG_TITLE_MAX}
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="IRB Continuing Review Approval Letter"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={docStatus}
                  onChange={(e) => setDocStatus(e.target.value as RegDocStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {DOC_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Expiration Date (optional)
                </label>
                <input
                  type="date"
                  value={docExpDate}
                  onChange={(e) => setDocExpDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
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
                disabled={submitting || !effectiveDocTrialId}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Add Document'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateMvr} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
                <select
                  required
                  value={effectiveMvrTrialId}
                  onChange={(e) => setMvrTrialId(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {trials.map((t) => (
                    <option key={t.id} value={t.id}>{t.protocolCode}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Site Number</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.SITE_NUMBER_MAX}
                  value={mvrSiteNum}
                  onChange={(e) => setMvrSiteNum(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Visit Type</label>
                <select
                  value={mvrType}
                  onChange={(e) => setMvrType(e.target.value as MonitorVisitType)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {VISIT_TYPES.map((vt) => (
                    <option key={vt} value={vt}>{vt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Visit Date</label>
                <input
                  type="date"
                  required
                  value={mvrDate}
                  onChange={(e) => setMvrDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Open Findings</label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={mvrFindings}
                  onChange={(e) => setMvrFindings(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">CRA Monitor Name</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                  value={mvrCra}
                  onChange={(e) => setMvrCra(e.target.value)}
                  placeholder="Claire Bennett, CCRP"
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Report Status</label>
                <select
                  value={mvrStatus}
                  onChange={(e) => setMvrStatus(e.target.value as MonitorReportStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {MVR_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Monitoring Summary &amp; Action Items
              </label>
              <textarea
                required
                rows={3}
                maxLength={SCHEMA_LIMITS.MVR_SUMMARY_MAX}
                value={mvrSummary}
                onChange={(e) => setMvrSummary(e.target.value)}
                placeholder="SDV coverage, IP reconciliation, and regulatory binder findings..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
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
                disabled={submitting || !effectiveMvrTrialId}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Filing...' : 'File Report'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Edit Document Drawer */}
      <SlideOverDrawer
        open={Boolean(editingDoc)}
        onClose={() => setEditingDoc(null)}
        title={editingDoc ? editingDoc.category : 'Regulatory Document'}
        subtitle={editingDoc ? `${editingDoc.siteNumber} · ${editingDoc.version}` : undefined}
      >
        {editingDoc && (
          <form onSubmit={handleEditDoc} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Document Title</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.REG_TITLE_MAX}
                value={editDocTitle}
                onChange={(e) => setEditDocTitle(e.target.value)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Version</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.REG_VERSION_MAX}
                  value={editDocVersion}
                  onChange={(e) => setEditDocVersion(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editDocStatus}
                  onChange={(e) => setEditDocStatus(e.target.value as RegDocStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {DOC_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Expiration</label>
                <input
                  type="date"
                  value={editDocExp}
                  onChange={(e) => setEditDocExp(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Document'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Edit MVR Drawer */}
      <SlideOverDrawer
        open={Boolean(editingMvr)}
        onClose={() => setEditingMvr(null)}
        title={editingMvr ? `${editingMvr.visitType} Report — ${editingMvr.siteNumber}` : 'Monitoring Report'}
        subtitle={editingMvr ? `${editingMvr.craName} · ${editingMvr.visitDate}` : undefined}
      >
        {editingMvr && (
          <form onSubmit={handleEditMvr} className="space-y-4">
            {mvrLocked && (
              <div className="p-3 border border-amber-200 bg-amber-50 rounded-md text-xs text-amber-900">
                This monitoring report is Signed Off and locked. Only a Sponsor Lead can amend signed-off reports.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Open Findings</label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  disabled={mvrLocked}
                  value={editMvrFindings}
                  onChange={(e) => setEditMvrFindings(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Report Status</label>
                <select
                  disabled={mvrLocked}
                  value={editMvrStatus}
                  onChange={(e) => setEditMvrStatus(e.target.value as MonitorReportStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {MVR_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Summary</label>
              <textarea
                required
                rows={4}
                disabled={mvrLocked}
                maxLength={SCHEMA_LIMITS.MVR_SUMMARY_MAX}
                value={editMvrSummary}
                onChange={(e) => setEditMvrSummary(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingMvr(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || mvrLocked}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Report'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      <ESignatureModal
        open={Boolean(eSignRequest)}
        onClose={() => setESignRequest(null)}
        title={eSignRequest?.title || 'Monitoring Report Sign-Off'}
        actionSummary={eSignRequest?.actionSummary || ''}
        defaultMeaning="CRA Monitoring Sign-Off"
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
