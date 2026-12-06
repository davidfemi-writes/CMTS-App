import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  BellRing,
  CalendarPlus,
  Download,
  FileSignature,
  Lock,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  AuditActor,
  convertVolunteerToSubject,
  createEConsentRecord,
  createESourceRecord,
  createVisit,
  createVisitReminder,
  createVolunteerCandidate,
  recordAuditLog,
  screenSubjectWithSchedule,
  SignatureMetadata,
  updateEConsentRecord,
  updateESourceRecord,
  updateSubject,
  updateVisit,
  updateVisitReminder,
  updateVolunteerCandidate,
} from '../lib/ctmsService';
import { downloadCsv, downloadJson, downloadMultiSectionCsv } from '../lib/csvExport';
import { usePrivacy } from '../lib/privacyContext';
import { seedEClinProOperationsSample } from '../lib/seedSamplePortfolio';
import {
  ClinicalSite,
  EConsentMethod,
  EConsentRecord,
  EConsentStatus,
  EConsentType,
  ESourceRecord,
  ESourceStatus,
  ESourceTemplateType,
  MemberRole,
  RandomizationArm,
  ReminderChannel,
  ReminderStatus,
  ROLE_LABELS,
  SCHEMA_LIMITS,
  Subject,
  SubjectStatus,
  SubjectVisit,
  Trial,
  VisitReminder,
  VisitWindowStatus,
  VolunteerCandidate,
  VolunteerDisposition,
} from '../types/ctms';
import { ESignatureModal } from './ESignatureModal';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';
import { StatusText } from './StatusText';

export type SubjectsSubTab = 'enrolled' | 'volunteers' | 'esource' | 'reminders';

interface SubjectsViewProps {
  workspaceId: string;
  uid: string;
  actor: AuditActor;
  userRole: MemberRole;
  trials: Trial[];
  sites: ClinicalSite[];
  subjects: Subject[];
  visits: SubjectVisit[];
  volunteers: VolunteerCandidate[];
  eSourceRecords: ESourceRecord[];
  eConsentRecords: EConsentRecord[];
  visitReminders: VisitReminder[];
  selectedTrialId: string;
  activeSubTab: SubjectsSubTab;
  onChangeSubTab: (tab: SubjectsSubTab) => void;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const SUBJECT_STATUSES: SubjectStatus[] = [
  'Screening',
  'Enrolled',
  'Randomized',
  'Screen Failed',
  'Completed',
  'Withdrawn',
];
const ARMS: RandomizationArm[] = ['Unassigned', 'Treatment A', 'Placebo', 'Open-Label'];
const VISIT_STATUSES: VisitWindowStatus[] = [
  'Scheduled',
  'Completed On Time',
  'Out of Window',
  'Missed',
];
const VOLUNTEER_DISPOSITIONS: VolunteerDisposition[] = [
  'New Lead',
  'Pre-Qualified',
  'Screen Scheduled',
  'Ineligible',
  'Converted',
];
const ESOURCE_TEMPLATES: ESourceTemplateType[] = [
  'Vitals & Physical',
  'Eligibility Check',
  'Lab & Biomarkers',
  'Concomitant Meds',
];
const ESOURCE_STATUSES: ESourceStatus[] = ['Draft', 'In Review', 'Signed'];
const ECONSENT_TYPES: EConsentType[] = ['Initial ICF', 'Protocol Amendment', 'Sub-Study ICF'];
const ECONSENT_METHODS: EConsentMethod[] = ['Remote eConsent', 'On-Site Tablet'];
const ECONSENT_STATUSES: EConsentStatus[] = ['Pending', 'Signed', 'Re-Consent Required'];
const REMINDER_CHANNELS: ReminderChannel[] = ['SMS', 'Email', 'SMS + Email'];
const REMINDER_STATUSES: ReminderStatus[] = [
  'Scheduled',
  'Sent',
  'Confirmed',
  'Reschedule Requested',
  'Cancelled',
];

export const SubjectsView: React.FC<SubjectsViewProps> = ({
  workspaceId,
  uid,
  actor,
  userRole,
  trials,
  sites,
  subjects,
  visits,
  volunteers,
  eSourceRecords,
  eConsentRecords,
  visitReminders,
  selectedTrialId,
  activeSubTab,
  onChangeSubTab,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  onToast,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const isLeadOrPi = userRole === 'sponsor_lead' || userRole === 'pi';
  const { requireStrictReAuthForESign, executeAuditedExport } = usePrivacy();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SubjectStatus>('ALL');
  const [volunteerFilter, setVolunteerFilter] = useState<'ALL' | VolunteerDisposition>('ALL');
  const [eSourceSubMode, setESourceSubMode] = useState<'esource' | 'econsent'>('esource');
  const [eSourceStatusFilter, setESourceStatusFilter] = useState<'ALL' | ESourceStatus>('ALL');
  const [reminderFilter, setReminderFilter] = useState<'ALL' | ReminderStatus>('ALL');
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);
  const [eSignRequest, setESignRequest] = useState<{
    title: string;
    actionSummary: string;
    onConfirm: (meta: SignatureMetadata) => Promise<void>;
  } | null>(null);

  // Screen Subject form
  const [trialId, setTrialId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [screeningDate, setScreeningDate] = useState(() => todayIso);
  const [consentDate, setConsentDate] = useState(() => todayIso);
  const [randomizationArm, setRandomizationArm] = useState<RandomizationArm>('Unassigned');
  const [status, setStatus] = useState<SubjectStatus>('Screening');
  const [createSchedule, setCreateSchedule] = useState(true);

  // Subject edit state inside detail drawer
  const [editConsentDate, setEditConsentDate] = useState('');
  const [editArm, setEditArm] = useState<RandomizationArm>('Unassigned');
  const [editStatus, setEditStatus] = useState<SubjectStatus>('Screening');

  // New visit inline form inside detail drawer
  const [showAddVisit, setShowAddVisit] = useState(false);
  const [visitCode, setVisitCode] = useState('V5-EOS');
  const [visitName, setVisitName] = useState('End of Study Follow-Up');
  const [visitSchedDate, setVisitSchedDate] = useState(() => todayIso);
  const [visitNotes, setVisitNotes] = useState('');

  // Volunteer Create / Manage / Convert state
  const [volTrialId, setVolTrialId] = useState('');
  const [volSiteId, setVolSiteId] = useState('');
  const [volCode, setVolCode] = useState('');
  const [volInitials, setVolInitials] = useState('');
  const [volInterest, setVolInterest] = useState('');
  const [volDate, setVolDate] = useState(() => todayIso);
  const [volDisp, setVolDisp] = useState<VolunteerDisposition>('New Lead');
  const [volNotes, setVolNotes] = useState('');
  const [editingVolunteer, setEditingVolunteer] = useState<VolunteerCandidate | null>(null);
  const [editVolInterest, setEditVolInterest] = useState('');
  const [editVolDisp, setEditVolDisp] = useState<VolunteerDisposition>('New Lead');
  const [editVolNotes, setEditVolNotes] = useState('');
  const [convertingVolunteer, setConvertingVolunteer] = useState<VolunteerCandidate | null>(null);
  const [convSubjectCode, setConvSubjectCode] = useState('');
  const [convScreeningDate, setConvScreeningDate] = useState(() => todayIso);
  const [convConsentDate, setConvConsentDate] = useState(() => todayIso);
  const [convStatus, setConvStatus] = useState<SubjectStatus>('Enrolled');

  // eSource Create / Edit state
  const [srcTrialId, setSrcTrialId] = useState('');
  const [srcSubjectId, setSrcSubjectId] = useState('');
  const [srcVisitCode, setSrcVisitCode] = useState('V1-SCR');
  const [srcTemplate, setSrcTemplate] = useState<ESourceTemplateType>('Vitals & Physical');
  const [srcDate, setSrcDate] = useState(() => todayIso);
  const [srcSummary, setSrcSummary] = useState('');
  const [srcStatus, setSrcStatus] = useState<ESourceStatus>('Draft');
  const [editingESource, setEditingESource] = useState<ESourceRecord | null>(null);
  const [editSrcVisitCode, setEditSrcVisitCode] = useState('');
  const [editSrcTemplate, setEditSrcTemplate] = useState<ESourceTemplateType>('Vitals & Physical');
  const [editSrcDate, setEditSrcDate] = useState('');
  const [editSrcSummary, setEditSrcSummary] = useState('');
  const [editSrcStatus, setEditSrcStatus] = useState<ESourceStatus>('Draft');

  // eConsent Create / Edit state
  const [eConsentCreateOpen, setEConsentCreateOpen] = useState(false);
  const [cnsTrialId, setCnsTrialId] = useState('');
  const [cnsSubjectId, setCnsSubjectId] = useState('');
  const [cnsIcfVersion, setCnsIcfVersion] = useState('v3.0');
  const [cnsType, setCnsType] = useState<EConsentType>('Initial ICF');
  const [cnsMethod, setCnsMethod] = useState<EConsentMethod>('Remote eConsent');
  const [cnsSignedDate, setCnsSignedDate] = useState(() => todayIso);
  const [cnsStatus, setCnsStatus] = useState<EConsentStatus>('Pending');
  const [editingEConsent, setEditingEConsent] = useState<EConsentRecord | null>(null);
  const [editCnsVersion, setEditCnsVersion] = useState('');
  const [editCnsType, setEditCnsType] = useState<EConsentType>('Initial ICF');
  const [editCnsMethod, setEditCnsMethod] = useState<EConsentMethod>('Remote eConsent');
  const [editCnsSignedDate, setEditCnsSignedDate] = useState('');
  const [editCnsStatus, setEditCnsStatus] = useState<EConsentStatus>('Pending');

  // Visit Reminder Create / Edit state
  const [remTrialId, setRemTrialId] = useState('');
  const [remSubjectId, setRemSubjectId] = useState('');
  const [remVisitCode, setRemVisitCode] = useState('V2-BL');
  const [remChannel, setRemChannel] = useState<ReminderChannel>('SMS + Email');
  const [remDate, setRemDate] = useState(() => todayIso);
  const [remMessage, setRemMessage] = useState('');
  const [remStatus, setRemStatus] = useState<ReminderStatus>('Scheduled');
  const [editingReminder, setEditingReminder] = useState<VisitReminder | null>(null);
  const [editRemChannel, setEditRemChannel] = useState<ReminderChannel>('SMS');
  const [editRemDate, setEditRemDate] = useState('');
  const [editRemMessage, setEditRemMessage] = useState('');
  const [editRemStatus, setEditRemStatus] = useState<ReminderStatus>('Scheduled');

  const trialById = useMemo(() => {
    const map = new Map<string, Trial>();
    for (const t of trials) map.set(t.id, t);
    return map;
  }, [trials]);

  const effectiveCreateTrialId =
    trialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');

  const availableSitesForTrial = useMemo(
    () => sites.filter((s) => s.trialId === effectiveCreateTrialId),
    [sites, effectiveCreateTrialId]
  );

  const effectiveSiteId = siteId && availableSitesForTrial.some((s) => s.id === siteId)
    ? siteId
    : availableSitesForTrial[0]?.id || '';

  const filteredSubjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subjects.filter((sub) => {
      if (selectedTrialId !== 'ALL' && sub.trialId !== selectedTrialId) return false;
      if (statusFilter !== 'ALL' && sub.status !== statusFilter) return false;
      if (!q) return true;
      return (
        sub.subjectCode.toLowerCase().includes(q) ||
        sub.siteNumber.toLowerCase().includes(q) ||
        sub.randomizationArm.toLowerCase().includes(q)
      );
    });
  }, [subjects, selectedTrialId, statusFilter, searchQuery]);

