import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Plus, Search, ShieldCheck, Sparkles, UserX } from 'lucide-react';
import {
  AuditActor,
  createDelegationEntry,
  executeParticipantPrivacyRedaction,
  recordAuditLog,
  recordPrivacyAttestation,
  SignatureMetadata,
  updateDelegationEntry,
  upsertWorkspacePrivacyPolicy,
} from '../lib/ctmsService';
import { downloadCsv, downloadJson } from '../lib/csvExport';
import { usePrivacy } from '../lib/privacyContext';
import { seedEClinProOperationsSample } from '../lib/seedSamplePortfolio';
import {
  AuditAction,
  AuditLogEntry,
  ClinicalSite,
  DataRetentionYearsOption,
  DelegationEntry,
  DoaStatus,
  EConsentRecord,
  GdprDpiaStatus,
  HipaaBaaStatus,
  IdleTimeoutOption,
  MemberRole,
  PRIVACY_POLICY_VERSION,
  ROLE_LABELS,
  SCHEMA_LIMITS,
  Subject,
  SubjectVisit,
  Trial,
  UserPrivateInfo,
  VisitReminder,
  VolunteerCandidate,
  WorkspacePrivacyPolicy,
} from '../types/ctms';
import { ESignatureModal } from './ESignatureModal';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';
import { StatusText } from './StatusText';

export type ComplianceSubTab = 'audit_trail' | 'doa' | 'privacy';

interface ComplianceViewProps {
  workspaceId: string;
  workspaceName: string;
  uid: string;
  actor: AuditActor;
  userRole: MemberRole;
  privateInfo: UserPrivateInfo | null;
  onPrivateInfoUpdated: (attestedIso: string, version: string) => void;
  privacyPolicy: WorkspacePrivacyPolicy | null;
  trials: Trial[];
  sites: ClinicalSite[];
  subjects: Subject[];
  visits: SubjectVisit[];
  visitReminders: VisitReminder[];
  eConsentRecords: EConsentRecord[];
  volunteers: VolunteerCandidate[];
  auditLogs: AuditLogEntry[];
  delegationEntries: DelegationEntry[];
  selectedTrialId: string;
  activeSubTab: ComplianceSubTab;
  onChangeSubTab: (tab: ComplianceSubTab) => void;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const DOA_STATUSES: DoaStatus[] = ['Pending Sign-Off', 'Active', 'Revoked'];
const AUDIT_ACTIONS: AuditAction[] = [
  'CREATE',
  'UPDATE',
  'SIGN_OFF',
  'APPROVE',
  'DISBURSE',
  'CLOSE',
  'CONVERT',
  'EXPORT',
  'REDACT',
  'ATTEST',
  'LOCK',
];
const IDLE_TIMEOUT_OPTIONS: IdleTimeoutOption[] = [5, 15, 30, 60];
const RETENTION_YEAR_OPTIONS: DataRetentionYearsOption[] = [5, 7, 15, 25];

function formatAuditTimestamp(log: AuditLogEntry): string {
  if (!log.createdAt || typeof log.createdAt.toDate !== 'function') return 'Pending server timestamp';
  return `${log.createdAt.toDate().toISOString().replace('T', ' ').slice(0, 19)} UTC`;
}

export const ComplianceView: React.FC<ComplianceViewProps> = ({
  workspaceId,
  workspaceName,
  uid,
  actor,
  userRole,
  privateInfo,
  onPrivateInfoUpdated,
  privacyPolicy,
  trials,
  sites,
  subjects,
  visits,
  visitReminders,
  eConsentRecords,
  volunteers,
  auditLogs,
  delegationEntries,
  selectedTrialId,
  activeSubTab,
  onChangeSubTab,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  onToast,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const isSponsorLead = userRole === 'sponsor_lead';
  const isLeadOrPi = userRole === 'sponsor_lead' || userRole === 'pi';
  const { requireStrictReAuthForESign } = usePrivacy();

  const [searchQuery, setSearchQuery] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('ALL');
  const [actionFilter, setActionFilter] = useState<'ALL' | AuditAction>('ALL');
  const [doaFilter, setDoaFilter] = useState<'ALL' | DoaStatus>('ALL');
  const [submitting, setSubmitting] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);

  // Create DOA form
  const [trialId, setTrialId] = useState('');
  const [siteNumber, setSiteNumber] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('Sub-Investigator');
  const [delegatedDuties, setDelegatedDuties] = useState('');
  const [startDate, setStartDate] = useState(() => todayIso);
  const [endDate, setEndDate] = useState('');
  const [piApprovedBy, setPiApprovedBy] = useState('');
  const [doaStatus, setDoaStatus] = useState<DoaStatus>('Pending Sign-Off');

  // Edit DOA form
  const [editingEntry, setEditingEntry] = useState<DelegationEntry | null>(null);
  const [editStaffRole, setEditStaffRole] = useState('');
  const [editDuties, setEditDuties] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editPiApprovedBy, setEditPiApprovedBy] = useState('');
  const [editDoaStatus, setEditDoaStatus] = useState<DoaStatus>('Pending Sign-Off');

