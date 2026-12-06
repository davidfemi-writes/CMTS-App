import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  AuditActor,
  createAdverseEvent,
  createDeviation,
  recordAuditLog,
  SignatureMetadata,
  updateAdverseEvent,
  updateDeviation,
} from '../lib/ctmsService';
import { downloadCsv, downloadJson, downloadMultiSectionCsv } from '../lib/csvExport';
import { usePrivacy } from '../lib/privacyContext';
import {
  AdverseEvent,
  AeReviewStatus,
  CausalityType,
  CtcaeGrade,
  DeviationCategory,
  DeviationSeverity,
  DeviationStatus,
  MemberRole,
  ProtocolDeviation,
  ROLE_LABELS,
  SCHEMA_LIMITS,
  SeriousnessType,
  Subject,
  Trial,
} from '../types/ctms';
import { ESignatureModal } from './ESignatureModal';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';
import { StatusText } from './StatusText';

interface SafetyViewProps {
  workspaceId: string;
  uid: string;
  actor: AuditActor;
  userRole: MemberRole;
  trials: Trial[];
  subjects: Subject[];
  adverseEvents: AdverseEvent[];
  deviations: ProtocolDeviation[];
  selectedTrialId: string;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const GRADES: CtcaeGrade[] = ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5'];
const CAUSALITIES: CausalityType[] = ['Unrelated', 'Unlikely', 'Possible', 'Probable', 'Definite'];
const AE_STATUSES: AeReviewStatus[] = ['Open', 'Under Review', 'Reported to IRB', 'Resolved'];
const DEV_CATEGORIES: DeviationCategory[] = [
  'Informed Consent',
  'Visit Window',
  'Dosing',
  'Inclusion/Exclusion',
  'Lab Assessment',
];
const DEV_SEVERITIES: DeviationSeverity[] = ['Minor', 'Major', 'Critical'];
const DEV_STATUSES: DeviationStatus[] = ['Open', 'CAPA Active', 'Closed'];

export const SafetyView: React.FC<SafetyViewProps> = ({
  workspaceId,
  uid,
  actor,
  userRole,
  trials,
  subjects,
  adverseEvents,
  deviations,
  selectedTrialId,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  onToast,
}) => {
  const { requireStrictReAuthForESign } = usePrivacy();
  const [subTab, setSubTab] = useState<'ae' | 'deviations'>('ae');
  const [aeFilter, setAeFilter] = useState<'ALL' | 'SAE' | 'OPEN' | 'RESOLVED'>('ALL');
  const [devFilter, setDevFilter] = useState<'ALL' | DeviationStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingAe, setEditingAe] = useState<AdverseEvent | null>(null);
  const [editingDev, setEditingDev] = useState<ProtocolDeviation | null>(null);
  const [eSignRequest, setESignRequest] = useState<{
    title: string;
    actionSummary: string;
    onConfirm: (meta: SignatureMetadata) => Promise<void>;
  } | null>(null);