  const visitsBySubject = useMemo(() => {
    const map = new Map<string, SubjectVisit[]>();
    for (const v of visits) {
      const arr = map.get(v.subjectId) || [];
      arr.push(v);
      map.set(v.subjectId, arr);
    }
    for (const [, arr] of map) {
      arr.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
    }
    return map;
  }, [visits]);

  const effectiveVolTrialId =
    volTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');
  const availableVolSites = useMemo(
    () => sites.filter((s) => s.trialId === effectiveVolTrialId),
    [sites, effectiveVolTrialId]
  );
  const effectiveVolSiteId =
    volSiteId && availableVolSites.some((s) => s.id === volSiteId)
      ? volSiteId
      : availableVolSites[0]?.id || '';

  const effectiveSrcTrialId =
    srcTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');
  const availableSrcSubjects = useMemo(
    () => subjects.filter((sub) => sub.trialId === effectiveSrcTrialId),
    [subjects, effectiveSrcTrialId]
  );
  const effectiveSrcSubjectId =
    srcSubjectId && availableSrcSubjects.some((sub) => sub.id === srcSubjectId)
      ? srcSubjectId
      : availableSrcSubjects[0]?.id || '';

  const effectiveCnsTrialId =
    cnsTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');
  const availableCnsSubjects = useMemo(
    () => subjects.filter((sub) => sub.trialId === effectiveCnsTrialId),
    [subjects, effectiveCnsTrialId]
  );
  const effectiveCnsSubjectId =
    cnsSubjectId && availableCnsSubjects.some((sub) => sub.id === cnsSubjectId)
      ? cnsSubjectId
      : availableCnsSubjects[0]?.id || '';

  const effectiveRemTrialId =
    remTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');
  const availableRemSubjects = useMemo(
    () => subjects.filter((sub) => sub.trialId === effectiveRemTrialId),
    [subjects, effectiveRemTrialId]
  );
  const effectiveRemSubjectId =
    remSubjectId && availableRemSubjects.some((sub) => sub.id === remSubjectId)
      ? remSubjectId
      : availableRemSubjects[0]?.id || '';

  const filteredVolunteers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return volunteers
      .filter((v) => {
        if (selectedTrialId !== 'ALL' && v.trialId !== selectedTrialId) return false;
        if (volunteerFilter !== 'ALL' && v.disposition !== volunteerFilter) return false;
        if (!q) return true;
        return (
          v.candidateCode.toLowerCase().includes(q) ||
          v.initials.toLowerCase().includes(q) ||
          v.siteNumber.toLowerCase().includes(q) ||
          v.interestArea.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.preScreenDate.localeCompare(a.preScreenDate));
  }, [volunteers, selectedTrialId, volunteerFilter, searchQuery]);