  // Privacy Policy Form state
  const [idleTimeoutMinutes, setIdleTimeoutMinutes] = useState<IdleTimeoutOption>(
    privacyPolicy?.idleTimeoutMinutes ?? 15
  );
  const [defaultSafeHarborExport, setDefaultSafeHarborExport] = useState<boolean>(
    privacyPolicy?.defaultSafeHarborExport ?? true
  );
  const [requireStrictReAuth, setRequireStrictReAuth] = useState<boolean>(
    privacyPolicy?.requireStrictReAuthForESign ?? false
  );
  const [dataRetentionYears, setDataRetentionYears] = useState<DataRetentionYearsOption>(
    privacyPolicy?.dataRetentionYears ?? 15
  );
  const [dpoContact, setDpoContact] = useState<string>(
    privacyPolicy?.dpoContact ?? 'privacy@meridian-ctms.org'
  );
  const [hipaaBaaStatus, setHipaaBaaStatus] = useState<HipaaBaaStatus>(
    privacyPolicy?.hipaaBaaStatus ?? 'Active'
  );
  const [gdprDpiaStatus, setGdprDpiaStatus] = useState<GdprDpiaStatus>(
    privacyPolicy?.gdprDpiaStatus ?? 'Completed'
  );
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [reAttesting, setReAttesting] = useState(false);

  // Participant Privacy & GDPR Redaction form state
  const [redactTargetType, setRedactTargetType] = useState<'subject' | 'volunteer'>('subject');
  const [redactSubjectId, setRedactSubjectId] = useState('');
  const [redactVolunteerId, setRedactVolunteerId] = useState('');