  // Create AE form
  const [aeSubjectId, setAeSubjectId] = useState('');
  const [aeTerm, setAeTerm] = useState('');
  const [aeGrade, setAeGrade] = useState<CtcaeGrade>('Grade 2');
  const [aeSeriousness, setAeSeriousness] = useState<SeriousnessType>('AE');
  const [aeCausality, setAeCausality] = useState<CausalityType>('Possible');
  const [aeOnsetDate, setAeOnsetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [aeDesc, setAeDesc] = useState('');

  // Edit AE form
  const [editAeGrade, setEditAeGrade] = useState<CtcaeGrade>('Grade 2');
  const [editAeSeriousness, setEditAeSeriousness] = useState<SeriousnessType>('AE');
  const [editAeCausality, setEditAeCausality] = useState<CausalityType>('Possible');
  const [editAeStatus, setEditAeStatus] = useState<AeReviewStatus>('Open');
  const [editAeResDate, setEditAeResDate] = useState('');
  const [editAeDesc, setEditAeDesc] = useState('');

  // Create Deviation form
  const [devTrialId, setDevTrialId] = useState('');
  const [devSiteNum, setDevSiteNum] = useState('SITE-101');
  const [devSubjCode, setDevSubjCode] = useState('SUBJ-101-001');
  const [devCat, setDevCat] = useState<DeviationCategory>('Visit Window');
  const [devSev, setDevSev] = useState<DeviationSeverity>('Minor');
  const [devDate, setDevDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [devCapa, setDevCapa] = useState('');

  // Edit Deviation form
  const [editDevSev, setEditDevSev] = useState<DeviationSeverity>('Minor');
  const [editDevStatus, setEditDevStatus] = useState<DeviationStatus>('Open');
  const [editDevCapa, setEditDevCapa] = useState('');

  const trialById = useMemo(() => {
    const map = new Map<string, Trial>();
    for (const t of trials) map.set(t.id, t);
    return map;
  }, [trials]);

  const scopedSubjects = useMemo(() => {
    if (selectedTrialId === 'ALL') return subjects;
    return subjects.filter((s) => s.trialId === selectedTrialId);
  }, [subjects, selectedTrialId]);

  const effectiveAeSubjectId = aeSubjectId || scopedSubjects[0]?.id || '';
  const effectiveDevTrialId =
    devTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');

  const filteredAes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return adverseEvents.filter((ae) => {
      if (selectedTrialId !== 'ALL' && ae.trialId !== selectedTrialId) return false;
      if (aeFilter === 'SAE' && ae.seriousness !== 'SAE') return false;
      if (aeFilter === 'OPEN' && ae.reviewStatus === 'Resolved') return false;
      if (aeFilter === 'RESOLVED' && ae.reviewStatus !== 'Resolved') return false;
      if (!q) return true;
      return (
        ae.term.toLowerCase().includes(q) ||
        ae.subjectCode.toLowerCase().includes(q) ||
        ae.siteNumber.toLowerCase().includes(q)
      );
    });
  }, [adverseEvents, selectedTrialId, aeFilter, searchQuery]);