  const filteredESource = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return eSourceRecords
      .filter((r) => {
        if (selectedTrialId !== 'ALL' && r.trialId !== selectedTrialId) return false;
        if (eSourceStatusFilter !== 'ALL' && r.status !== eSourceStatusFilter) return false;
        if (!q) return true;
        return (
          r.subjectCode.toLowerCase().includes(q) ||
          r.siteNumber.toLowerCase().includes(q) ||
          r.visitCode.toLowerCase().includes(q) ||
          r.templateType.toLowerCase().includes(q) ||
          r.summaryData.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
  }, [eSourceRecords, selectedTrialId, eSourceStatusFilter, searchQuery]);

  const filteredEConsents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return eConsentRecords
      .filter((c) => {
        if (selectedTrialId !== 'ALL' && c.trialId !== selectedTrialId) return false;
        if (!q) return true;
        return (
          c.subjectCode.toLowerCase().includes(q) ||
          c.siteNumber.toLowerCase().includes(q) ||
          c.icfVersion.toLowerCase().includes(q) ||
          c.consentType.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.icfVersion.localeCompare(a.icfVersion));
  }, [eConsentRecords, selectedTrialId, searchQuery]);

  const filteredReminders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visitReminders
      .filter((rem) => {
        if (selectedTrialId !== 'ALL' && rem.trialId !== selectedTrialId) return false;
        if (reminderFilter !== 'ALL' && rem.status !== reminderFilter) return false;
        if (!q) return true;
        return (
          rem.subjectCode.toLowerCase().includes(q) ||
          rem.visitCode.toLowerCase().includes(q) ||
          rem.channel.toLowerCase().includes(q) ||
          rem.messagePreview.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  }, [visitReminders, selectedTrialId, reminderFilter, searchQuery]);

  const openSubjectDrawer = (sub: Subject) => {
    setSelectedSubject(sub);
    setEditConsentDate(sub.consentDate);
    setEditArm(sub.randomizationArm);
    setEditStatus(sub.status);
    setShowAddVisit(false);
  };

  const handleLoadSamples = async () => {
    setSeedingSample(true);
    try {
      await seedEClinProOperationsSample(workspaceId, actor, trials, sites, subjects);
      onToast('success', 'Sample volunteers, eSource/eConsent, and visit reminders loaded.');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to load sample records.');
    } finally {
      setSeedingSample(false);
    }
  };

  const handleScreenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenSite = sites.find((s) => s.id === effectiveSiteId);
    if (!effectiveCreateTrialId || !chosenSite) {
      onToast('error', 'Select an active protocol and investigative site first.');
      return;
    }
    setSubmitting(true);
    try {
      const id = await screenSubjectWithSchedule(workspaceId, uid, {
        trialId: effectiveCreateTrialId,
        siteId: chosenSite.id,
        siteNumber: chosenSite.siteNumber,
        subjectCode,
        screeningDate,
        consentDate,
        randomizationArm,
        status,
        createStandardVisits: createSchedule,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Subjects & Visits',
        action: 'CREATE',
        entityType: 'Subject',
        entityId: id,
        summary: `Screened subject ${subjectCode.toUpperCase()} at ${chosenSite.siteNumber} (${status}).`,
      });
      onToast('success', `Subject ${subjectCode.toUpperCase()} screened.`);
      setSubjectCode('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to screen subject.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject) return;
    setSubmitting(true);
    try {
      await updateSubject(workspaceId, selectedSubject, {
        consentDate: editConsentDate,
        randomizationArm: editArm,
        status: editStatus,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Subjects & Visits',
        action: 'UPDATE',
        entityType: 'Subject',
        entityId: selectedSubject.id,
        summary: `Updated subject ${selectedSubject.subjectCode} disposition to ${editStatus} (${editArm}).`,
      });
      setSelectedSubject({
        ...selectedSubject,
        consentDate: editConsentDate,
        randomizationArm: editArm,
        status: editStatus,
      });
      onToast('success', `Subject ${selectedSubject.subjectCode} updated.`);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update subject.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateVisitStatus = async (visit: SubjectVisit, nextStatus: VisitWindowStatus) => {
    const today = new Date().toISOString().slice(0, 10);
    try {
      await updateVisit(workspaceId, visit.id, {
        scheduledDate: visit.scheduledDate,
        actualDate:
          nextStatus === 'Completed On Time' || nextStatus === 'Out of Window'
            ? visit.actualDate || today
            : '',
        windowStatus: nextStatus,
        notes: visit.notes,
      });
      await recordAuditLog(workspaceId, actor, {
        module: 'Subjects & Visits',
        action: 'UPDATE',
        entityType: 'SubjectVisit',
        entityId: visit.id,
        summary: `Updated visit ${visit.visitCode} for ${visit.subjectCode} to ${nextStatus}.`,
      });
      onToast('success', `${visit.visitCode} marked ${nextStatus}.`);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update visit.');
    }
  };

  const handleAddVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubject) return;
    setSubmitting(true);
    try {
      await createVisit(workspaceId, uid, {
        trialId: selectedSubject.trialId,
        subjectId: selectedSubject.id,
        subjectCode: selectedSubject.subjectCode,
        visitName,
        visitCode,
        scheduledDate: visitSchedDate,
        actualDate: '',
        windowStatus: 'Scheduled',
        notes: visitNotes,
      });
      onToast('success', `Visit ${visitCode.toUpperCase()} scheduled.`);
      setShowAddVisit(false);
      setVisitNotes('');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to schedule visit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateVolunteer = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenSite = sites.find((s) => s.id === effectiveVolSiteId);
    if (!effectiveVolTrialId || !chosenSite) {
      onToast('error', 'Select a protocol and target clinical site.');
      return;
    }
    setSubmitting(true);
    try {
      await createVolunteerCandidate(workspaceId, actor, {
        trialId: effectiveVolTrialId,
        targetSiteId: chosenSite.id,
        siteNumber: chosenSite.siteNumber,
        candidateCode: volCode,
        initials: volInitials,
        interestArea: volInterest,
        preScreenDate: volDate,
        disposition: volDisp,
        screeningNotes: volNotes,
      });
      onToast('success', `Pre-screening volunteer ${volCode.toUpperCase()} logged.`);
      setVolCode('');
      setVolInitials('');
      setVolNotes('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to log volunteer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateVolunteer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVolunteer) return;
    setSubmitting(true);
    try {
      await updateVolunteerCandidate(
        workspaceId,
        editingVolunteer.id,
        editingVolunteer.candidateCode,
        actor,
        {
          interestArea: editVolInterest,
          disposition: editVolDisp,
          screeningNotes: editVolNotes,
        }
      );
      onToast('success', `Volunteer ${editingVolunteer.candidateCode} updated.`);
      setEditingVolunteer(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update volunteer.');
    } finally {
      setSubmitting(false);
    }
  };

  const openConvertVolunteer = (v: VolunteerCandidate) => {
    setConvertingVolunteer(v);
    const numSuffix = v.candidateCode.replace(/[^0-9]/g, '').slice(-3) || '901';
    const sitePrefix = v.siteNumber.replace('SITE-', '') || '101';
    setConvSubjectCode(`SUBJ-${sitePrefix}-${numSuffix}`);
    setConvScreeningDate(todayIso);
    setConvConsentDate(todayIso);
    setConvStatus('Enrolled');
  };

  const handleConvertVolunteer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingVolunteer) return;
    setSubmitting(true);
    try {
      await convertVolunteerToSubject(workspaceId, actor, convertingVolunteer, {
        subjectCode: convSubjectCode,
        screeningDate: convScreeningDate,
        consentDate: convConsentDate,
        randomizationArm: 'Unassigned',
        status: convStatus,
        createStandardVisits: true,
      });
      onToast(
        'success',
        `Converted ${convertingVolunteer.candidateCode} into subject ${convSubjectCode.toUpperCase()} with 4-visit schedule.`
      );
      setConvertingVolunteer(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to convert volunteer.');
    } finally {
      setSubmitting(false);
    }
  };

  const persistCreateESource = async (signatureMeta?: SignatureMetadata) => {
    const targetSub = subjects.find((s) => s.id === effectiveSrcSubjectId);
    if (!effectiveSrcTrialId || !targetSub) return;
    setSubmitting(true);
    try {
      const id = await createESourceRecord(workspaceId, actor, {
        trialId: effectiveSrcTrialId,
        subjectId: targetSub.id,
        subjectCode: targetSub.subjectCode,
        siteNumber: targetSub.siteNumber,
        visitCode: srcVisitCode,
        templateType: srcTemplate,
        recordedDate: srcDate,
        summaryData: srcSummary,
        enteredBy: actor.displayName || 'Clinical Staff',
        signedBy: srcStatus === 'Signed' ? actor.displayName : '',
        status: srcStatus,
      });
      if (signatureMeta?.signatureMeaning) {
        await recordAuditLog(workspaceId, actor, {
          module: 'Subjects & Visits',
          action: 'SIGN_OFF',
          entityType: 'ESourceRecord',
          entityId: id,
          summary: `Electronically attested ${srcTemplate} eSource for ${targetSub.subjectCode} (${srcVisitCode}).`,
          signatureMeaning: signatureMeta.signatureMeaning,
          reasonForChange: signatureMeta.reasonForChange,
        });
      }
      onToast('success', `eSource worksheet saved for ${targetSub.subjectCode}.`);
      setSrcSummary('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to capture eSource.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateESource = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSub = subjects.find((s) => s.id === effectiveSrcSubjectId);
    if (!effectiveSrcTrialId || !targetSub) {
      onToast('error', 'Select an active subject before capturing eSource.');
      return;
    }
    if (srcStatus === 'Signed' && !isLeadOrPi) {
      onToast('error', 'Only a Principal Investigator or Sponsor Lead can electronically sign eSource.');
      return;
    }
    if (srcStatus === 'Signed') {
      setESignRequest({
        title: `Sign eSource · ${targetSub.subjectCode} (${srcVisitCode})`,
        actionSummary: `Verify and electronically sign ${srcTemplate} eSource record for ${targetSub.subjectCode}.`,
        onConfirm: persistCreateESource,
      });
      return;
    }
    await persistCreateESource();
  };

  const persistUpdateESource = async (signatureMeta?: SignatureMetadata) => {
    if (!editingESource) return;
    setSubmitting(true);
    try {
      await updateESourceRecord(
        workspaceId,
        editingESource.id,
        editingESource.subjectCode,
        actor,
        {
          visitCode: editSrcVisitCode,
          templateType: editSrcTemplate,
          recordedDate: editSrcDate,
          summaryData: editSrcSummary,
          enteredBy: editingESource.enteredBy,
          signedBy: editSrcStatus === 'Signed' ? actor.displayName : editingESource.signedBy,
          status: editSrcStatus,
        },
        signatureMeta
      );
      onToast('success', `Updated eSource record for ${editingESource.subjectCode}.`);
      setEditingESource(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update eSource.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateESource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingESource) return;
    if ((editingESource.status === 'Signed' || editSrcStatus === 'Signed') && !isLeadOrPi) {
      onToast('error', 'PI or Sponsor Lead signature authority required for Signed eSource records.');
      return;
    }
    if (editSrcStatus === 'Signed') {
      setESignRequest({
        title: `Sign eSource · ${editingESource.subjectCode} (${editSrcVisitCode})`,
        actionSummary: `Electronically sign ${editSrcTemplate} eSource worksheet for ${editingESource.subjectCode}.`,
        onConfirm: persistUpdateESource,
      });
      return;
    }
    await persistUpdateESource();
  };

  const handleCreateEConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSub = subjects.find((s) => s.id === effectiveCnsSubjectId);
    if (!effectiveCnsTrialId || !targetSub) {
      onToast('error', 'Select a subject before logging eConsent.');
      return;
    }
    setSubmitting(true);
    try {
      await createEConsentRecord(workspaceId, actor, {
        trialId: effectiveCnsTrialId,
        subjectId: targetSub.id,
        subjectCode: targetSub.subjectCode,
        siteNumber: targetSub.siteNumber,
        icfVersion: cnsIcfVersion,
        consentType: cnsType,
        signedDate: cnsStatus === 'Signed' ? cnsSignedDate || todayIso : '',
        participantMethod: cnsMethod,
        status: cnsStatus,
      });
      onToast('success', `eConsent logged for ${targetSub.subjectCode}.`);
      setEConsentCreateOpen(false);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to log eConsent.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateEConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEConsent) return;
    setSubmitting(true);
    try {
      await updateEConsentRecord(
        workspaceId,
        editingEConsent.id,
        editingEConsent.subjectCode,
        actor,
        {
          icfVersion: editCnsVersion,
          consentType: editCnsType,
          signedDate:
            editCnsStatus === 'Signed' ? editCnsSignedDate || todayIso : editCnsSignedDate,
          participantMethod: editCnsMethod,
          status: editCnsStatus,
        }
      );
      onToast('success', `Updated eConsent for ${editingEConsent.subjectCode}.`);
      setEditingEConsent(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update eConsent.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSub = subjects.find((s) => s.id === effectiveRemSubjectId);
    if (!effectiveRemTrialId || !targetSub) {
      onToast('error', 'Select a subject before queueing a visit reminder.');
      return;
    }
    setSubmitting(true);
    try {
      await createVisitReminder(workspaceId, actor, {
        trialId: effectiveRemTrialId,
        subjectId: targetSub.id,
        subjectCode: targetSub.subjectCode,
        visitCode: remVisitCode,
        channel: remChannel,
        scheduledFor: remDate,
        messagePreview: remMessage,
        status: remStatus,
      });
      onToast('success', `Visit reminder queued for ${targetSub.subjectCode}.`);
      setRemMessage('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to queue visit reminder.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickReminderStatus = async (rem: VisitReminder, nextStatus: ReminderStatus) => {
    setSubmitting(true);
    try {
      await updateVisitReminder(workspaceId, rem.id, rem.subjectCode, actor, {
        channel: rem.channel,
        scheduledFor: rem.scheduledFor,
        messagePreview: rem.messagePreview,
        status: nextStatus,
      });
      onToast('success', `Reminder for ${rem.subjectCode} marked ${nextStatus}.`);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update reminder.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReminder) return;
    setSubmitting(true);
    try {
      await updateVisitReminder(
        workspaceId,
        editingReminder.id,
        editingReminder.subjectCode,
        actor,
        {
          channel: editRemChannel,
          scheduledFor: editRemDate,
          messagePreview: editRemMessage,
          status: editRemStatus,
        }
      );
      onToast('success', `Updated reminder for ${editingReminder.subjectCode}.`);
      setEditingReminder(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update reminder.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'meridian-subjects.csv',
      ['Subject ID', 'Site #', 'Protocol', 'Screening Date', 'Consent Date', 'Arm', 'Status'],
      filteredSubjects.map((s) => [
        s.subjectCode,
        s.siteNumber,
        trialById.get(s.trialId)?.protocolCode || s.trialId,
        s.screeningDate,
        s.consentDate,
        s.randomizationArm,
        s.status,
      ])
    );
  };

  const handleExportJson = () => {
    downloadJson('meridian-subjects.json', {
      exportedAt: new Date().toISOString(),
      subjects: filteredSubjects.map((s) => ({
        subjectCode: s.subjectCode,
        siteNumber: s.siteNumber,
        protocolCode: trialById.get(s.trialId)?.protocolCode || s.trialId,
        screeningDate: s.screeningDate,
        consentDate: s.consentDate,
        randomizationArm: s.randomizationArm,
        status: s.status,
        visits: (visitsBySubject.get(s.id) || []).map((v) => ({
          visitCode: v.visitCode,
          visitName: v.visitName,
          scheduledDate: v.scheduledDate,
          actualDate: v.actualDate,
          windowStatus: v.windowStatus,
        })),
      })),
    });
  };

  const handleExportVisitsBundle = () => {
    const filteredIds = new Set(filteredSubjects.map((s) => s.id));
    downloadMultiSectionCsv('meridian-subjects-and-visits.csv', [
      {
        title: 'Subjects',
        headers: ['Subject ID', 'Site #', 'Protocol', 'Screening Date', 'Consent Date', 'Arm', 'Status'],
        rows: filteredSubjects.map((s) => [
          s.subjectCode,
          s.siteNumber,
          trialById.get(s.trialId)?.protocolCode || s.trialId,
          s.screeningDate,
          s.consentDate,
          s.randomizationArm,
          s.status,
        ]),
      },
      {
        title: 'Protocol Visits',
        headers: ['Subject ID', 'Protocol', 'Visit Code', 'Visit Name', 'Scheduled Date', 'Actual Date', 'Window Status', 'Notes'],
        rows: visits
          .filter((v) => filteredIds.has(v.subjectId))
          .map((v) => [
            v.subjectCode,
            trialById.get(v.trialId)?.protocolCode || v.trialId,
            v.visitCode,
            v.visitName,
            v.scheduledDate,
            v.actualDate || '—',
            v.windowStatus,
            v.notes,
          ]),
      },
    ]);
  };

  const handleExportSingleSubjectVisits = () => {
    if (!selectedSubject) return;
    const rows = visitsBySubject.get(selectedSubject.id) || [];
    executeAuditedExport('Subjects & Visits', `${selectedSubject.subjectCode} Visit Schedule CSV`, () => {
      downloadCsv(
        `${selectedSubject.subjectCode.toLowerCase()}-visit-schedule.csv`,
        ['Subject ID', 'Visit Code', 'Visit Name', 'Scheduled Date', 'Actual Date', 'Window Status', 'Notes'],
        rows.map((v) => [
          v.subjectCode,
          v.visitCode,
          v.visitName,
          v.scheduledDate,
          v.actualDate || '—',
          v.windowStatus,
          v.notes,
        ])
      );
    });
  };

  const activeSubjectVisits = selectedSubject ? visitsBySubject.get(selectedSubject.id) || [] : [];
  const activeSubjectEConsents = useMemo(
    () =>
      selectedSubject
        ? eConsentRecords.filter((c) => c.subjectId === selectedSubject.id)
        : [],
    [selectedSubject, eConsentRecords]
  );
  const activeSubjectESourceCount = useMemo(
    () =>
      selectedSubject
        ? eSourceRecords.filter((r) => r.subjectId === selectedSubject.id).length
        : 0,
    [selectedSubject, eSourceRecords]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Subject Screening, eSource, eConsent &amp; Visits
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            De-identified enrollment lifecycle from volunteer pre-screening to eConsent, eSource capture, reminders, and protocol visits.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {volunteers.length === 0 &&
            eSourceRecords.length === 0 &&
            trials.length > 0 &&
            sites.length > 0 && (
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
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {activeSubTab === 'enrolled'
                ? 'Screen Subject'
                : activeSubTab === 'volunteers'
                ? 'Log Volunteer'
                : activeSubTab === 'esource'
                ? 'Capture eSource'
                : 'Queue Reminder'}
            </span>
          </button>
        </div>
      </div>

      {/* Module Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { key: 'enrolled' as SubjectsSubTab, label: `Enrolled Subjects (${subjects.length})` },
            {
              key: 'volunteers' as SubjectsSubTab,
              label: `Pre-Screening Volunteers (${volunteers.length})`,
            },
            {
              key: 'esource' as SubjectsSubTab,
              label: `eSource & eConsent (${eSourceRecords.length + eConsentRecords.length})`,
            },
            {
              key: 'reminders' as SubjectsSubTab,
              label: `Visit Reminders (${visitReminders.length})`,
            },
          ]
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              onCloseCreate();
              setSearchQuery('');
              onChangeSubTab(tab.key);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === tab.key
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeSubTab === 'enrolled' && (
        <section className="bg-white border border-slate-200 rounded-lg">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', ...SUBJECT_STATUSES] as const).map((st) => {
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
                    {st === 'ALL' ? 'All Subjects' : st}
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
                  placeholder="Search subject ID, site #..."
                  className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
                />
              </div>
              <ExportMenu
                moduleName="Subjects & Visits"
                onExportCsv={handleExportCsv}
                onExportJson={handleExportJson}
                onExportFullBundle={handleExportVisitsBundle}
                fullBundleLabel="Subjects + Visits (CSV)"
                disabled={filteredSubjects.length === 0}
              />
            </div>
          </div>

          {subjects.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <h3 className="text-base font-semibold text-slate-900">No subjects screened yet</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Screen your first de-identified subject at an active investigative site and generate their protocol visit schedule.
              </p>
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Screen First Subject
              </button>
            </div>
          ) : filteredSubjects.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">No subjects match your current filters</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                }}
                className="mt-3 text-xs font-medium text-blue-700 hover:underline"
              >
                Clear subject filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4 whitespace-nowrap">Subject ID</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Site #</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Protocol</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Randomization Arm</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Screening</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Visits</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Schedule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSubjects.map((sub) => {
                    const subVisits = visitsBySubject.get(sub.id) || [];
                    const completed = subVisits.filter(
                      (v) => v.windowStatus === 'Completed On Time' || v.windowStatus === 'Out of Window'
                    ).length;
                    return (
                      <tr key={sub.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                          {sub.subjectCode}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                          {sub.siteNumber}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                          {trialById.get(sub.trialId)?.protocolCode || '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {sub.randomizationArm}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusText value={sub.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                          {sub.screeningDate}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                          {completed} / {subVisits.length}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openSubjectDrawer(sub)}
                            className="text-xs font-medium text-blue-700 hover:underline"
                          >
                            Manage &amp; Visits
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
      )}

      {activeSubTab === 'volunteers' && (
        <section className="bg-white border border-slate-200 rounded-lg">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', ...VOLUNTEER_DISPOSITIONS] as const).map((disp) => (
                <button
                  key={disp}
                  type="button"
                  onClick={() => setVolunteerFilter(disp)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    volunteerFilter === disp
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {disp === 'ALL' ? 'All Leads' : disp}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search candidate code, initials, site..."
                  className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md"
                />
              </div>
              <ExportMenu
                moduleName="Pre-Screening Volunteers"
                onExportCsv={() =>
                  downloadCsv(
                    'meridian-volunteers.csv',
                    ['Candidate Code', 'Initials', 'Protocol', 'Site #', 'Interest Area', 'Pre-Screen Date', 'Disposition', 'Notes'],
                    filteredVolunteers.map((v) => [
                      v.candidateCode,
                      v.initials,
                      trialById.get(v.trialId)?.protocolCode || '—',
                      v.siteNumber,
                      v.interestArea,
                      v.preScreenDate,
                      v.disposition,
                      v.screeningNotes,
                    ])
                  )
                }
                onExportJson={() => downloadJson('meridian-volunteers.json', filteredVolunteers)}
                disabled={filteredVolunteers.length === 0}
              />
            </div>
          </div>

          {filteredVolunteers.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <h3 className="text-base font-semibold text-slate-900">No volunteer pre-screenings logged</h3>
              <p className="text-sm text-slate-500 mt-1">
                Capture volunteer pre-screen leads and convert qualified candidates into enrolled study subjects.
              </p>
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Log Volunteer Lead
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Candidate</th>
                    <th className="py-2.5 px-4">Protocol / Target Site</th>
                    <th className="py-2.5 px-4">Interest Area</th>
                    <th className="py-2.5 px-4">Pre-Screen Date</th>
                    <th className="py-2.5 px-4">Disposition</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredVolunteers.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-mono-tabular font-medium text-slate-900">
                          {v.candidateCode} ({v.initials})
                        </p>
                        {v.screeningNotes && (
                          <p className="text-slate-500 line-clamp-1 mt-0.5">{v.screeningNotes}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                        {trialById.get(v.trialId)?.protocolCode || '—'} · {v.siteNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{v.interestArea}</td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                        {v.preScreenDate}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText value={v.disposition} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {v.disposition !== 'Converted' && v.disposition !== 'Ineligible' && (
                            <button
                              type="button"
                              onClick={() => openConvertVolunteer(v)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5" />
                              <span>Convert to Subject</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingVolunteer(v);
                              setEditVolInterest(v.interestArea);
                              setEditVolDisp(v.disposition);
                              setEditVolNotes(v.screeningNotes);
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
                          >
                            Manage
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeSubTab === 'esource' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex bg-slate-100 p-1 rounded-md self-start">
              <button
                type="button"
                onClick={() => setESourceSubMode('esource')}
                className={`px-3 py-1.5 text-xs font-medium rounded ${
                  eSourceSubMode === 'esource' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Electronic Source Worksheets ({filteredESource.length})
              </button>
              <button
                type="button"
                onClick={() => setESourceSubMode('econsent')}
                className={`px-3 py-1.5 text-xs font-medium rounded ${
                  eSourceSubMode === 'econsent' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Digital eConsent Log ({filteredEConsents.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {eSourceSubMode === 'esource' ? (
                <select
                  aria-label="Filter eSource status"
                  value={eSourceStatusFilter}
                  onChange={(e) => setESourceStatusFilter(e.target.value as 'ALL' | ESourceStatus)}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
                >
                  <option value="ALL">All Worksheets</option>
                  {ESOURCE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <button
                  type="button"
                  onClick={() => setEConsentCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>Log eConsent</span>
                </button>
              )}
            </div>
          </div>

          {eSourceSubMode === 'esource' ? (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              {filteredESource.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-medium text-slate-900">No eSource worksheets recorded</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Capture structured clinical observations and route for PI electronic sign-off.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                        <th className="py-2.5 px-4">Subject / Visit</th>
                        <th className="py-2.5 px-4">Template</th>
                        <th className="py-2.5 px-4">Clinical Observations</th>
                        <th className="py-2.5 px-4">Entered / Signed By</th>
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredESource.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                            <p className="font-medium text-slate-900">{r.subjectCode}</p>
                            <p className="text-slate-500">
                              {r.siteNumber} · {r.visitCode}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-slate-800 whitespace-nowrap">{r.templateType}</td>
                          <td className="py-3 px-4 text-slate-700 max-w-md">{r.summaryData}</td>
                          <td className="py-3 px-4 text-slate-600">
                            <p>{r.enteredBy}</p>
                            {r.signedBy && (
                              <p className="text-[11px] text-emerald-700">Signed: {r.signedBy}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                            {r.recordedDate}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText value={r.status} />
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingESource(r);
                                setEditSrcVisitCode(r.visitCode);
                                setEditSrcTemplate(r.templateType);
                                setEditSrcDate(r.recordedDate);
                                setEditSrcSummary(r.summaryData);
                                setEditSrcStatus(r.status);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
                            >
                              {r.status === 'Signed' ? 'View' : 'Review / Sign'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              {filteredEConsents.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-medium text-slate-900">No eConsent records logged</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Track ICF versions, remote/on-site eConsent signatures, and protocol amendment re-consents.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                        <th className="py-2.5 px-4">Subject / Site</th>
                        <th className="py-2.5 px-4">Consent Type</th>
                        <th className="py-2.5 px-4">ICF Version</th>
                        <th className="py-2.5 px-4">Method</th>
                        <th className="py-2.5 px-4">Signed Date</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredEConsents.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                            <p className="font-medium text-slate-900">{c.subjectCode}</p>
                            <p className="text-slate-500">{c.siteNumber}</p>
                          </td>
                          <td className="py-3 px-4 text-slate-800">{c.consentType}</td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-700">{c.icfVersion}</td>
                          <td className="py-3 px-4 text-slate-700">{c.participantMethod}</td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                            {c.signedDate || '—'}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText value={c.status} />
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEConsent(c);
                                setEditCnsVersion(c.icfVersion);
                                setEditCnsType(c.consentType);
                                setEditCnsMethod(c.participantMethod);
                                setEditCnsSignedDate(c.signedDate);
                                setEditCnsStatus(c.status);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
                            >
                              Update
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {activeSubTab === 'reminders' && (
        <section className="bg-white border border-slate-200 rounded-lg">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search subject, visit code, channel, or message..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md"
              />
            </div>

            <select
              aria-label="Filter visit reminders by status"
              value={reminderFilter}
              onChange={(e) => setReminderFilter(e.target.value as 'ALL' | ReminderStatus)}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
            >
              <option value="ALL">All Reminders ({visitReminders.length})</option>
              {REMINDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {filteredReminders.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <BellRing className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <h3 className="text-base font-semibold text-slate-900">No visit reminders queued</h3>
              <p className="text-sm text-slate-500 mt-1">
                Schedule SMS or email visit reminders to reduce missed protocol windows.
              </p>
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
              >
                Queue Reminder
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-4">Subject / Visit</th>
                    <th className="py-2.5 px-4">Channel</th>
                    <th className="py-2.5 px-4">Scheduled For</th>
                    <th className="py-2.5 px-4">Message Preview</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredReminders.map((rem) => (
                    <tr key={rem.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        <p className="font-medium text-slate-900">{rem.subjectCode}</p>
                        <p className="text-slate-500">{rem.visitCode}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{rem.channel}</td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                        {rem.scheduledFor}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-md">{rem.messagePreview}</td>
                      <td className="py-3 px-4">
                        <StatusText value={rem.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {rem.status === 'Scheduled' && (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleQuickReminderStatus(rem, 'Sent')}
                              className="px-2 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                            >
                              Mark Sent
                            </button>
                          )}
                          {rem.status === 'Sent' && (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleQuickReminderStatus(rem, 'Confirmed')}
                              className="px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                            >
                              Confirm
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReminder(rem);
                              setEditRemChannel(rem.channel);
                              setEditRemDate(rem.scheduledFor);
                              setEditRemMessage(rem.messagePreview);
                              setEditRemStatus(rem.status);
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
                          >
                            Manage
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Screen Subject Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'enrolled'}
        onClose={onCloseCreate}
        title="Screen New Subject"
        subtitle="De-identified Subject Registration"
      >
        <form onSubmit={handleScreenSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                required
                value={effectiveCreateTrialId}
                onChange={(e) => {
                  setTrialId(e.target.value);
                  setSiteId('');
                }}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {trials.length === 0 ? (
                  <option value="">No protocols available</option>
                ) : (
                  trials.map((t) => (
                    <option key={t.id} value={t.id}>{t.protocolCode}</option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Investigative Site</label>
              <select
                required
                value={effectiveSiteId}
                onChange={(e) => setSiteId(e.target.value)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {availableSitesForTrial.length === 0 ? (
                  <option value="">No sites for selected protocol</option>
                ) : (
                  availableSitesForTrial.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.siteNumber} · {s.institutionName}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              De-identified Subject ID
            </label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.SUBJECT_CODE_MAX}
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value.toUpperCase())}
              placeholder="SUBJ-101-004"
              className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Screening Date</label>
              <input
                type="date"
                required
                value={screeningDate}
                onChange={(e) => setScreeningDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ICF Consent Date</label>
              <input
                type="date"
                value={consentDate}
                onChange={(e) => setConsentDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Randomization Arm</label>
              <select
                value={randomizationArm}
                onChange={(e) => setRandomizationArm(e.target.value as RandomizationArm)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {ARMS.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SubjectStatus)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {SUBJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 pt-1 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={createSchedule}
              onChange={(e) => setCreateSchedule(e.target.checked)}
              className="rounded border-slate-300 text-blue-700"
            />
            <span>Generate standard 4-visit protocol schedule (Screening, Baseline, Week 4, Week 12)</span>
          </label>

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
              disabled={submitting || !effectiveSiteId}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'Registering...' : 'Register Subject'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Subject Randomization & Visit Schedule Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedSubject)}
        onClose={() => setSelectedSubject(null)}
        title={selectedSubject ? selectedSubject.subjectCode : 'Subject'}
        subtitle={
          selectedSubject
            ? `${selectedSubject.siteNumber} · ${trialById.get(selectedSubject.trialId)?.protocolCode || ''}`
            : undefined
        }
        widthClass="max-w-2xl"
      >
        {selectedSubject && (
          <div className="space-y-8">
            <form onSubmit={handleUpdateSubject} className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Consent, Randomization &amp; Disposition
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Consent Date</label>
                  <input
                    type="date"
                    value={editConsentDate}
                    onChange={(e) => setEditConsentDate(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono-tabular border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Treatment Arm</label>
                  <select
                    value={editArm}
                    onChange={(e) => setEditArm(e.target.value as RandomizationArm)}
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {ARMS.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as SubjectStatus)}
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {SUBJECT_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
                >
                  {submitting ? 'Updating...' : 'Update Disposition'}
                </button>
              </div>
            </form>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-medium text-slate-700">eConsent &amp; eSource Summary:</span>{' '}
                <span className="text-slate-600">
                  {activeSubjectEConsents.length > 0
                    ? `${activeSubjectEConsents[0].icfVersion} (${activeSubjectEConsents[0].status})`
                    : 'No eConsent logged'}
                  {' · '}
                  <strong className="font-mono-tabular text-slate-900">
                    {activeSubjectESourceCount}
                  </strong>{' '}
                  eSource worksheet(s)
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedSubject(null);
                  onChangeSubTab('esource');
                }}
                className="font-medium text-blue-700 hover:underline"
              >
                Open eSource &amp; eConsent
              </button>
            </div>

            <div className="border-t border-slate-200 pt-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Protocol Visit Schedule ({activeSubjectVisits.length})
                </h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleExportSingleSubjectVisits}
                    disabled={activeSubjectVisits.length === 0}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Schedule</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddVisit((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>{showAddVisit ? 'Close Form' : 'Schedule Visit'}</span>
                  </button>
                </div>
              </div>

              {showAddVisit && (
                <form
                  onSubmit={handleAddVisit}
                  className="mb-4 p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Code</label>
                      <input
                        type="text"
                        required
                        maxLength={SCHEMA_LIMITS.VISIT_CODE_MAX}
                        value={visitCode}
                        onChange={(e) => setVisitCode(e.target.value.toUpperCase())}
                        className="w-full h-8 px-2.5 text-xs font-mono-tabular bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Visit Name</label>
                      <input
                        type="text"
                        required
                        maxLength={SCHEMA_LIMITS.VISIT_NAME_MAX}
                        value={visitName}
                        onChange={(e) => setVisitName(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Target Date</label>
                      <input
                        type="date"
                        required
                        value={visitSchedDate}
                        onChange={(e) => setVisitSchedDate(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs font-mono-tabular bg-white border border-slate-300 rounded"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Notes</label>
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.VISIT_NOTES_MAX}
                      value={visitNotes}
                      onChange={(e) => setVisitNotes(e.target.value)}
                      placeholder="Protocol procedures or fasting requirements..."
                      className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded hover:bg-blue-800"
                    >
                      Add Visit
                    </button>
                  </div>
                </form>
              )}

              {activeSubjectVisits.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No protocol visits scheduled for this subject yet.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-100">
                  {activeSubjectVisits.map((v) => (
                    <div key={v.id} className="px-4 py-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono-tabular font-semibold text-slate-900">
                            {v.visitCode}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="font-medium text-slate-800 truncate">{v.visitName}</span>
                        </div>
                        <p className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                          Target {v.scheduledDate}
                          {v.actualDate ? ` · Actual ${v.actualDate}` : ''}
                        </p>
                        {v.notes && <p className="text-xs text-slate-600 mt-1">{v.notes}</p>}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Window status for ${v.visitCode}`}
                          value={v.windowStatus}
                          onChange={(e) =>
                            handleUpdateVisitStatus(v, e.target.value as VisitWindowStatus)
                          }
                          className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-800"
                        >
                          {VISIT_STATUSES.map((ws) => (
                            <option key={ws} value={ws}>{ws}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* Log Volunteer Lead Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'volunteers'}
        onClose={onCloseCreate}
        title="Log Pre-Screening Volunteer"
        subtitle="Volunteer Recruitment & Eligibility Funnel"
      >
        <form onSubmit={handleCreateVolunteer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                required
                value={effectiveVolTrialId}
                onChange={(e) => {
                  setVolTrialId(e.target.value);
                  setVolSiteId('');
                }}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {trials.map((t) => (
                  <option key={t.id} value={t.id}>{t.protocolCode}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Site</label>
              <select
                required
                value={effectiveVolSiteId}
                onChange={(e) => setVolSiteId(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {availableVolSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.siteNumber} · {s.institutionName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Candidate Code</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.SUBJECT_CODE_MAX}
                value={volCode}
                onChange={(e) => setVolCode(e.target.value.toUpperCase())}
                placeholder="VOL-101-015"
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initials</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.VOLUNTEER_INITIALS_MAX}
                value={volInitials}
                onChange={(e) => setVolInitials(e.target.value.toUpperCase())}
                placeholder="A.B."
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pre-Screen Date</label>
              <input
                type="date"
                required
                value={volDate}
                onChange={(e) => setVolDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Therapeutic Interest Area</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.THERAPEUTIC_AREA_MAX}
                value={volInterest}
                onChange={(e) => setVolInterest(e.target.value)}
                placeholder="e.g., Stage IV NSCLC"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Disposition</label>
              <select
                value={volDisp}
                onChange={(e) => setVolDisp(e.target.value as VolunteerDisposition)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {VOLUNTEER_DISPOSITIONS.filter((d) => d !== 'Converted').map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Pre-Screening Notes</label>
            <textarea
              rows={3}
              maxLength={SCHEMA_LIMITS.VISIT_NOTES_MAX}
              value={volNotes}
              onChange={(e) => setVolNotes(e.target.value)}
              placeholder="Phone screen eligibility notes..."
              className="w-full p-3 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onCloseCreate}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !effectiveVolSiteId}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Log Candidate'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit Volunteer Drawer */}
      <SlideOverDrawer
        open={Boolean(editingVolunteer)}
        onClose={() => setEditingVolunteer(null)}
        title="Manage Volunteer Candidate"
        subtitle={editingVolunteer ? `${editingVolunteer.candidateCode} · ${editingVolunteer.siteNumber}` : ''}
      >
        {editingVolunteer && (
          <form onSubmit={handleUpdateVolunteer} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Interest Area</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.THERAPEUTIC_AREA_MAX}
                value={editVolInterest}
                onChange={(e) => setEditVolInterest(e.target.value)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Disposition</label>
              <select
                value={editVolDisp}
                onChange={(e) => setEditVolDisp(e.target.value as VolunteerDisposition)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {VOLUNTEER_DISPOSITIONS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Screening Notes</label>
              <textarea
                rows={3}
                maxLength={SCHEMA_LIMITS.VISIT_NOTES_MAX}
                value={editVolNotes}
                onChange={(e) => setEditVolNotes(e.target.value)}
                className="w-full p-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingVolunteer(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Convert Volunteer to Subject Drawer */}
      <SlideOverDrawer
        open={Boolean(convertingVolunteer)}
        onClose={() => setConvertingVolunteer(null)}
        title="Convert Volunteer to Enrolled Subject"
        subtitle={convertingVolunteer ? `${convertingVolunteer.candidateCode} (${convertingVolunteer.initials}) → ${convertingVolunteer.siteNumber}` : ''}
      >
        {convertingVolunteer && (
          <form onSubmit={handleConvertVolunteer} className="space-y-4">
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3">
              Converting this candidate creates a de-identified study subject, generates a 4-visit protocol schedule, updates enrollment counts, and logs a CONVERT event in the 21 CFR Part 11 audit trail.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New De-identified Subject Code</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.SUBJECT_CODE_MAX}
                value={convSubjectCode}
                onChange={(e) => setConvSubjectCode(e.target.value.toUpperCase())}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Screening Date</label>
                <input
                  type="date"
                  required
                  value={convScreeningDate}
                  onChange={(e) => setConvScreeningDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ICF Consent Date</label>
                <input
                  type="date"
                  value={convConsentDate}
                  onChange={(e) => setConvConsentDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Subject Status</label>
              <select
                value={convStatus}
                onChange={(e) => setConvStatus(e.target.value as SubjectStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="Screening">Screening</option>
                <option value="Enrolled">Enrolled</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setConvertingVolunteer(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50"
              >
                {submitting ? 'Converting...' : 'Confirm Conversion'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Capture eSource Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'esource'}
        onClose={onCloseCreate}
        title="Capture Electronic Source (eSource)"
        subtitle="Structured Direct Data Capture & PI Sign-Off"
      >
        <form onSubmit={handleCreateESource} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                required
                value={effectiveSrcTrialId}
                onChange={(e) => {
                  setSrcTrialId(e.target.value);
                  setSrcSubjectId('');
                }}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {trials.map((t) => (
                  <option key={t.id} value={t.id}>{t.protocolCode}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                required
                value={effectiveSrcSubjectId}
                onChange={(e) => setSrcSubjectId(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular bg-white border border-slate-300 rounded-md"
              >
                {availableSrcSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subjectCode} ({s.siteNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Visit Code</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.VISIT_CODE_MAX}
                value={srcVisitCode}
                onChange={(e) => setSrcVisitCode(e.target.value.toUpperCase())}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Template</label>
              <select
                value={srcTemplate}
                onChange={(e) => setSrcTemplate(e.target.value as ESourceTemplateType)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {ESOURCE_TEMPLATES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Recorded Date</label>
              <input
                type="date"
                required
                value={srcDate}
                onChange={(e) => setSrcDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Source Observations</label>
            <textarea
              rows={4}
              required
              maxLength={SCHEMA_LIMITS.ESOURCE_DATA_MAX}
              value={srcSummary}
              onChange={(e) => setSrcSummary(e.target.value)}
              placeholder="Enter vital signs, eligibility criteria checks, lab metrics, or concomitant medication updates..."
              className="w-full p-3 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Workflow Status</label>
            <select
              value={srcStatus}
              onChange={(e) => setSrcStatus(e.target.value as ESourceStatus)}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
            >
              {ESOURCE_STATUSES.map((st) => (
                <option key={st} value={st} disabled={st === 'Signed' && !isLeadOrPi}>
                  {st}
                  {st === 'Signed' && !isLeadOrPi ? ' (PI / Sponsor Lead only)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onCloseCreate}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !effectiveSrcSubjectId}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save eSource'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit / Sign eSource Drawer */}
      <SlideOverDrawer
        open={Boolean(editingESource)}
        onClose={() => setEditingESource(null)}
        title="Review & Sign eSource Record"
        subtitle={editingESource ? `${editingESource.subjectCode} · ${editingESource.visitCode}` : ''}
      >
        {editingESource && (
          <form onSubmit={handleUpdateESource} className="space-y-4">
            {editingESource.status === 'Signed' && !isLeadOrPi && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2 text-xs text-amber-800">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This eSource record was electronically signed by {editingESource.signedBy}. PI or Sponsor Lead authority is required to amend signed source data.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Visit Code</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.VISIT_CODE_MAX}
                  value={editSrcVisitCode}
                  onChange={(e) => setEditSrcVisitCode(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Template</label>
                <select
                  value={editSrcTemplate}
                  onChange={(e) => setEditSrcTemplate(e.target.value as ESourceTemplateType)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {ESOURCE_TEMPLATES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Recorded Date</label>
                <input
                  type="date"
                  required
                  value={editSrcDate}
                  onChange={(e) => setEditSrcDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Observations</label>
              <textarea
                rows={4}
                required
                maxLength={SCHEMA_LIMITS.ESOURCE_DATA_MAX}
                value={editSrcSummary}
                onChange={(e) => setEditSrcSummary(e.target.value)}
                className="w-full p-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sign-Off Status</label>
              <select
                value={editSrcStatus}
                onChange={(e) => setEditSrcStatus(e.target.value as ESourceStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {ESOURCE_STATUSES.map((st) => (
                  <option key={st} value={st} disabled={st === 'Signed' && !isLeadOrPi}>
                    {st}
                    {st === 'Signed' && !isLeadOrPi ? ' (PI / Sponsor Lead only)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingESource(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || (editingESource.status === 'Signed' && !isLeadOrPi)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {editSrcStatus === 'Signed' ? 'Save & Sign Off' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Log eConsent Drawer */}
      <SlideOverDrawer
        open={eConsentCreateOpen}
        onClose={() => setEConsentCreateOpen(false)}
        title="Log Digital eConsent Record"
        subtitle="ICF Version & Electronic Consent Status"
      >
        <form onSubmit={handleCreateEConsent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                required
                value={effectiveCnsTrialId}
                onChange={(e) => {
                  setCnsTrialId(e.target.value);
                  setCnsSubjectId('');
                }}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {trials.map((t) => (
                  <option key={t.id} value={t.id}>{t.protocolCode}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                required
                value={effectiveCnsSubjectId}
                onChange={(e) => setCnsSubjectId(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular bg-white border border-slate-300 rounded-md"
              >
                {availableCnsSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subjectCode} ({s.siteNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ICF Version</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.REG_VERSION_MAX}
                value={cnsIcfVersion}
                onChange={(e) => setCnsIcfVersion(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Consent Type</label>
              <select
                value={cnsType}
                onChange={(e) => setCnsType(e.target.value as EConsentType)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {ECONSENT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Signing Method</label>
              <select
                value={cnsMethod}
                onChange={(e) => setCnsMethod(e.target.value as EConsentMethod)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {ECONSENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={cnsStatus}
                onChange={(e) => setCnsStatus(e.target.value as EConsentStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {ECONSENT_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Signed Date</label>
              <input
                type="date"
                value={cnsSignedDate}
                onChange={(e) => setCnsSignedDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setEConsentCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !effectiveCnsSubjectId}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save eConsent'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit eConsent Drawer */}
      <SlideOverDrawer
        open={Boolean(editingEConsent)}
        onClose={() => setEditingEConsent(null)}
        title="Update eConsent Record"
        subtitle={editingEConsent ? `${editingEConsent.subjectCode} · ${editingEConsent.siteNumber}` : ''}
      >
        {editingEConsent && (
          <form onSubmit={handleUpdateEConsent} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ICF Version</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.REG_VERSION_MAX}
                  value={editCnsVersion}
                  onChange={(e) => setEditCnsVersion(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Consent Type</label>
                <select
                  value={editCnsType}
                  onChange={(e) => setEditCnsType(e.target.value as EConsentType)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {ECONSENT_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Method</label>
                <select
                  value={editCnsMethod}
                  onChange={(e) => setEditCnsMethod(e.target.value as EConsentMethod)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {ECONSENT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editCnsStatus}
                  onChange={(e) => setEditCnsStatus(e.target.value as EConsentStatus)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {ECONSENT_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Signed Date</label>
                <input
                  type="date"
                  value={editCnsSignedDate}
                  onChange={(e) => setEditCnsSignedDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingEConsent(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                Save eConsent
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Queue Visit Reminder Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'reminders'}
        onClose={onCloseCreate}
        title="Queue Participant Visit Reminder"
        subtitle="SMS & Email Visit Adherence Workflow"
      >
        <form onSubmit={handleCreateReminder} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                required
                value={effectiveRemTrialId}
                onChange={(e) => {
                  setRemTrialId(e.target.value);
                  setRemSubjectId('');
                }}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {trials.map((t) => (
                  <option key={t.id} value={t.id}>{t.protocolCode}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                required
                value={effectiveRemSubjectId}
                onChange={(e) => setRemSubjectId(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular bg-white border border-slate-300 rounded-md"
              >
                {availableRemSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subjectCode} ({s.siteNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Visit Code</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.VISIT_CODE_MAX}
                value={remVisitCode}
                onChange={(e) => setRemVisitCode(e.target.value.toUpperCase())}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
              <select
                value={remChannel}
                onChange={(e) => setRemChannel(e.target.value as ReminderChannel)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {REMINDER_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>{ch}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Send Date</label>
              <input
                type="date"
                required
                value={remDate}
                onChange={(e) => setRemDate(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Message Preview</label>
            <textarea
              rows={3}
              required
              maxLength={SCHEMA_LIMITS.REMINDER_MSG_MAX}
              value={remMessage}
              onChange={(e) => setRemMessage(e.target.value)}
              placeholder="Reminder: Please fast 8 hours prior to your morning protocol visit..."
              className="w-full p-3 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Initial Status</label>
            <select
              value={remStatus}
              onChange={(e) => setRemStatus(e.target.value as ReminderStatus)}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
            >
              {REMINDER_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onCloseCreate}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !effectiveRemSubjectId}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Queueing...' : 'Queue Reminder'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit Reminder Drawer */}
      <SlideOverDrawer
        open={Boolean(editingReminder)}
        onClose={() => setEditingReminder(null)}
        title="Manage Visit Reminder"
        subtitle={editingReminder ? `${editingReminder.subjectCode} · ${editingReminder.visitCode}` : ''}
      >
        {editingReminder && (
          <form onSubmit={handleUpdateReminder} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
                <select
                  value={editRemChannel}
                  onChange={(e) => setEditRemChannel(e.target.value as ReminderChannel)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {REMINDER_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>{ch}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Send Date</label>
                <input
                  type="date"
                  required
                  value={editRemDate}
                  onChange={(e) => setEditRemDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editRemStatus}
                  onChange={(e) => setEditRemStatus(e.target.value as ReminderStatus)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {REMINDER_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Message Preview</label>
              <textarea
                rows={3}
                required
                maxLength={SCHEMA_LIMITS.REMINDER_MSG_MAX}
                value={editRemMessage}
                onChange={(e) => setEditRemMessage(e.target.value)}
                className="w-full p-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingReminder(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                Save Reminder
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      <ESignatureModal
        open={Boolean(eSignRequest)}
        onClose={() => setESignRequest(null)}
        title={eSignRequest?.title || 'eSource Electronic Signature'}
        actionSummary={eSignRequest?.actionSummary || ''}
        defaultMeaning="PI Source Data Verification"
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