  // Pending E-Signature modal state
  const [eSignRequest, setESignRequest] = useState<{
    title: string;
    actionSummary: string;
    defaultMeaning: string;
    onConfirm: (meta: SignatureMetadata) => Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (privacyPolicy) {
      setIdleTimeoutMinutes(privacyPolicy.idleTimeoutMinutes);
      setDefaultSafeHarborExport(privacyPolicy.defaultSafeHarborExport);
      setRequireStrictReAuth(privacyPolicy.requireStrictReAuthForESign);
      setDataRetentionYears(privacyPolicy.dataRetentionYears);
      setDpoContact(privacyPolicy.dpoContact);
      setHipaaBaaStatus(privacyPolicy.hipaaBaaStatus);
      setGdprDpiaStatus(privacyPolicy.gdprDpiaStatus);
    }
  }, [privacyPolicy]);

  const trialById = useMemo(() => {
    const map = new Map<string, Trial>();
    for (const t of trials) map.set(t.id, t);
    return map;
  }, [trials]);

  const effectiveTrialId =
    trialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');

  const sitesForTrial = useMemo(
    () => sites.filter((s) => !effectiveTrialId || s.trialId === effectiveTrialId),
    [sites, effectiveTrialId]
  );

  const effectiveSiteNumber = useMemo(() => {
    if (siteNumber && sitesForTrial.some((s) => s.siteNumber === siteNumber)) return siteNumber;
    return sitesForTrial[0]?.siteNumber || 'ALL';
  }, [siteNumber, sitesForTrial]);

  const distinctModules = useMemo(() => {
    const set = new Set<string>();
    for (const log of auditLogs) set.add(log.module);
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLogs
      .filter((log) => {
        if (moduleFilter !== 'ALL' && log.module !== moduleFilter) return false;
        if (actionFilter !== 'ALL' && log.action !== actionFilter) return false;
        if (!q) return true;
        return (
          log.summary.toLowerCase().includes(q) ||
          log.actorName.toLowerCase().includes(q) ||
          log.entityType.toLowerCase().includes(q) ||
          log.entityId.toLowerCase().includes(q) ||
          log.module.toLowerCase().includes(q) ||
          (log.signatureMeaning || '').toLowerCase().includes(q) ||
          (log.reasonForChange || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ta = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
        return tb - ta;
      });
  }, [auditLogs, moduleFilter, actionFilter, searchQuery]);

  const filteredDelegations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return delegationEntries
      .filter((d) => {
        if (selectedTrialId !== 'ALL' && d.trialId !== selectedTrialId) return false;
        if (doaFilter !== 'ALL' && d.status !== doaFilter) return false;
        if (!q) return true;
        const protocol = trialById.get(d.trialId)?.protocolCode || '';
        return (
          d.staffName.toLowerCase().includes(q) ||
          d.staffRole.toLowerCase().includes(q) ||
          d.siteNumber.toLowerCase().includes(q) ||
          d.delegatedDuties.toLowerCase().includes(q) ||
          protocol.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, [delegationEntries, selectedTrialId, doaFilter, searchQuery, trialById]);

  const redactCandidateSubjects = useMemo(() => {
    const sorted = [...subjects].sort((a, b) => {
      const aPref = a.status === 'Withdrawn' || a.status === 'Screen Failed' ? 0 : 1;
      const bPref = b.status === 'Withdrawn' || b.status === 'Screen Failed' ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      return a.subjectCode.localeCompare(b.subjectCode);
    });
    return sorted;
  }, [subjects]);

  const effectiveRedactSubjectId = useMemo(() => {
    if (redactSubjectId && redactCandidateSubjects.some((s) => s.id === redactSubjectId)) {
      return redactSubjectId;
    }
    return redactCandidateSubjects[0]?.id || '';
  }, [redactSubjectId, redactCandidateSubjects]);

  const effectiveRedactVolunteerId = useMemo(() => {
    const activeVols = volunteers.filter((v) => v.initials !== 'REDACTED');
    if (redactVolunteerId && activeVols.some((v) => v.id === redactVolunteerId)) {
      return redactVolunteerId;
    }
    return activeVols[0]?.id || volunteers[0]?.id || '';
  }, [redactVolunteerId, volunteers]);

  const selectedRedactSubject = useMemo(
    () => subjects.find((s) => s.id === effectiveRedactSubjectId) || null,
    [subjects, effectiveRedactSubjectId]
  );

  const selectedRedactVolunteer = useMemo(
    () => volunteers.find((v) => v.id === effectiveRedactVolunteerId) || null,
    [volunteers, effectiveRedactVolunteerId]
  );

  const subjectRedactionImpact = useMemo(() => {
    if (!selectedRedactSubject) return { visits: [], reminders: [], consents: [] };
    return {
      visits: visits.filter((v) => v.subjectId === selectedRedactSubject.id),
      reminders: visitReminders.filter((r) => r.subjectId === selectedRedactSubject.id),
      consents: eConsentRecords.filter((c) => c.subjectId === selectedRedactSubject.id),
    };
  }, [selectedRedactSubject, visits, visitReminders, eConsentRecords]);

  const handleLoadSamples = async () => {
    setSeedingSample(true);
    try {
      await seedEClinProOperationsSample(workspaceId, actor, trials, sites, subjects);
      onToast('success', 'Sample DOA delegation entry and audit trail record loaded.');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to load sample records.');
    } finally {
      setSeedingSample(false);
    }
  };

  const persistCreateDoa = async (signatureMeta?: SignatureMetadata) => {
    setSubmitting(true);
    try {
      const approver =
        doaStatus === 'Active' ? piApprovedBy.trim() || actor.displayName : piApprovedBy.trim();
      const id = await createDelegationEntry(workspaceId, actor, {
        trialId: effectiveTrialId,
        siteNumber: effectiveSiteNumber,
        staffName,
        staffRole,
        delegatedDuties,
        startDate,
        endDate,
        piApprovedBy: approver,
        status: doaStatus,
      });
      if (signatureMeta?.signatureMeaning) {
        await recordAuditLog(workspaceId, actor, {
          module: 'Compliance & DOA',
          action: 'SIGN_OFF',
          entityType: 'DelegationEntry',
          entityId: id,
          summary: `Electronically signed new DOA entry for ${staffName} (${effectiveSiteNumber}).`,
          signatureMeaning: signatureMeta.signatureMeaning,
          reasonForChange: signatureMeta.reasonForChange,
        });
      }
      onToast('success', `Delegation entry logged for ${staffName}.`);
      setStaffName('');
      setDelegatedDuties('');
      setPiApprovedBy('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to save delegation entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateDoa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveTrialId) {
      onToast('error', 'Create a clinical protocol before logging Delegation of Authority entries.');
      return;
    }
    if (doaStatus !== 'Pending Sign-Off' && !isLeadOrPi) {
      onToast('error', 'Only a Sponsor Lead or Principal Investigator can sign off Active or Revoked DOA entries.');
      return;
    }
    if (doaStatus !== 'Pending Sign-Off') {
      setESignRequest({
        title: `Sign Off DOA Entry · ${staffName}`,
        actionSummary: `Approve Delegation of Authority (${doaStatus}) for ${staffName} (${staffRole}) at ${effectiveSiteNumber}`,
        defaultMeaning: 'Delegation of Authority Approval',
        onConfirm: persistCreateDoa,
      });
      return;
    }
    await persistCreateDoa();
  };

  const openEditDoa = (entry: DelegationEntry) => {
    setEditingEntry(entry);
    setEditStaffRole(entry.staffRole);
    setEditDuties(entry.delegatedDuties);
    setEditStartDate(entry.startDate);
    setEditEndDate(entry.endDate);
    setEditPiApprovedBy(entry.piApprovedBy);
    setEditDoaStatus(entry.status);
  };

  const persistEditDoa = async (signatureMeta?: SignatureMetadata) => {
    if (!editingEntry) return;
    setSubmitting(true);
    try {
      const approver =
        editDoaStatus === 'Active'
          ? editPiApprovedBy.trim() || actor.displayName
          : editPiApprovedBy.trim();
      await updateDelegationEntry(
        workspaceId,
        editingEntry.id,
        editingEntry.staffName,
        actor,
        {
          staffRole: editStaffRole,
          delegatedDuties: editDuties,
          startDate: editStartDate,
          endDate: editEndDate,
          piApprovedBy: approver,
          status: editDoaStatus,
        },
        signatureMeta
      );
      onToast('success', `Updated DOA entry for ${editingEntry.staffName}.`);
      setEditingEntry(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update DOA entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditDoa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const oldSigned = editingEntry.status !== 'Pending Sign-Off';
    const newSigned = editDoaStatus !== 'Pending Sign-Off';
    if ((oldSigned || newSigned) && !isLeadOrPi) {
      onToast(
        'error',
        'Only a Sponsor Lead or Principal Investigator can sign off or modify signed DOA records.'
      );
      return;
    }
    if (editDoaStatus === 'Active' || editDoaStatus === 'Revoked') {
      setESignRequest({
        title: `Confirm DOA ${editDoaStatus === 'Revoked' ? 'Revocation' : 'Sign-Off'}`,
        actionSummary: `${editDoaStatus === 'Revoked' ? 'Revoke' : 'Approve'} Delegation of Authority for ${editingEntry.staffName} (${editingEntry.siteNumber})`,
        defaultMeaning: 'Delegation of Authority Approval',
        onConfirm: persistEditDoa,
      });
      return;
    }
    await persistEditDoa();
  };

  const handleSavePrivacyPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSponsorLead) {
      onToast('error', 'Only a Sponsor Lead can modify workspace privacy and retention policies.');
      return;
    }
    if (dpoContact.trim().length < 3) {
      onToast('error', 'Specify a valid Data Protection Officer contact email or desk.');
      return;
    }
    setSavingPolicy(true);
    try {
      await upsertWorkspacePrivacyPolicy(
        workspaceId,
        actor,
        {
          idleTimeoutMinutes,
          defaultSafeHarborExport,
          requireStrictReAuthForESign: requireStrictReAuth,
          dataRetentionYears,
          dpoContact,
          hipaaBaaStatus,
          gdprDpiaStatus,
        },
        privacyPolicy
      );
      onToast('success', 'Workspace privacy & regulatory governance policy saved.');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to save privacy policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleReAttest = async () => {
    setReAttesting(true);
    try {
      const iso = await recordPrivacyAttestation(uid, workspaceId, actor);
      onPrivateInfoUpdated(iso, PRIVACY_POLICY_VERSION);
      onToast('success', `Confidentiality attestation v${PRIVACY_POLICY_VERSION} refreshed.`);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to refresh attestation.');
    } finally {
      setReAttesting(false);
    }
  };

  const handleRequestRedaction = () => {
    if (!isLeadOrPi) {
      onToast('error', 'Only a Sponsor Lead or Principal Investigator can authorize participant privacy redaction.');
      return;
    }
    if (redactTargetType === 'subject') {
      if (!selectedRedactSubject) return;
      setESignRequest({
        title: `Authorize Consent Withdrawal & Redaction · ${selectedRedactSubject.subjectCode}`,
        actionSummary: `Mark ${selectedRedactSubject.subjectCode} as Withdrawn, scrub ${subjectRedactionImpact.visits.length} visit note(s), cancel ${subjectRedactionImpact.reminders.length} reminder(s), and retain de-identified AE/audit records.`,
        defaultMeaning: 'Privacy & Consent Redaction Authorization',
        onConfirm: async (signatureMeta) => {
          await executeParticipantPrivacyRedaction(workspaceId, actor, {
            targetType: 'subject',
            subject: selectedRedactSubject,
            visits: subjectRedactionImpact.visits,
            reminders: subjectRedactionImpact.reminders,
            consents: subjectRedactionImpact.consents,
            signatureMeta,
          });
          onToast('success', `Privacy withdrawal and redaction executed for ${selectedRedactSubject.subjectCode}.`);
        },
      });
    } else {
      if (!selectedRedactVolunteer) return;
      setESignRequest({
        title: `Authorize Volunteer Erasure · ${selectedRedactVolunteer.candidateCode}`,
        actionSummary: `Redact initials and pre-screening notes for volunteer ${selectedRedactVolunteer.candidateCode} (${selectedRedactVolunteer.siteNumber}).`,
        defaultMeaning: 'Privacy & Consent Redaction Authorization',
        onConfirm: async (signatureMeta) => {
          await executeParticipantPrivacyRedaction(workspaceId, actor, {
            targetType: 'volunteer',
            volunteer: selectedRedactVolunteer,
            signatureMeta,
          });
          onToast('success', `Pre-screening candidate ${selectedRedactVolunteer.candidateCode} redacted.`);
        },
      });
    }
  };

  const handleExportCsv = () => {
    if (activeSubTab === 'audit_trail') {
      downloadCsv(
        'meridian-21cfr11-audit-trail.csv',
        ['Timestamp UTC', 'Actor', 'Role', 'Module', 'Action', 'Entity Type', 'Entity ID', 'Signature Meaning', 'Reason for Change', 'Summary'],
        filteredLogs.map((l) => [
          formatAuditTimestamp(l),
          l.actorName,
          ROLE_LABELS[l.actorRole],
          l.module,
          l.action,
          l.entityType,
          l.entityId,
          l.signatureMeaning || '—',
          l.reasonForChange || '—',
          l.summary,
        ])
      );
    } else if (activeSubTab === 'doa') {
      downloadCsv(
        'meridian-delegation-log.csv',
        ['Protocol', 'Site', 'Staff Name', 'Role', 'Delegated Duties', 'Start Date', 'End Date', 'PI Sign-Off', 'Status'],
        filteredDelegations.map((d) => [
          trialById.get(d.trialId)?.protocolCode || '—',
          d.siteNumber,
          d.staffName,
          d.staffRole,
          d.delegatedDuties,
          d.startDate,
          d.endDate || 'Ongoing',
          d.piApprovedBy || 'Pending',
          d.status,
        ])
      );
    } else {
      downloadCsv(
        'meridian-privacy-governance-policy.csv',
        ['Workspace', 'Policy Version', 'Idle Timeout (min)', 'Default Safe Harbor', 'Strict Re-Auth E-Sign', 'Retention (Years)', 'HIPAA BAA', 'GDPR DPIA', 'DPO Contact'],
        [
          [
            workspaceName,
            privacyPolicy?.policyVersion || PRIVACY_POLICY_VERSION,
            idleTimeoutMinutes,
            defaultSafeHarborExport ? 'Enabled' : 'Disabled',
            requireStrictReAuth ? 'Enabled' : 'Disabled',
            dataRetentionYears,
            hipaaBaaStatus,
            gdprDpiaStatus,
            dpoContact,
          ],
        ]
      );
    }
  };

  const handleExportJson = () => {
    if (activeSubTab === 'audit_trail') {
      downloadJson(
        'meridian-21cfr11-audit-trail.json',
        filteredLogs.map((l) => ({
          id: l.id,
          timestampUtc: formatAuditTimestamp(l),
          actorName: l.actorName,
          actorRole: l.actorRole,
          module: l.module,
          action: l.action,
          entityType: l.entityType,
          entityId: l.entityId,
          signatureMeaning: l.signatureMeaning || '',
          reasonForChange: l.reasonForChange || '',
          summary: l.summary,
        }))
      );
    } else if (activeSubTab === 'doa') {
      downloadJson('meridian-delegation-log.json', filteredDelegations);
    } else {
      downloadJson('meridian-privacy-governance-policy.json', {
        workspaceName,
        exportedAt: new Date().toISOString(),
        policy: {
          idleTimeoutMinutes,
          defaultSafeHarborExport,
          requireStrictReAuthForESign: requireStrictReAuth,
          dataRetentionYears,
          hipaaBaaStatus,
          gdprDpiaStatus,
          dpoContact,
          policyVersion: privacyPolicy?.policyVersion || PRIVACY_POLICY_VERSION,
        },
        userAttestation: {
          privacyAttestedAt: privateInfo?.privacyAttestedAt || null,
          privacyPolicyVersion: privateInfo?.privacyPolicyVersion || null,
        },
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            21 CFR Part 11 Compliance, Privacy &amp; Delegation Log
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Immutable electronic audit trail, Delegation of Authority matrix, HIPAA/GDPR governance, and participant redaction controls.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {delegationEntries.length === 0 && trials.length > 0 && sites.length > 0 && (
            <button
              type="button"
              onClick={handleLoadSamples}
              disabled={seedingSample}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{seedingSample ? 'Loading...' : 'Load Sample Records'}</span>
            </button>
          )}
          <ExportMenu
            moduleName="Compliance & DOA"
            onExportCsv={handleExportCsv}
            onExportJson={handleExportJson}
            disabled={
              activeSubTab === 'audit_trail'
                ? filteredLogs.length === 0
                : activeSubTab === 'doa'
                ? filteredDelegations.length === 0
                : false
            }
          />
          <button
            type="button"
            onClick={() => {
              if (activeSubTab !== 'doa') onChangeSubTab('doa');
              onOpenCreate();
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add DOA Entry</span>
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => {
            onCloseCreate();
            setSearchQuery('');
            onChangeSubTab('audit_trail');
          }}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'audit_trail'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          21 CFR Part 11 Audit Trail ({auditLogs.length})
        </button>
        <button
          type="button"
          onClick={() => {
            onCloseCreate();
            setSearchQuery('');
            onChangeSubTab('doa');
          }}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'doa'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Delegation Log ({delegationEntries.length})
        </button>
        <button
          type="button"
          onClick={() => {
            onCloseCreate();
            setSearchQuery('');
            onChangeSubTab('privacy');
          }}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'privacy'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Privacy &amp; Governance
        </button>
      </div>

      {activeSubTab === 'audit_trail' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 leading-relaxed">
              <strong className="text-slate-900">Append-Only Electronic Ledger:</strong> Every clinical creation, electronic sign-off, export, privacy redaction, session lock, and closure is stamped with verified actor identity, signature meaning, and server time. Firestore security rules reject all update and delete operations on audit trail records.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search actor, entity ID, signature meaning, or summary..."
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter audit logs by module"
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                <option value="ALL">All Modules</option>
                {distinctModules.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter audit logs by action"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value as 'ALL' | AuditAction)}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                <option value="ALL">All Actions</option>
                {AUDIT_ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {filteredLogs.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-900">No audit trail entries recorded</p>
                <p className="text-xs text-slate-500 mt-1">
                  Operational actions across studies, eSource, exports, and DOA automatically append here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70">
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Timestamp (UTC)
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Actor &amp; Role
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Module
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Action
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Entity
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Summary &amp; E-Signature Attestation
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                          {formatAuditTimestamp(log)}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs font-medium text-slate-900">{log.actorName}</p>
                          <p className="text-[11px] text-slate-500">
                            {ROLE_LABELS[log.actorRole]}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                          {log.module}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs font-semibold text-blue-700 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs font-medium text-slate-800">{log.entityType}</p>
                          <p className="font-mono-tabular text-[11px] text-slate-500">
                            {log.entityId}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 max-w-md space-y-1">
                          <p>{log.summary}</p>
                          {(log.signatureMeaning || log.reasonForChange) && (
                            <p className="text-[11px] text-slate-500">
                              {log.signatureMeaning && (
                                <span className="font-medium text-slate-700">
                                  Meaning: {log.signatureMeaning}
                                </span>
                              )}
                              {log.signatureMeaning && log.reasonForChange && ' · '}
                              {log.reasonForChange && <span>Reason: {log.reasonForChange}</span>}
                            </p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'doa' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff name, role, site, or duties..."
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
              />
            </div>

            <select
              aria-label="Filter DOA entries by status"
              value={doaFilter}
              onChange={(e) => setDoaFilter(e.target.value as 'ALL' | DoaStatus)}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
            >
              <option value="ALL">All DOA Statuses ({delegationEntries.length})</option>
              {DOA_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {filteredDelegations.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-900">No delegation entries found</p>
                <p className="text-xs text-slate-500 mt-1">
                  Assign trial responsibilities to site staff and track PI sign-off.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70">
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Staff &amp; Role
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Protocol / Site
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Delegated Duties
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Effective Period
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        PI / Lead Sign-Off
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Status
                      </th>
                      <th className="py-3 px-4 text-right text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredDelegations.map((d) => {
                      const protocol = trialById.get(d.trialId)?.protocolCode || '—';
                      return (
                        <tr key={d.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{d.staffName}</p>
                            <p className="text-xs text-slate-500">{d.staffRole}</p>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                            {protocol} · {d.siteNumber}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 max-w-sm">
                            {d.delegatedDuties}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                            {d.startDate} → {d.endDate || 'Ongoing'}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700">
                            {d.piApprovedBy || 'Awaiting Sign-Off'}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText value={d.status} />
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => openEditDoa(d)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'privacy' && (
        <div className="space-y-6">
          {/* Governance summary strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">HIPAA Business Associate (BAA)</p>
              <div className="mt-1.5">
                <StatusText value={hipaaBaaStatus} />
              </div>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">GDPR DPIA Assessment</p>
              <div className="mt-1.5">
                <StatusText value={gdprDpiaStatus} />
              </div>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">Idle Lock &amp; Retention</p>
              <p className="font-mono-tabular text-sm font-semibold text-slate-900 mt-1.5">
                {idleTimeoutMinutes} min lock · {dataRetentionYears} yr archive
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">Your Confidentiality Attestation</p>
              <p className="font-mono-tabular text-xs font-medium text-slate-900 mt-1.5">
                {privateInfo?.privacyAttestedAt
                  ? `v${privateInfo.privacyPolicyVersion || PRIVACY_POLICY_VERSION} · ${privateInfo.privacyAttestedAt.slice(0, 10)}`
                  : 'Pending attestation'}
              </p>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 cols: Workspace Privacy & Retention Policy */}
            <section className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Workspace Privacy, Session Lock &amp; Retention Governance
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Enforced across all clinical modules for HIPAA Security Rule, ICH-GCP E6, and GDPR compliance.
                  </p>
                </div>
                {!isSponsorLead && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Sponsor Lead Editable</span>
                  </span>
                )}
              </div>

              <form onSubmit={handleSavePrivacyPolicy} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      HIPAA Idle Session Lock Timeout
                    </label>
                    <select
                      disabled={!isSponsorLead}
                      value={idleTimeoutMinutes}
                      onChange={(e) => setIdleTimeoutMinutes(Number(e.target.value) as IdleTimeoutOption)}
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
                    >
                      {IDLE_TIMEOUT_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m} minutes of inactivity
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ICH-GCP Archive Retention Period
                    </label>
                    <select
                      disabled={!isSponsorLead}
                      value={dataRetentionYears}
                      onChange={(e) =>
                        setDataRetentionYears(Number(e.target.value) as DataRetentionYearsOption)
                      }
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
                    >
                      {RETENTION_YEAR_OPTIONS.map((y) => (
                        <option key={y} value={y}>
                          {y} years post-study closure
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      HIPAA BAA Status
                    </label>
                    <select
                      disabled={!isSponsorLead}
                      value={hipaaBaaStatus}
                      onChange={(e) => setHipaaBaaStatus(e.target.value as HipaaBaaStatus)}
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
                    >
                      <option value="Active">Active</option>
                      <option value="Pending Review">Pending Review</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      GDPR DPIA Status
                    </label>
                    <select
                      disabled={!isSponsorLead}
                      value={gdprDpiaStatus}
                      onChange={(e) => setGdprDpiaStatus(e.target.value as GdprDpiaStatus)}
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
                    >
                      <option value="Completed">Completed</option>
                      <option value="Pending Review">Pending Review</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Data Protection Officer Contact
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isSponsorLead}
                      maxLength={SCHEMA_LIMITS.DPO_CONTACT_MAX}
                      value={dpoContact}
                      onChange={(e) => setDpoContact(e.target.value)}
                      className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isSponsorLead}
                      checked={defaultSafeHarborExport}
                      onChange={(e) => setDefaultSafeHarborExport(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      <strong>Default HIPAA Safe Harbor Export Masking:</strong> Automatically redact participant initials, sensitive dates, and free-text notes across CSV/JSON downloads unless toggled off by an authorized user.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isSponsorLead}
                      checked={requireStrictReAuth}
                      onChange={(e) => setRequireStrictReAuth(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      <strong>Strict Google Identity Re-Authentication on 21 CFR Part 11 Signatures:</strong> Require live Google credential verification whenever closing audits, signing eSource, signing MVRs, or redacting participant records.
                    </span>
                  </label>
                </div>

                {isSponsorLead && (
                  <div className="pt-3 border-t border-slate-100 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingPolicy}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
                    >
                      {savingPolicy ? 'Saving Governance Policy...' : 'Save Governance Policy'}
                    </button>
                  </div>
                )}
              </form>
            </section>

            {/* Right col: User Confidentiality Attestation */}
            <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  User Confidentiality Attestation
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Under HIPAA Administrative Safeguards and ICH-GCP E6, every clinical user must periodically acknowledge coded subject handling, site-scoped access limits, and 21 CFR Part 11 signature accountability.
                </p>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-1.5">
                  <p>
                    <span className="text-slate-500">Signer:</span>{' '}
                    <strong className="text-slate-900">{actor.displayName}</strong>
                  </p>
                  <p>
                    <span className="text-slate-500">Policy Version:</span>{' '}
                    <span className="font-mono-tabular text-slate-900">
                      v{privateInfo?.privacyPolicyVersion || PRIVACY_POLICY_VERSION}
                    </span>
                  </p>
                  <p>
                    <span className="text-slate-500">Last Attested:</span>{' '}
                    <span className="font-mono-tabular text-slate-900">
                      {privateInfo?.privacyAttestedAt
                        ? privateInfo.privacyAttestedAt.replace('T', ' ').slice(0, 19) + ' UTC'
                        : 'Pending'}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleReAttest}
                disabled={reAttesting}
                className="w-full px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50"
              >
                {reAttesting ? 'Recording Attestation...' : 'Re-Attest Confidentiality Policy'}
              </button>
            </section>
          </div>

          {/* GDPR / HIPAA Participant Consent Withdrawal & Redaction Tool */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <UserX className="w-4 h-4 text-red-700 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    GDPR Article 17 &amp; HIPAA Consent Withdrawal Redaction
                  </h2>
                  <p className="text-xs text-slate-500">
                    Withdraw consented subjects or erase pre-screening candidate details while preserving mandatory ICH-GCP safety and audit records.
                  </p>
                </div>
              </div>
              {!isLeadOrPi && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Sponsor Lead / PI Required</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Participant Record Scope
                </label>
                <select
                  value={redactTargetType}
                  onChange={(e) => setRedactTargetType(e.target.value as 'subject' | 'volunteer')}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  <option value="subject">Enrolled / Screened Subject ({subjects.length})</option>
                  <option value="volunteer">Pre-Screening Volunteer ({volunteers.length})</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {redactTargetType === 'subject' ? 'Select Subject Record' : 'Select Volunteer Candidate'}
                </label>
                {redactTargetType === 'subject' ? (
                  <select
                    value={effectiveRedactSubjectId}
                    onChange={(e) => setRedactSubjectId(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-mono-tabular bg-white border border-slate-300 rounded-md"
                  >
                    {redactCandidateSubjects.length === 0 ? (
                      <option value="">No subjects available</option>
                    ) : (
                      redactCandidateSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.subjectCode} · {s.siteNumber} · {s.status}
                        </option>
                      ))
                    )}
                  </select>
                ) : (
                  <select
                    value={effectiveRedactVolunteerId}
                    onChange={(e) => setRedactVolunteerId(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-mono-tabular bg-white border border-slate-300 rounded-md"
                  >
                    {volunteers.length === 0 ? (
                      <option value="">No volunteers available</option>
                    ) : (
                      volunteers.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.candidateCode} ({v.initials}) · {v.siteNumber} · {v.disposition}
                        </option>
                      ))
                    )}
                  </select>
                )}
              </div>
            </div>

            {redactTargetType === 'subject' && selectedRedactSubject && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p>
                    <strong>Redaction Preview for {selectedRedactSubject.subjectCode}:</strong>{' '}
                    Sets disposition to <strong>Withdrawn</strong>, scrubs{' '}
                    <span className="font-mono-tabular font-semibold">
                      {subjectRedactionImpact.visits.length}
                    </span>{' '}
                    visit note(s), cancels{' '}
                    <span className="font-mono-tabular font-semibold">
                      {subjectRedactionImpact.reminders.length}
                    </span>{' '}
                    reminder message(s), and flags{' '}
                    <span className="font-mono-tabular font-semibold">
                      {subjectRedactionImpact.consents.length}
                    </span>{' '}
                    eConsent record(s).
                  </p>
                  <p className="text-[11px] text-slate-500">
                    De-identified Adverse Events and 21 CFR Part 11 audit logs are retained intact per ICH-GCP regulatory retention rules.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isLeadOrPi}
                  onClick={handleRequestRedaction}
                  className="px-4 py-2 text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Authorize Withdrawal &amp; Redact
                </button>
              </div>
            )}

            {redactTargetType === 'volunteer' && selectedRedactVolunteer && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p>
                    <strong>Erasure Preview for {selectedRedactVolunteer.candidateCode}:</strong>{' '}
                    Replaces initials (<span className="font-mono-tabular">{selectedRedactVolunteer.initials}</span>) with <span className="font-mono-tabular">REDACTED</span>, scrubs screening notes, and logs a <span className="font-mono-tabular">REDACT</span> audit event.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isLeadOrPi || selectedRedactVolunteer.initials === 'REDACTED'}
                  onClick={handleRequestRedaction}
                  className="px-4 py-2 text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {selectedRedactVolunteer.initials === 'REDACTED'
                    ? 'Already Redacted'
                    : 'Authorize Volunteer Redaction'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Add DOA Entry Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'doa'}
        onClose={onCloseCreate}
        title="Add Delegation of Authority Entry"
        subtitle="Electronic Site DOA Matrix"
      >
        <form onSubmit={handleCreateDoa} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                value={effectiveTrialId}
                onChange={(e) => {
                  setTrialId(e.target.value);
                  setSiteNumber('');
                }}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {trials.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.protocolCode} · {t.phase}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Site Number</label>
              <select
                value={effectiveSiteNumber}
                onChange={(e) => setSiteNumber(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {sitesForTrial.map((s) => (
                  <option key={s.id} value={s.siteNumber}>
                    {s.siteNumber} · {s.institutionName}
                  </option>
                ))}
                {sitesForTrial.length === 0 && <option value="ALL">ALL</option>}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Staff Name</label>
              <input
                type="text"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                required
                placeholder="e.g., Dr. Maya Patel"
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Study Role</label>
              <input
                type="text"
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value)}
                maxLength={80}
                required
                placeholder="e.g., Sub-Investigator, CRC, Pharmacist"
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Delegated Trial Responsibilities
            </label>
            <textarea
              rows={3}
              value={delegatedDuties}
              onChange={(e) => setDelegatedDuties(e.target.value)}
              maxLength={SCHEMA_LIMITS.DOA_DUTIES_MAX}
              required
              placeholder="e.g., Informed consent administration, vitals eSource entry, IP accountability..."
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Effective Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                End Date (Optional)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={doaStatus}
                onChange={(e) => setDoaStatus(e.target.value as DoaStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {DOA_STATUSES.map((s) => (
                  <option key={s} value={s} disabled={s !== 'Pending Sign-Off' && !isLeadOrPi}>
                    {s}
                    {s !== 'Pending Sign-Off' && !isLeadOrPi ? ' (PI / Sponsor Lead)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                PI / Lead Signer
              </label>
              <input
                type="text"
                value={piApprovedBy}
                onChange={(e) => setPiApprovedBy(e.target.value)}
                maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                placeholder={isLeadOrPi ? actor.displayName : 'Pending PI signature'}
                disabled={!isLeadOrPi}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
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
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : doaStatus !== 'Pending Sign-Off' ? 'Review & Sign DOA' : 'Save DOA Entry'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit DOA Entry Drawer */}
      <SlideOverDrawer
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title="Manage DOA Entry"
        subtitle={
          editingEntry
            ? `${editingEntry.staffName} · ${editingEntry.siteNumber}`
            : ''
        }
      >
        {editingEntry && (
          <form onSubmit={handleEditDoa} className="space-y-4">
            {editingEntry.status !== 'Pending Sign-Off' && !isLeadOrPi && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2 text-xs text-amber-800">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Signed or revoked DOA entries require Principal Investigator or Sponsor Lead authority to modify.
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Study Role</label>
              <input
                type="text"
                value={editStaffRole}
                onChange={(e) => setEditStaffRole(e.target.value)}
                maxLength={80}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Delegated Duties
              </label>
              <textarea
                rows={3}
                value={editDuties}
                onChange={(e) => setEditDuties(e.target.value)}
                maxLength={SCHEMA_LIMITS.DOA_DUTIES_MAX}
                required
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editDoaStatus}
                  onChange={(e) => setEditDoaStatus(e.target.value as DoaStatus)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {DOA_STATUSES.map((s) => (
                    <option key={s} value={s} disabled={s !== 'Pending Sign-Off' && !isLeadOrPi}>
                      {s}
                      {s !== 'Pending Sign-Off' && !isLeadOrPi ? ' (PI / Sponsor Lead)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  PI / Lead Signer
                </label>
                <input
                  type="text"
                  value={editPiApprovedBy}
                  onChange={(e) => setEditPiApprovedBy(e.target.value)}
                  maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                  placeholder={isLeadOrPi ? actor.displayName : 'Pending PI signature'}
                  disabled={!isLeadOrPi}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || (editingEntry.status !== 'Pending Sign-Off' && !isLeadOrPi)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting
                  ? 'Updating...'
                  : editDoaStatus === 'Active' || editDoaStatus === 'Revoked'
                  ? 'Review & Sign DOA'
                  : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      <ESignatureModal
        open={Boolean(eSignRequest)}
        onClose={() => setESignRequest(null)}
        title={eSignRequest?.title || 'Electronic Signature'}
        actionSummary={eSignRequest?.actionSummary || ''}
        defaultMeaning={eSignRequest?.defaultMeaning}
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