  const filteredDevs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deviations.filter((d) => {
      if (selectedTrialId !== 'ALL' && d.trialId !== selectedTrialId) return false;
      if (devFilter !== 'ALL' && d.status !== devFilter) return false;
      if (!q) return true;
      return (
        d.subjectCode.toLowerCase().includes(q) ||
        d.siteNumber.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.capaNotes.toLowerCase().includes(q)
      );
    });
  }, [deviations, selectedTrialId, devFilter, searchQuery]);

  const handleCreateAe = async (e: React.FormEvent) => {
    e.preventDefault();
    const subj = subjects.find((s) => s.id === effectiveAeSubjectId);
    if (!subj) {
      onToast('error', 'Screen a subject before logging an adverse event.');
      return;
    }
    setSubmitting(true);
    try {
      const reviewStatus = aeSeriousness === 'SAE' ? 'Under Review' : 'Open';
      const id = await createAdverseEvent(workspaceId, uid, {
        trialId: subj.trialId,
        subjectId: subj.id,
        subjectCode: subj.subjectCode,
        siteNumber: subj.siteNumber,
        term: aeTerm,
        ctcaeGrade: aeGrade,
        seriousness: aeSeriousness,
        causality: aeCausality,
        onsetDate: aeOnsetDate,
        resolutionDate: '',
        reviewStatus,
        description: aeDesc,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Safety & Deviations',
        action: 'CREATE',
        entityType: 'AdverseEvent',
        entityId: id,
        summary: `Logged ${aeSeriousness} "${aeTerm}" (${aeGrade}) for ${subj.subjectCode} at ${subj.siteNumber}.`,
      });
      onToast('success', `${aeSeriousness} logged for ${subj.subjectCode}.`);
      setAeTerm('');
      setAeDesc('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to log adverse event.');
    } finally {
      setSubmitting(false);
    }
  };

  const openAeDrawer = (ae: AdverseEvent) => {
    setEditingAe(ae);
    setEditAeGrade(ae.ctcaeGrade);
    setEditAeSeriousness(ae.seriousness);
    setEditAeCausality(ae.causality);
    setEditAeStatus(ae.reviewStatus);
    setEditAeResDate(ae.resolutionDate);
    setEditAeDesc(ae.description);
  };

  const handleEditAe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAe) return;
    setSubmitting(true);
    try {
      await updateAdverseEvent(workspaceId, editingAe.id, {
        ctcaeGrade: editAeGrade,
        seriousness: editAeSeriousness,
        causality: editAeCausality,
        resolutionDate: editAeResDate,
        reviewStatus: editAeStatus,
        description: editAeDesc,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Safety & Deviations',
        action: editAeStatus === 'Resolved' ? 'CLOSE' : 'UPDATE',
        entityType: 'AdverseEvent',
        entityId: editingAe.id,
        summary: `Updated ${editAeSeriousness} "${editingAe.term}" for ${editingAe.subjectCode} to ${editAeStatus} (${editAeGrade}).`,
      });
      onToast('success', 'Safety event updated.');
      setEditingAe(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update safety event.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateDev = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveDevTrialId) {
      onToast('error', 'Create a protocol before logging a deviation.');
      return;
    }
    setSubmitting(true);
    try {
      const id = await createDeviation(workspaceId, uid, {
        trialId: effectiveDevTrialId,
        siteNumber: devSiteNum,
        subjectCode: devSubjCode,
        category: devCat,
        severity: devSev,
        detectedDate: devDate,
        status: 'Open',
        capaNotes: devCapa,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Safety & Deviations',
        action: 'CREATE',
        entityType: 'ProtocolDeviation',
        entityId: id,
        summary: `Logged ${devSev} ${devCat} deviation for ${devSubjCode} at ${devSiteNum}.`,
      });
      onToast('success', 'Protocol deviation recorded.');
      setDevCapa('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to record deviation.');
    } finally {
      setSubmitting(false);
    }
  };

  const openDevDrawer = (d: ProtocolDeviation) => {
    setEditingDev(d);
    setEditDevSev(d.severity);
    setEditDevStatus(d.status);
    setEditDevCapa(d.capaNotes);
  };

  const persistEditDev = async (signatureMeta?: SignatureMetadata) => {
    if (!editingDev) return;
    setSubmitting(true);
    try {
      await updateDeviation(workspaceId, editingDev.id, {
        severity: editDevSev,
        status: editDevStatus,
        capaNotes: editDevCapa,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Safety & Deviations',
        action: editDevStatus === 'Closed' ? 'CLOSE' : 'UPDATE',
        entityType: 'ProtocolDeviation',
        entityId: editingDev.id,
        summary: `${editDevStatus === 'Closed' ? 'Closed' : 'Updated'} ${editDevSev} ${editingDev.category} deviation for ${editingDev.subjectCode} (${editDevStatus}).`,
        signatureMeaning: signatureMeta?.signatureMeaning,
        reasonForChange: signatureMeta?.reasonForChange,
      });
      onToast('success', 'Protocol deviation updated.');
      setEditingDev(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update deviation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditDev = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDev) return;
    if (editDevStatus === 'Closed' && editingDev.status !== 'Closed') {
      setESignRequest({
        title: `Sign & Close Deviation CAPA · ${editingDev.subjectCode}`,
        actionSummary: `Close ${editDevSev} ${editingDev.category} protocol deviation for ${editingDev.subjectCode} (${editingDev.siteNumber}).`,
        onConfirm: persistEditDev,
      });
      return;
    }
    await persistEditDev();
  };

  const handleExportCsv = () => {
    if (subTab === 'ae') {
      downloadCsv(
        'meridian-adverse-events.csv',
        ['Subject', 'Site #', 'Protocol', 'Term', 'CTCAE Grade', 'Seriousness', 'Causality', 'Onset', 'Review Status'],
        filteredAes.map((ae) => [
          ae.subjectCode,
          ae.siteNumber,
          trialById.get(ae.trialId)?.protocolCode || ae.trialId,
          ae.term,
          ae.ctcaeGrade,
          ae.seriousness,
          ae.causality,
          ae.onsetDate,
          ae.reviewStatus,
        ])
      );
    } else {
      downloadCsv(
        'meridian-protocol-deviations.csv',
        ['Subject', 'Site #', 'Protocol', 'Category', 'Severity', 'Detected Date', 'Status', 'CAPA Notes'],
        filteredDevs.map((d) => [
          d.subjectCode,
          d.siteNumber,
          trialById.get(d.trialId)?.protocolCode || d.trialId,
          d.category,
          d.severity,
          d.detectedDate,
          d.status,
          d.capaNotes,
        ])
      );
    }
  };

  const handleExportJson = () => {
    if (subTab === 'ae') {
      downloadJson('meridian-adverse-events.json', {
        exportedAt: new Date().toISOString(),
        adverseEvents: filteredAes.map((ae) => ({
          subjectCode: ae.subjectCode,
          siteNumber: ae.siteNumber,
          protocolCode: trialById.get(ae.trialId)?.protocolCode || ae.trialId,
          term: ae.term,
          ctcaeGrade: ae.ctcaeGrade,
          seriousness: ae.seriousness,
          causality: ae.causality,
          onsetDate: ae.onsetDate,
          resolutionDate: ae.resolutionDate,
          reviewStatus: ae.reviewStatus,
          description: ae.description,
        })),
      });
    } else {
      downloadJson('meridian-protocol-deviations.json', {
        exportedAt: new Date().toISOString(),
        deviations: filteredDevs.map((d) => ({
          subjectCode: d.subjectCode,
          siteNumber: d.siteNumber,
          protocolCode: trialById.get(d.trialId)?.protocolCode || d.trialId,
          category: d.category,
          severity: d.severity,
          detectedDate: d.detectedDate,
          status: d.status,
          capaNotes: d.capaNotes,
        })),
      });
    }
  };

  const handleExportSafetyBundle = () => {
    downloadMultiSectionCsv('meridian-safety-and-capa-dossier.csv', [
      {
        title: 'Adverse Events (AE/SAE)',
        headers: ['Subject', 'Site #', 'Protocol', 'Term', 'CTCAE', 'Seriousness', 'Causality', 'Onset', 'Resolution', 'Status', 'Narrative'],
        rows: filteredAes.map((ae) => [
          ae.subjectCode,
          ae.siteNumber,
          trialById.get(ae.trialId)?.protocolCode || ae.trialId,
          ae.term,
          ae.ctcaeGrade,
          ae.seriousness,
          ae.causality,
          ae.onsetDate,
          ae.resolutionDate || 'Ongoing',
          ae.reviewStatus,
          ae.description,
        ]),
      },
      {
        title: 'Protocol Deviations & CAPA',
        headers: ['Subject', 'Site #', 'Protocol', 'Category', 'Severity', 'Detected Date', 'Status', 'CAPA Notes'],
        rows: filteredDevs.map((d) => [
          d.subjectCode,
          d.siteNumber,
          trialById.get(d.trialId)?.protocolCode || d.trialId,
          d.category,
          d.severity,
          d.detectedDate,
          d.status,
          d.capaNotes,
        ]),
      },
    ]);
  };

  const aeLocked = editingAe?.reviewStatus === 'Resolved' && userRole !== 'sponsor_lead';
  const devLocked = editingDev?.status === 'Closed' && userRole !== 'sponsor_lead';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Safety Events (AE/SAE) &amp; Protocol Deviations
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            CTCAE v5 adverse event grading, serious event escalation, and CAPA deviation logs.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('ae')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === 'ae' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Adverse Events ({adverseEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('deviations')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === 'deviations'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Deviations ({deviations.length})
          </button>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {subTab === 'ae' ? (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'ALL', label: 'All Events' },
                  { id: 'SAE', label: 'Serious (SAE)' },
                  { id: 'OPEN', label: 'Open Review' },
                  { id: 'RESOLVED', label: 'Resolved' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAeFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    aeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', ...DEV_STATUSES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setDevFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    devFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'All Deviations' : st}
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
                placeholder="Search term, subject, site..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md"
              />
            </div>
            <ExportMenu
              moduleName="Safety & Deviations"
              onExportCsv={handleExportCsv}
              onExportJson={handleExportJson}
              onExportFullBundle={handleExportSafetyBundle}
              fullBundleLabel="Safety & CAPA Dossier (CSV)"
              disabled={subTab === 'ae' ? filteredAes.length === 0 : filteredDevs.length === 0}
            />
          </div>
        </div>

        {subTab === 'ae' ? (
          filteredAes.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <h3 className="text-base font-semibold text-slate-900">No adverse events recorded</h3>
              <p className="text-sm text-slate-500 mt-1">
                Report an AE or Serious Adverse Event (SAE) for medical monitor review.
              </p>
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Report AE / SAE
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4 whitespace-nowrap">Subject</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Site #</th>
                    <th className="py-2.5 px-4">Adverse Event Term</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Type</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">CTCAE</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Causality</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Review Status</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Onset</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredAes.map((ae) => (
                    <tr key={ae.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                        {ae.subjectCode}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                        {ae.siteNumber}
                      </td>
                      <td className="py-3 px-4 max-w-sm">
                        <p className="font-medium text-slate-900">{ae.term}</p>
                        {ae.description && (
                          <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{ae.description}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText
                          value={ae.seriousness}
                          toneOverride={ae.seriousness === 'SAE' ? 'critical' : 'neutral'}
                        />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText value={ae.ctcaeGrade} />
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{ae.causality}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText value={ae.reviewStatus} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                        {ae.onsetDate}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openAeDrawer(ae)}
                          className="text-xs font-medium text-blue-700 hover:underline"
                        >
                          Assess
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredDevs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <h3 className="text-base font-semibold text-slate-900">No protocol deviations logged</h3>
            <p className="text-sm text-slate-500 mt-1">
              Document protocol deviations and Corrective and Preventive Action (CAPA) notes here.
            </p>
            <button
              type="button"
              onClick={onOpenCreate}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Log Deviation
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Subject</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Site #</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Severity</th>
                  <th className="py-2.5 px-4">CAPA Remediation</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Detected</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredDevs.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                      {d.subjectCode}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                      {d.siteNumber}
                    </td>
                    <td className="py-3 px-4 text-slate-900 font-medium whitespace-nowrap">
                      {d.category}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText value={d.severity} />
                    </td>
                    <td className="py-3 px-4 max-w-md text-slate-600 line-clamp-1">{d.capaNotes}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText value={d.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                      {d.detectedDate}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openDevDrawer(d)}
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        CAPA
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create Drawer (adapts to active subTab AE vs Deviation) */}
      <SlideOverDrawer
        open={createOpen}
        onClose={onCloseCreate}
        title={subTab === 'ae' ? 'Report Adverse Event (AE / SAE)' : 'Log Protocol Deviation'}
        subtitle={subTab === 'ae' ? 'CTCAE v5 Safety Reporting' : 'CAPA & Deviation Management'}
      >
        {subTab === 'ae' ? (
          <form onSubmit={handleCreateAe} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                required
                value={effectiveAeSubjectId}
                onChange={(e) => setAeSubjectId(e.target.value)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {scopedSubjects.length === 0 ? (
                  <option value="">No screened subjects available</option>
                ) : (
                  scopedSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subjectCode} · {s.siteNumber}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                MedDRA / Clinical Event Term
              </label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.AE_TERM_MAX}
                value={aeTerm}
                onChange={(e) => setAeTerm(e.target.value)}
                placeholder="Febrile Neutropenia"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Seriousness</label>
                <select
                  value={aeSeriousness}
                  onChange={(e) => setAeSeriousness(e.target.value as SeriousnessType)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="AE">AE (Non-Serious)</option>
                  <option value="SAE">SAE (Serious)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">CTCAE Grade</label>
                <select
                  value={aeGrade}
                  onChange={(e) => setAeGrade(e.target.value as CtcaeGrade)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {GRADES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Causality</label>
                <select
                  value={aeCausality}
                  onChange={(e) => setAeCausality(e.target.value as CausalityType)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {CAUSALITIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Onset Date</label>
              <input
                type="date"
                required
                value={aeOnsetDate}
                onChange={(e) => setAeOnsetDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Narrative</label>
              <textarea
                rows={3}
                maxLength={SCHEMA_LIMITS.AE_DESC_MAX}
                value={aeDesc}
                onChange={(e) => setAeDesc(e.target.value)}
                placeholder="Clinical presentation, hospitalization details, and action taken with study drug..."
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
                disabled={submitting || !effectiveAeSubjectId}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit Safety Event'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateDev} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                required
                value={effectiveDevTrialId}
                onChange={(e) => setDevTrialId(e.target.value)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {trials.map((t) => (
                  <option key={t.id} value={t.id}>{t.protocolCode}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Site Number</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.SITE_NUMBER_MAX}
                  value={devSiteNum}
                  onChange={(e) => setDevSiteNum(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject ID</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.SUBJECT_CODE_MAX}
                  value={devSubjCode}
                  onChange={(e) => setDevSubjCode(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={devCat}
                  onChange={(e) => setDevCat(e.target.value as DeviationCategory)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {DEV_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Severity</label>
                <select
                  value={devSev}
                  onChange={(e) => setDevSev(e.target.value as DeviationSeverity)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {DEV_SEVERITIES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Detected Date</label>
                <input
                  type="date"
                  required
                  value={devDate}
                  onChange={(e) => setDevDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Root Cause &amp; CAPA Plan
              </label>
              <textarea
                required
                rows={3}
                maxLength={SCHEMA_LIMITS.CAPA_NOTES_MAX}
                value={devCapa}
                onChange={(e) => setDevCapa(e.target.value)}
                placeholder="Describe deviation root cause and corrective/preventive actions..."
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
                disabled={submitting || !effectiveDevTrialId}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Log Deviation'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Edit AE Drawer */}
      <SlideOverDrawer
        open={Boolean(editingAe)}
        onClose={() => setEditingAe(null)}
        title={editingAe ? editingAe.term : 'Safety Event'}
        subtitle={editingAe ? `${editingAe.subjectCode} · ${editingAe.siteNumber}` : undefined}
      >
        {editingAe && (
          <form onSubmit={handleEditAe} className="space-y-4">
            {aeLocked && (
              <div className="p-3 border border-amber-200 bg-amber-50 rounded-md text-xs text-amber-900">
                This event is Resolved and locked. Only a Sponsor Lead may amend resolved safety records.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Seriousness</label>
                <select
                  disabled={aeLocked}
                  value={editAeSeriousness}
                  onChange={(e) => setEditAeSeriousness(e.target.value as SeriousnessType)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  <option value="AE">AE</option>
                  <option value="SAE">SAE</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">CTCAE Grade</label>
                <select
                  disabled={aeLocked}
                  value={editAeGrade}
                  onChange={(e) => setEditAeGrade(e.target.value as CtcaeGrade)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {GRADES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Causality</label>
                <select
                  disabled={aeLocked}
                  value={editAeCausality}
                  onChange={(e) => setEditAeCausality(e.target.value as CausalityType)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {CAUSALITIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Review Status</label>
                <select
                  disabled={aeLocked}
                  value={editAeStatus}
                  onChange={(e) => setEditAeStatus(e.target.value as AeReviewStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {AE_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Resolution Date</label>
                <input
                  type="date"
                  disabled={aeLocked}
                  value={editAeResDate}
                  onChange={(e) => setEditAeResDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Narrative &amp; Follow-Up</label>
              <textarea
                rows={4}
                disabled={aeLocked}
                maxLength={SCHEMA_LIMITS.AE_DESC_MAX}
                value={editAeDesc}
                onChange={(e) => setEditAeDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingAe(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || aeLocked}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Assessment'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Edit Deviation Drawer */}
      <SlideOverDrawer
        open={Boolean(editingDev)}
        onClose={() => setEditingDev(null)}
        title={editingDev ? `${editingDev.category} Deviation` : 'Protocol Deviation'}
        subtitle={editingDev ? `${editingDev.subjectCode} · ${editingDev.siteNumber}` : undefined}
      >
        {editingDev && (
          <form onSubmit={handleEditDev} className="space-y-4">
            {devLocked && (
              <div className="p-3 border border-amber-200 bg-amber-50 rounded-md text-xs text-amber-900">
                This deviation is Closed. Only a Sponsor Lead can amend closed CAPA records.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Severity</label>
                <select
                  disabled={devLocked}
                  value={editDevSev}
                  onChange={(e) => setEditDevSev(e.target.value as DeviationSeverity)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {DEV_SEVERITIES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">CAPA Status</label>
                <select
                  disabled={devLocked}
                  value={editDevStatus}
                  onChange={(e) => setEditDevStatus(e.target.value as DeviationStatus)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                >
                  {DEV_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">CAPA Notes</label>
              <textarea
                required
                rows={4}
                disabled={devLocked}
                maxLength={SCHEMA_LIMITS.CAPA_NOTES_MAX}
                value={editDevCapa}
                onChange={(e) => setEditDevCapa(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingDev(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || devLocked}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save CAPA'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      <ESignatureModal
        open={Boolean(eSignRequest)}
        onClose={() => setESignRequest(null)}
        title={eSignRequest?.title || 'CAPA Closure Signature'}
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
