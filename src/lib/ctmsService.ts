import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  generateRecordId,
  handleFirestoreError,
  OperationType,
  sanitizeCode,
  sanitizeText,
} from './firebase';
import {
  AdverseEvent,
  AeReviewStatus,
  AuditAction,
  AuditStatus,
  AuditType,
  BudgetCategory,
  BudgetStatus,
  CausalityType,
  ClinicalSite,
  CtcaeGrade,
  DataRetentionYearsOption,
  DelegationEntry,
  DeviationCategory,
  DeviationSeverity,
  DeviationStatus,
  DoaStatus,
  EConsentMethod,
  EConsentRecord,
  EConsentStatus,
  EConsentType,
  ESourceRecord,
  ESourceStatus,
  ESourceTemplateType,
  GdprDpiaStatus,
  HipaaBaaStatus,
  IdleTimeoutOption,
  IrbStatus,
  MemberRole,
  MonitoringReport,
  MonitorReportStatus,
  MonitorVisitType,
  ParticipantStipend,
  PRIVACY_POLICY_VERSION,
  ProtocolDeviation,
  RandomizationArm,
  RegDocCategory,
  RegDocStatus,
  RegulatoryDoc,
  ReminderChannel,
  ReminderStatus,
  SCHEMA_LIMITS,
  SeriousnessType,
  SiteAudit,
  SiteStatus,
  StipendMethod,
  StipendStatus,
  StudyBudget,
  StudyTask,
  Subject,
  SubjectStatus,
  SubjectVisit,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  Trial,
  TrialPhase,
  TrialStatus,
  UserPrivateInfo,
  VisitReminder,
  VisitWindowStatus,
  VolunteerCandidate,
  VolunteerDisposition,
  Workspace,
  WorkspaceMember,
  WorkspacePrivacyPolicy,
} from '../types/ctms';

export interface SignatureMetadata {
  signatureMeaning?: string;
  reasonForChange?: string;
}

export interface AuditActor {
  uid: string;
  displayName: string;
  role: MemberRole;
}

export async function recordAuditLog(
  workspaceId: string,
  actor: AuditActor,
  input: {
    module: string;
    action: AuditAction;
    entityType: string;
    entityId: string;
    summary: string;
    signatureMeaning?: string;
    reasonForChange?: string;
  }
): Promise<string> {
  const id = generateRecordId('log');
  const path = `workspaces/${workspaceId}/auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'auditLogs', id), {
      id,
      workspaceId,
      module: sanitizeText(input.module, 60),
      action: input.action,
      entityType: sanitizeText(input.entityType, 60),
      entityId: input.entityId,
      summary: sanitizeText(input.summary, SCHEMA_LIMITS.AUDIT_SUMMARY_MAX),
      signatureMeaning: sanitizeText(input.signatureMeaning || '', SCHEMA_LIMITS.SIG_MEANING_MAX),
      reasonForChange: sanitizeText(input.reasonForChange || '', SCHEMA_LIMITS.REASON_MAX),
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName || 'Clinical Staff', SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function ensureUserWorkspace(user: User): Promise<{
  workspace: Workspace;
  member: WorkspaceMember;
  privateInfo: UserPrivateInfo;
}> {
  const uid = user.uid;
  const privatePath = `users/${uid}/private/info`;

  let privateInfo: UserPrivateInfo | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    if (snap.exists()) {
      privateInfo = snap.data() as UserPrivateInfo;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privatePath);
  }

  if (privateInfo?.activeWorkspaceId) {
    const wid = privateInfo.activeWorkspaceId;
    try {
      const wsSnap = await getDoc(doc(db, 'workspaces', wid));
      const memSnap = await getDoc(doc(db, 'workspaces', wid, 'members', uid));
      if (wsSnap.exists() && memSnap.exists()) {
        return {
          workspace: wsSnap.data() as Workspace,
          member: memSnap.data() as WorkspaceMember,
          privateInfo,
        };
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `workspaces/${wid}`);
    }
  }

  // Fallback check if user already owns a workspace
  try {
    const ownedQuery = query(
      collection(db, 'workspaces'),
      where('ownerId', '==', uid),
      limit(1)
    );
    const ownedSnap = await getDocs(ownedQuery);
    if (!ownedSnap.empty) {
      const ws = ownedSnap.docs[0].data() as Workspace;
      const memSnap = await getDoc(doc(db, 'workspaces', ws.id, 'members', uid));
      if (memSnap.exists()) {
        await setDoc(
          doc(db, 'users', uid, 'private', 'info'),
          {
            uid,
            email: user.email || 'user@meridian-ctms.org',
            displayName: sanitizeText(user.displayName || 'Clinical Lead', SCHEMA_LIMITS.PERSON_NAME_MAX),
            activeWorkspaceId: ws.id,
            privacyAttestedAt: '',
            privacyPolicyVersion: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: false }
        );
        const refreshedPriv = await getDoc(doc(db, 'users', uid, 'private', 'info'));
        return {
          workspace: ws,
          member: memSnap.data() as WorkspaceMember,
          privateInfo: refreshedPriv.data() as UserPrivateInfo,
        };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'workspaces');
  }

  // Create initial workspace first (so subsequent member create passes isWorkspaceOwner)
  const workspaceId = generateRecordId('ws');
  const displayName = sanitizeText(user.displayName || 'Clinical Operations Lead', SCHEMA_LIMITS.PERSON_NAME_MAX);
  const email = sanitizeText(user.email || 'user@meridian-ctms.org', 254);

  try {
    await setDoc(doc(db, 'workspaces', workspaceId), {
      id: workspaceId,
      name: `${displayName.split(' ')[0]} Clinical Operations`,
      ownerId: uid,
      seeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `workspaces/${workspaceId}`);
  }

  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'members', uid), {
      uid,
      workspaceId,
      displayName,
      role: 'sponsor_lead' as MemberRole,
      assignedSiteNumber: 'ALL',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `workspaces/${workspaceId}/members/${uid}`);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'private', 'info'), {
      uid,
      email,
      displayName,
      activeWorkspaceId: workspaceId,
      privacyAttestedAt: '',
      privacyPolicyVersion: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, privatePath);
  }

  const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
  const memSnap = await getDoc(doc(db, 'workspaces', workspaceId, 'members', uid));
  const privSnap = await getDoc(doc(db, 'users', uid, 'private', 'info'));

  return {
    workspace: wsSnap.data() as Workspace,
    member: memSnap.data() as WorkspaceMember,
    privateInfo: privSnap.data() as UserPrivateInfo,
  };
}

export async function updateWorkspaceName(workspaceId: string, name: string): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      name: sanitizeText(name, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createTrial(
  workspaceId: string,
  uid: string,
  input: {
    protocolCode: string;
    title: string;
    therapeuticArea: string;
    phase: TrialPhase;
    status: TrialStatus;
    targetEnrollment: number;
    sponsorLead: string;
    startDate: string;
  }
): Promise<string> {
  const id = generateRecordId('trl');
  const path = `workspaces/${workspaceId}/trials/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'trials', id), {
      id,
      workspaceId,
      protocolCode: sanitizeCode(input.protocolCode, SCHEMA_LIMITS.PROTOCOL_CODE_MAX),
      title: sanitizeText(input.title, SCHEMA_LIMITS.TRIAL_TITLE_MAX),
      therapeuticArea: sanitizeText(input.therapeuticArea, SCHEMA_LIMITS.THERAPEUTIC_AREA_MAX),
      phase: input.phase,
      status: input.status,
      targetEnrollment: Math.max(1, Math.min(100000, Math.round(input.targetEnrollment))),
      enrolledCount: 0,
      sponsorLead: sanitizeText(input.sponsorLead, SCHEMA_LIMITS.PERSON_NAME_MAX),
      startDate: input.startDate,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTrial(
  workspaceId: string,
  trialId: string,
  updates: Partial<
    Pick<
      Trial,
      | 'protocolCode'
      | 'title'
      | 'therapeuticArea'
      | 'phase'
      | 'status'
      | 'targetEnrollment'
      | 'enrolledCount'
      | 'sponsorLead'
      | 'startDate'
    >
  >
): Promise<void> {
  const path = `workspaces/${workspaceId}/trials/${trialId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.protocolCode !== undefined)
    payload.protocolCode = sanitizeCode(updates.protocolCode, SCHEMA_LIMITS.PROTOCOL_CODE_MAX);
  if (updates.title !== undefined)
    payload.title = sanitizeText(updates.title, SCHEMA_LIMITS.TRIAL_TITLE_MAX);
  if (updates.therapeuticArea !== undefined)
    payload.therapeuticArea = sanitizeText(updates.therapeuticArea, SCHEMA_LIMITS.THERAPEUTIC_AREA_MAX);
  if (updates.phase !== undefined) payload.phase = updates.phase;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.targetEnrollment !== undefined)
    payload.targetEnrollment = Math.max(1, Math.min(100000, Math.round(updates.targetEnrollment)));
  if (updates.enrolledCount !== undefined)
    payload.enrolledCount = Math.max(0, Math.min(100000, Math.round(updates.enrolledCount)));
  if (updates.sponsorLead !== undefined)
    payload.sponsorLead = sanitizeText(updates.sponsorLead, SCHEMA_LIMITS.PERSON_NAME_MAX);
  if (updates.startDate !== undefined) payload.startDate = updates.startDate;

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'trials', trialId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createSite(
  workspaceId: string,
  uid: string,
  input: {
    trialId: string;
    siteNumber: string;
    institutionName: string;
    cityCountry: string;
    principalInvestigator: string;
    irbStatus: IrbStatus;
    status: SiteStatus;
    targetEnrollment: number;
  }
): Promise<string> {
  const id = generateRecordId('site');
  const path = `workspaces/${workspaceId}/sites/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'sites', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      institutionName: sanitizeText(input.institutionName, SCHEMA_LIMITS.INSTITUTION_MAX),
      cityCountry: sanitizeText(input.cityCountry, SCHEMA_LIMITS.CITY_COUNTRY_MAX),
      principalInvestigator: sanitizeText(input.principalInvestigator, SCHEMA_LIMITS.PERSON_NAME_MAX),
      irbStatus: input.irbStatus,
      status: input.status,
      targetEnrollment: Math.max(1, Math.min(50000, Math.round(input.targetEnrollment))),
      enrolledCount: 0,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSite(
  workspaceId: string,
  siteId: string,
  updates: Partial<
    Pick<
      ClinicalSite,
      | 'siteNumber'
      | 'institutionName'
      | 'cityCountry'
      | 'principalInvestigator'
      | 'irbStatus'
      | 'status'
      | 'targetEnrollment'
      | 'enrolledCount'
    >
  >
): Promise<void> {
  const path = `workspaces/${workspaceId}/sites/${siteId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.siteNumber !== undefined)
    payload.siteNumber = sanitizeCode(updates.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX);
  if (updates.institutionName !== undefined)
    payload.institutionName = sanitizeText(updates.institutionName, SCHEMA_LIMITS.INSTITUTION_MAX);
  if (updates.cityCountry !== undefined)
    payload.cityCountry = sanitizeText(updates.cityCountry, SCHEMA_LIMITS.CITY_COUNTRY_MAX);
  if (updates.principalInvestigator !== undefined)
    payload.principalInvestigator = sanitizeText(updates.principalInvestigator, SCHEMA_LIMITS.PERSON_NAME_MAX);
  if (updates.irbStatus !== undefined) payload.irbStatus = updates.irbStatus;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.targetEnrollment !== undefined)
    payload.targetEnrollment = Math.max(1, Math.min(50000, Math.round(updates.targetEnrollment)));
  if (updates.enrolledCount !== undefined)
    payload.enrolledCount = Math.max(0, Math.min(50000, Math.round(updates.enrolledCount)));

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'sites', siteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function addDaysIso(baseDateStr: string, days: number): string {
  const dt = new Date(`${baseDateStr}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return baseDateStr;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export async function screenSubjectWithSchedule(
  workspaceId: string,
  uid: string,
  input: {
    trialId: string;
    siteId: string;
    siteNumber: string;
    subjectCode: string;
    screeningDate: string;
    consentDate: string;
    randomizationArm: RandomizationArm;
    status: SubjectStatus;
    createStandardVisits: boolean;
  }
): Promise<string> {
  const subjectId = generateRecordId('subj');
  const cleanSubjectCode = sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX);
  const path = `workspaces/${workspaceId}/subjects/${subjectId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'subjects', subjectId), {
      id: subjectId,
      workspaceId,
      trialId: input.trialId,
      siteId: input.siteId,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      subjectCode: cleanSubjectCode,
      screeningDate: input.screeningDate,
      consentDate: input.consentDate,
      randomizationArm: input.randomizationArm,
      status: input.status,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.createStandardVisits) {
      const standardVisits = [
        { code: 'V1-SCR', name: 'Screening & Consent', offset: 0 },
        { code: 'V2-BL', name: 'Baseline / Day 1 Dosing', offset: 14 },
        { code: 'V3-W4', name: 'Week 4 Safety & PK', offset: 42 },
        { code: 'V4-W12', name: 'Week 12 Primary Endpoint', offset: 98 },
      ];
      for (const v of standardVisits) {
        const visitId = generateRecordId('vis');
        batch.set(doc(db, 'workspaces', workspaceId, 'visits', visitId), {
          id: visitId,
          workspaceId,
          trialId: input.trialId,
          subjectId,
          subjectCode: cleanSubjectCode,
          visitName: v.name,
          visitCode: v.code,
          scheduledDate: addDaysIso(input.screeningDate, v.offset),
          actualDate: v.offset === 0 ? input.screeningDate : '',
          windowStatus: v.offset === 0 ? ('Completed On Time' as VisitWindowStatus) : ('Scheduled' as VisitWindowStatus),
          notes: v.offset === 0 ? 'Initial screening labs and ICF verification recorded.' : '',
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (input.status === 'Enrolled' || input.status === 'Randomized') {
      batch.update(doc(db, 'workspaces', workspaceId, 'sites', input.siteId), {
        enrolledCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'workspaces', workspaceId, 'trials', input.trialId), {
        enrolledCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return subjectId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSubject(
  workspaceId: string,
  subject: Subject,
  updates: {
    consentDate: string;
    randomizationArm: RandomizationArm;
    status: SubjectStatus;
  }
): Promise<void> {
  const path = `workspaces/${workspaceId}/subjects/${subject.id}`;
  const wasEnrolled = subject.status === 'Enrolled' || subject.status === 'Randomized' || subject.status === 'Completed';
  const willBeEnrolled = updates.status === 'Enrolled' || updates.status === 'Randomized' || updates.status === 'Completed';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'subjects', subject.id), {
      consentDate: updates.consentDate,
      randomizationArm: updates.randomizationArm,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });

    if (!wasEnrolled && willBeEnrolled) {
      batch.update(doc(db, 'workspaces', workspaceId, 'sites', subject.siteId), {
        enrolledCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'workspaces', workspaceId, 'trials', subject.trialId), {
        enrolledCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createVisit(
  workspaceId: string,
  uid: string,
  input: {
    trialId: string;
    subjectId: string;
    subjectCode: string;
    visitName: string;
    visitCode: string;
    scheduledDate: string;
    actualDate: string;
    windowStatus: VisitWindowStatus;
    notes: string;
  }
): Promise<string> {
  const id = generateRecordId('vis');
  const path = `workspaces/${workspaceId}/visits/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'visits', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      subjectId: input.subjectId,
      subjectCode: sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX),
      visitName: sanitizeText(input.visitName, SCHEMA_LIMITS.VISIT_NAME_MAX),
      visitCode: sanitizeCode(input.visitCode, SCHEMA_LIMITS.VISIT_CODE_MAX),
      scheduledDate: input.scheduledDate,
      actualDate: input.actualDate,
      windowStatus: input.windowStatus,
      notes: sanitizeText(input.notes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVisit(
  workspaceId: string,
  visitId: string,
  updates: Pick<SubjectVisit, 'scheduledDate' | 'actualDate' | 'windowStatus' | 'notes'>
): Promise<void> {
  const path = `workspaces/${workspaceId}/visits/${visitId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'visits', visitId), {
      scheduledDate: updates.scheduledDate,
      actualDate: updates.actualDate,
      windowStatus: updates.windowStatus,
      notes: sanitizeText(updates.notes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createAdverseEvent(
  workspaceId: string,
  uid: string,
  input: {
    trialId: string;
    subjectId: string;
    subjectCode: string;
    siteNumber: string;
    term: string;
    ctcaeGrade: CtcaeGrade;
    seriousness: SeriousnessType;
    causality: CausalityType;
    onsetDate: string;
    resolutionDate: string;
    reviewStatus: AeReviewStatus;
    description: string;
  }
): Promise<string> {
  const id = generateRecordId('ae');
  const path = `workspaces/${workspaceId}/adverseEvents/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'adverseEvents', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      subjectId: input.subjectId,
      subjectCode: sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX),
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      term: sanitizeText(input.term, SCHEMA_LIMITS.AE_TERM_MAX),
      ctcaeGrade: input.ctcaeGrade,
      seriousness: input.seriousness,
      causality: input.causality,
      onsetDate: input.onsetDate,
      resolutionDate: input.resolutionDate,
      reviewStatus: input.reviewStatus,
      description: sanitizeText(input.description, SCHEMA_LIMITS.AE_DESC_MAX),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAdverseEvent(
  workspaceId: string,
  eventId: string,
  updates: Pick<
    AdverseEvent,
    'ctcaeGrade' | 'seriousness' | 'causality' | 'resolutionDate' | 'reviewStatus' | 'description'
  >
): Promise<void> {
  const path = `workspaces/${workspaceId}/adverseEvents/${eventId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'adverseEvents', eventId), {
      ctcaeGrade: updates.ctcaeGrade,
      seriousness: updates.seriousness,
      causality: updates.causality,
      resolutionDate: updates.resolutionDate,
      reviewStatus: updates.reviewStatus,
      description: sanitizeText(updates.description, SCHEMA_LIMITS.AE_DESC_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createDeviation(
  workspaceId: string,
  uid: string,
  input: {
    trialId: string;
    siteNumber: string;
    subjectCode: string;
    category: DeviationCategory;
    severity: DeviationSeverity;
    detectedDate: string;
    status: DeviationStatus;
    capaNotes: string;
  }
): Promise<string> {
  const id = generateRecordId('dev');
  const path = `workspaces/${workspaceId}/deviations/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'deviations', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      subjectCode: sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX),
      category: input.category,
      severity: input.severity,
      detectedDate: input.detectedDate,
      status: input.status,
      capaNotes: sanitizeText(input.capaNotes, SCHEMA_LIMITS.CAPA_NOTES_MAX),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDeviation(
  workspaceId: string,
  deviationId: string,
  updates: Pick<ProtocolDeviation, 'severity' | 'status' | 'capaNotes'>
): Promise<void> {
  const path = `workspaces/${workspaceId}/deviations/${deviationId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'deviations', deviationId), {
      severity: updates.severity,
      status: updates.status,
      capaNotes: sanitizeText(updates.capaNotes, SCHEMA_LIMITS.CAPA_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createRegulatoryDoc(
  workspaceId: string,
  uid: string,
  input: {
    trialId: string;
    siteNumber: string;
    category: RegDocCategory;
    title: string;
    version: string;
    expirationDate: string;
    status: RegDocStatus;
  }
): Promise<string> {
  const id = generateRecordId('reg');
  const path = `workspaces/${workspaceId}/regulatoryDocs/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'regulatoryDocs', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      category: input.category,
      title: sanitizeText(input.title, SCHEMA_LIMITS.REG_TITLE_MAX),
      version: sanitizeText(input.version, SCHEMA_LIMITS.REG_VERSION_MAX),
      expirationDate: input.expirationDate,
      status: input.status,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRegulatoryDoc(
  workspaceId: string,
  docId: string,
  updates: Pick<RegulatoryDoc, 'title' | 'version' | 'expirationDate' | 'status'>
): Promise<void> {
  const path = `workspaces/${workspaceId}/regulatoryDocs/${docId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'regulatoryDocs', docId), {
      title: sanitizeText(updates.title, SCHEMA_LIMITS.REG_TITLE_MAX),
      version: sanitizeText(updates.version, SCHEMA_LIMITS.REG_VERSION_MAX),
      expirationDate: updates.expirationDate,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createMonitoringReport(
  workspaceId: string,
  uid: string,
  input: {
    trialId: string;
    siteNumber: string;
    visitType: MonitorVisitType;
    craName: string;
    visitDate: string;
    openFindings: number;
    status: MonitorReportStatus;
    summary: string;
  }
): Promise<string> {
  const id = generateRecordId('mvr');
  const path = `workspaces/${workspaceId}/monitoringReports/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'monitoringReports', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      visitType: input.visitType,
      craName: sanitizeText(input.craName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      visitDate: input.visitDate,
      openFindings: Math.max(0, Math.min(500, Math.round(input.openFindings))),
      status: input.status,
      summary: sanitizeText(input.summary, SCHEMA_LIMITS.MVR_SUMMARY_MAX),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMonitoringReport(
  workspaceId: string,
  reportId: string,
  updates: Pick<MonitoringReport, 'openFindings' | 'status' | 'summary'>
): Promise<void> {
  const path = `workspaces/${workspaceId}/monitoringReports/${reportId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'monitoringReports', reportId), {
      openFindings: Math.max(0, Math.min(500, Math.round(updates.openFindings))),
      status: updates.status,
      summary: sanitizeText(updates.summary, SCHEMA_LIMITS.MVR_SUMMARY_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createSiteAudit(
  workspaceId: string,
  uid: string,
  input: {
    trialId: string;
    siteId: string;
    siteNumber: string;
    auditType: AuditType;
    leadAuditor: string;
    auditDate: string;
    findingsCount: number;
    capaSummary: string;
    status: AuditStatus;
  }
): Promise<string> {
  const leadAuditor = sanitizeText(input.leadAuditor, SCHEMA_LIMITS.PERSON_NAME_MAX);
  if (leadAuditor.length < 2) {
    throw new Error('Lead auditor name must be at least 2 characters.');
  }
  const id = generateRecordId('aud');
  const path = `workspaces/${workspaceId}/siteAudits/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'siteAudits', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      siteId: input.siteId,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      auditType: input.auditType,
      leadAuditor,
      auditDate: input.auditDate,
      findingsCount: Math.max(0, Math.min(500, Math.round(input.findingsCount))),
      capaSummary: sanitizeText(input.capaSummary, SCHEMA_LIMITS.AUDIT_CAPA_MAX),
      status: input.status,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSiteAudit(
  workspaceId: string,
  auditId: string,
  updates: Pick<
    SiteAudit,
    'auditType' | 'leadAuditor' | 'auditDate' | 'findingsCount' | 'capaSummary' | 'status'
  >
): Promise<void> {
  const leadAuditor = sanitizeText(updates.leadAuditor, SCHEMA_LIMITS.PERSON_NAME_MAX);
  if (leadAuditor.length < 2) {
    throw new Error('Lead auditor name must be at least 2 characters.');
  }
  const path = `workspaces/${workspaceId}/siteAudits/${auditId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'siteAudits', auditId), {
      auditType: updates.auditType,
      leadAuditor,
      auditDate: updates.auditDate,
      findingsCount: Math.max(0, Math.min(500, Math.round(updates.findingsCount))),
      capaSummary: sanitizeText(updates.capaSummary, SCHEMA_LIMITS.AUDIT_CAPA_MAX),
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertTeamMember(
  workspaceId: string,
  input: {
    uid: string;
    displayName: string;
    role: MemberRole;
    assignedSiteNumber: string;
    isNew: boolean;
  }
): Promise<void> {
  const cleanUid = input.uid.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `workspaces/${workspaceId}/members/${cleanUid}`;
  try {
    if (input.isNew) {
      await setDoc(doc(db, 'workspaces', workspaceId, 'members', cleanUid), {
        uid: cleanUid,
        workspaceId,
        displayName: sanitizeText(input.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
        role: input.role,
        assignedSiteNumber: sanitizeCode(input.assignedSiteNumber || 'ALL', SCHEMA_LIMITS.SITE_NUMBER_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'workspaces', workspaceId, 'members', cleanUid), {
        displayName: sanitizeText(input.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
        role: input.role,
        assignedSiteNumber: sanitizeCode(input.assignedSiteNumber || 'ALL', SCHEMA_LIMITS.SITE_NUMBER_MAX),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, input.isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function removeTeamMember(workspaceId: string, memberUid: string): Promise<void> {
  const path = `workspaces/${workspaceId}/members/${memberUid}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'members', memberUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createStudyTask(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    siteNumber: string;
    title: string;
    category: TaskCategory;
    assigneeName: string;
    dueDate: string;
    priority: TaskPriority;
    status: TaskStatus;
    notes: string;
  }
): Promise<string> {
  const title = sanitizeText(input.title, SCHEMA_LIMITS.TASK_TITLE_MAX);
  const assigneeName = sanitizeText(input.assigneeName, SCHEMA_LIMITS.PERSON_NAME_MAX);
  if (title.length < 2) throw new Error('Task title must be at least 2 characters.');
  if (assigneeName.length < 2) throw new Error('Assignee name must be at least 2 characters.');
  const id = generateRecordId('tsk');
  const path = `workspaces/${workspaceId}/studyTasks/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'studyTasks', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      siteNumber: sanitizeCode(input.siteNumber || 'ALL', SCHEMA_LIMITS.SITE_NUMBER_MAX),
      title,
      category: input.category,
      assigneeName,
      dueDate: input.dueDate,
      priority: input.priority,
      status: input.status,
      notes: sanitizeText(input.notes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Calendar & Tasks',
      action: 'CREATE',
      entityType: 'StudyTask',
      entityId: id,
      summary: `Created task "${title}" (${input.priority}) due ${input.dueDate} assigned to ${assigneeName}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudyTask(
  workspaceId: string,
  taskId: string,
  actor: AuditActor,
  updates: Pick<StudyTask, 'title' | 'category' | 'assigneeName' | 'dueDate' | 'priority' | 'status' | 'notes'>
): Promise<void> {
  const title = sanitizeText(updates.title, SCHEMA_LIMITS.TASK_TITLE_MAX);
  const assigneeName = sanitizeText(updates.assigneeName, SCHEMA_LIMITS.PERSON_NAME_MAX);
  if (title.length < 2) throw new Error('Task title must be at least 2 characters.');
  if (assigneeName.length < 2) throw new Error('Assignee name must be at least 2 characters.');
  const path = `workspaces/${workspaceId}/studyTasks/${taskId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'studyTasks', taskId), {
      title,
      category: updates.category,
      assigneeName,
      dueDate: updates.dueDate,
      priority: updates.priority,
      status: updates.status,
      notes: sanitizeText(updates.notes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Calendar & Tasks',
      action: updates.status === 'Completed' ? 'CLOSE' : 'UPDATE',
      entityType: 'StudyTask',
      entityId: taskId,
      summary: `Updated task "${title}" to ${updates.status} (${updates.priority}, due ${updates.dueDate}).`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface PreVisitChecklistTaskInput {
  title: string;
  category: TaskCategory;
  assigneeName: string;
  dueDate: string;
  priority: TaskPriority;
  notes: string;
}

export async function scheduleMonitoringVisitWithChecklist(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    siteNumber: string;
    visitType: MonitorVisitType;
    craName: string;
    visitDate: string;
    summary: string;
    checklistTasks: PreVisitChecklistTaskInput[];
  }
): Promise<{ reportId: string; taskIds: string[] }> {
  const cleanSite = sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX);
  const cleanCra = sanitizeText(input.craName, SCHEMA_LIMITS.PERSON_NAME_MAX);
  const cleanSummary = sanitizeText(input.summary, SCHEMA_LIMITS.MVR_SUMMARY_MAX);

  if (cleanSite.length < 2) throw new Error('Select a valid clinical site.');
  if (cleanCra.length < 2) throw new Error('CRA / Monitor name must be at least 2 characters.');
  if (cleanSummary.length < 2) throw new Error('Visit scope summary must be at least 2 characters.');
  if (!SCHEMA_LIMITS.DATE_REGEX.test(input.visitDate)) {
    throw new Error('Visit date must be in YYYY-MM-DD format.');
  }

  const reportId = generateRecordId('mvr');
  const path = `workspaces/${workspaceId}/monitoringReports/${reportId}`;
  const cleanActorName = sanitizeText(actor.displayName || 'Clinical Staff', SCHEMA_LIMITS.PERSON_NAME_MAX);
  const tasksToCreate = input.checklistTasks.slice(0, 50);
  const taskIds: string[] = [];

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'workspaces', workspaceId, 'monitoringReports', reportId), {
      id: reportId,
      workspaceId,
      trialId: input.trialId,
      siteNumber: cleanSite,
      visitType: input.visitType,
      craName: cleanCra,
      visitDate: input.visitDate,
      openFindings: 0,
      status: 'Scheduled',
      summary: cleanSummary,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const mvrLogId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', mvrLogId), {
      id: mvrLogId,
      workspaceId,
      module: 'Calendar & Tasks',
      action: 'CREATE',
      entityType: 'MonitoringReport',
      entityId: reportId,
      summary: sanitizeText(
        `Scheduled ${input.visitType} monitoring visit at ${cleanSite} on ${input.visitDate} (CRA: ${cleanCra}) with ${tasksToCreate.length} pre-visit checklist task(s).`,
        SCHEMA_LIMITS.AUDIT_SUMMARY_MAX
      ),
      actorUid: actor.uid,
      actorName: cleanActorName,
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    for (const item of tasksToCreate) {
      const cleanTitle = sanitizeText(item.title, SCHEMA_LIMITS.TASK_TITLE_MAX);
      const cleanAssignee = sanitizeText(item.assigneeName || cleanCra, SCHEMA_LIMITS.PERSON_NAME_MAX);
      if (cleanTitle.length < 2 || cleanAssignee.length < 2) continue;

      const taskId = generateRecordId('tsk');
      taskIds.push(taskId);
      const due = SCHEMA_LIMITS.DATE_REGEX.test(item.dueDate) ? item.dueDate : input.visitDate;

      batch.set(doc(db, 'workspaces', workspaceId, 'studyTasks', taskId), {
        id: taskId,
        workspaceId,
        trialId: input.trialId,
        siteNumber: cleanSite,
        title: cleanTitle,
        category: item.category,
        assigneeName: cleanAssignee,
        dueDate: due,
        priority: item.priority,
        status: 'Open',
        notes: sanitizeText(item.notes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const taskLogId = generateRecordId('log');
      batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', taskLogId), {
        id: taskLogId,
        workspaceId,
        module: 'Calendar & Tasks',
        action: 'CREATE',
        entityType: 'StudyTask',
        entityId: taskId,
        summary: sanitizeText(
          `Generated pre-visit task "${cleanTitle}" (${item.priority}) due ${due} for ${cleanSite} ${input.visitType}.`,
          SCHEMA_LIMITS.AUDIT_SUMMARY_MAX
        ),
        actorUid: actor.uid,
        actorName: cleanActorName,
        actorRole: actor.role,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { reportId, taskIds };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createStudyBudget(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    siteId: string;
    siteNumber: string;
    milestoneName: string;
    category: BudgetCategory;
    allocatedAmount: number;
    invoicedAmount: number;
    paidAmount: number;
    dueDate: string;
    status: BudgetStatus;
  }
): Promise<string> {
  const milestoneName = sanitizeText(input.milestoneName, SCHEMA_LIMITS.MILESTONE_MAX);
  if (milestoneName.length < 2) throw new Error('Milestone name must be at least 2 characters.');
  const id = generateRecordId('bdg');
  const path = `workspaces/${workspaceId}/studyBudgets/${id}`;
  const clampAmount = (n: number) => Math.max(0, Math.min(10000000, Math.round(n * 100) / 100));
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'studyBudgets', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      siteId: input.siteId,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      milestoneName,
      category: input.category,
      allocatedAmount: clampAmount(input.allocatedAmount),
      invoicedAmount: clampAmount(input.invoicedAmount),
      paidAmount: clampAmount(input.paidAmount),
      dueDate: input.dueDate,
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Budget & ePay',
      action: input.status === 'Paid' ? 'DISBURSE' : 'CREATE',
      entityType: 'StudyBudget',
      entityId: id,
      summary: `Logged ${input.category} budget milestone "${milestoneName}" for ${input.siteNumber} ($${clampAmount(input.allocatedAmount).toLocaleString()}).`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudyBudget(
  workspaceId: string,
  budgetId: string,
  actor: AuditActor,
  updates: Pick<
    StudyBudget,
    'milestoneName' | 'category' | 'allocatedAmount' | 'invoicedAmount' | 'paidAmount' | 'dueDate' | 'status'
  >
): Promise<void> {
  const milestoneName = sanitizeText(updates.milestoneName, SCHEMA_LIMITS.MILESTONE_MAX);
  if (milestoneName.length < 2) throw new Error('Milestone name must be at least 2 characters.');
  const path = `workspaces/${workspaceId}/studyBudgets/${budgetId}`;
  const clampAmount = (n: number) => Math.max(0, Math.min(10000000, Math.round(n * 100) / 100));
  const action: AuditAction =
    updates.status === 'Paid' ? 'DISBURSE' : updates.status === 'Approved' ? 'APPROVE' : 'UPDATE';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'studyBudgets', budgetId), {
      milestoneName,
      category: updates.category,
      allocatedAmount: clampAmount(updates.allocatedAmount),
      invoicedAmount: clampAmount(updates.invoicedAmount),
      paidAmount: clampAmount(updates.paidAmount),
      dueDate: updates.dueDate,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Budget & ePay',
      action,
      entityType: 'StudyBudget',
      entityId: budgetId,
      summary: `Updated budget milestone "${milestoneName}" to ${updates.status} (Paid: $${clampAmount(updates.paidAmount).toLocaleString()}).`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createParticipantStipend(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    subjectId: string;
    subjectCode: string;
    siteNumber: string;
    visitCode: string;
    amount: number;
    method: StipendMethod;
    scheduledDate: string;
    disbursedDate: string;
    status: StipendStatus;
    notes: string;
  }
): Promise<string> {
  const id = generateRecordId('stp');
  const path = `workspaces/${workspaceId}/participantStipends/${id}`;
  const amount = Math.max(0, Math.min(50000, Math.round(input.amount * 100) / 100));
  const cleanSubjectCode = sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX);
  const cleanVisitCode = sanitizeCode(input.visitCode, SCHEMA_LIMITS.VISIT_CODE_MAX);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'participantStipends', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      subjectId: input.subjectId,
      subjectCode: cleanSubjectCode,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      visitCode: cleanVisitCode,
      amount,
      method: input.method,
      scheduledDate: input.scheduledDate,
      disbursedDate: input.disbursedDate,
      status: input.status,
      notes: sanitizeText(input.notes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Budget & ePay',
      action: input.status === 'Disbursed' ? 'DISBURSE' : 'CREATE',
      entityType: 'ParticipantStipend',
      entityId: id,
      summary: `Issued ePay stipend for ${cleanSubjectCode} (${cleanVisitCode}) — $${amount.toFixed(2)} via ${input.method} (${input.status}).`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateParticipantStipend(
  workspaceId: string,
  stipendId: string,
  subjectCode: string,
  actor: AuditActor,
  updates: Pick<ParticipantStipend, 'amount' | 'method' | 'scheduledDate' | 'disbursedDate' | 'status' | 'notes'>
): Promise<void> {
  const path = `workspaces/${workspaceId}/participantStipends/${stipendId}`;
  const amount = Math.max(0, Math.min(50000, Math.round(updates.amount * 100) / 100));
  const action: AuditAction =
    updates.status === 'Disbursed' ? 'DISBURSE' : updates.status === 'Approved' ? 'APPROVE' : 'UPDATE';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'participantStipends', stipendId), {
      amount,
      method: updates.method,
      scheduledDate: updates.scheduledDate,
      disbursedDate: updates.disbursedDate,
      status: updates.status,
      notes: sanitizeText(updates.notes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Budget & ePay',
      action,
      entityType: 'ParticipantStipend',
      entityId: stipendId,
      summary: `Updated ePay stipend for ${subjectCode} ($${amount.toFixed(2)}) to ${updates.status}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createESourceRecord(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    subjectId: string;
    subjectCode: string;
    siteNumber: string;
    visitCode: string;
    templateType: ESourceTemplateType;
    recordedDate: string;
    summaryData: string;
    enteredBy: string;
    signedBy: string;
    status: ESourceStatus;
  }
): Promise<string> {
  const summaryData = sanitizeText(input.summaryData, SCHEMA_LIMITS.ESOURCE_DATA_MAX);
  const enteredBy = sanitizeText(input.enteredBy, SCHEMA_LIMITS.PERSON_NAME_MAX);
  if (summaryData.length < 2) throw new Error('Clinical source observations must be at least 2 characters.');
  if (enteredBy.length < 2) throw new Error('Entered By name must be at least 2 characters.');
  const id = generateRecordId('esrc');
  const path = `workspaces/${workspaceId}/eSourceRecords/${id}`;
  const cleanSubjectCode = sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX);
  const cleanVisitCode = sanitizeCode(input.visitCode, SCHEMA_LIMITS.VISIT_CODE_MAX);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'eSourceRecords', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      subjectId: input.subjectId,
      subjectCode: cleanSubjectCode,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      visitCode: cleanVisitCode,
      templateType: input.templateType,
      recordedDate: input.recordedDate,
      summaryData,
      enteredBy,
      signedBy: sanitizeText(input.signedBy, SCHEMA_LIMITS.PERSON_NAME_MAX),
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: input.status === 'Signed' ? 'SIGN_OFF' : 'CREATE',
      entityType: 'ESourceRecord',
      entityId: id,
      summary: `Captured ${input.templateType} eSource for ${cleanSubjectCode} (${cleanVisitCode}) — ${input.status}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateESourceRecord(
  workspaceId: string,
  recordId: string,
  subjectCode: string,
  actor: AuditActor,
  updates: Pick<
    ESourceRecord,
    'visitCode' | 'templateType' | 'recordedDate' | 'summaryData' | 'enteredBy' | 'signedBy' | 'status'
  >,
  signatureMeta?: SignatureMetadata
): Promise<void> {
  const summaryData = sanitizeText(updates.summaryData, SCHEMA_LIMITS.ESOURCE_DATA_MAX);
  const enteredBy = sanitizeText(updates.enteredBy, SCHEMA_LIMITS.PERSON_NAME_MAX);
  if (summaryData.length < 2) throw new Error('Clinical source observations must be at least 2 characters.');
  if (enteredBy.length < 2) throw new Error('Entered By name must be at least 2 characters.');
  const path = `workspaces/${workspaceId}/eSourceRecords/${recordId}`;
  const cleanVisitCode = sanitizeCode(updates.visitCode, SCHEMA_LIMITS.VISIT_CODE_MAX);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'eSourceRecords', recordId), {
      visitCode: cleanVisitCode,
      templateType: updates.templateType,
      recordedDate: updates.recordedDate,
      summaryData,
      enteredBy,
      signedBy: sanitizeText(updates.signedBy, SCHEMA_LIMITS.PERSON_NAME_MAX),
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: updates.status === 'Signed' ? 'SIGN_OFF' : 'UPDATE',
      entityType: 'ESourceRecord',
      entityId: recordId,
      summary: `${updates.status === 'Signed' ? 'Electronically signed' : 'Updated'} ${updates.templateType} eSource for ${subjectCode} (${cleanVisitCode}).`,
      signatureMeaning: sanitizeText(signatureMeta?.signatureMeaning || '', SCHEMA_LIMITS.SIG_MEANING_MAX),
      reasonForChange: sanitizeText(signatureMeta?.reasonForChange || '', SCHEMA_LIMITS.REASON_MAX),
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createEConsentRecord(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    subjectId: string;
    subjectCode: string;
    siteNumber: string;
    icfVersion: string;
    consentType: EConsentType;
    signedDate: string;
    participantMethod: EConsentMethod;
    status: EConsentStatus;
  }
): Promise<string> {
  const icfVersion = sanitizeText(input.icfVersion, SCHEMA_LIMITS.REG_VERSION_MAX);
  if (icfVersion.length < 1) throw new Error('ICF version is required.');
  const id = generateRecordId('ecns');
  const path = `workspaces/${workspaceId}/eConsentRecords/${id}`;
  const cleanSubjectCode = sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'eConsentRecords', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      subjectId: input.subjectId,
      subjectCode: cleanSubjectCode,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      icfVersion,
      consentType: input.consentType,
      signedDate: input.signedDate,
      participantMethod: input.participantMethod,
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: input.status === 'Signed' ? 'SIGN_OFF' : 'CREATE',
      entityType: 'EConsentRecord',
      entityId: id,
      summary: `Logged ${input.consentType} (${icfVersion}) for ${cleanSubjectCode} via ${input.participantMethod} — ${input.status}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEConsentRecord(
  workspaceId: string,
  consentId: string,
  subjectCode: string,
  actor: AuditActor,
  updates: Pick<EConsentRecord, 'icfVersion' | 'consentType' | 'signedDate' | 'participantMethod' | 'status'>
): Promise<void> {
  const icfVersion = sanitizeText(updates.icfVersion, SCHEMA_LIMITS.REG_VERSION_MAX);
  if (icfVersion.length < 1) throw new Error('ICF version is required.');
  const path = `workspaces/${workspaceId}/eConsentRecords/${consentId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'eConsentRecords', consentId), {
      icfVersion,
      consentType: updates.consentType,
      signedDate: updates.signedDate,
      participantMethod: updates.participantMethod,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: updates.status === 'Signed' ? 'SIGN_OFF' : 'UPDATE',
      entityType: 'EConsentRecord',
      entityId: consentId,
      summary: `Updated eConsent (${updates.consentType} ${icfVersion}) for ${subjectCode} to ${updates.status}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createVolunteerCandidate(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    targetSiteId: string;
    siteNumber: string;
    candidateCode: string;
    initials: string;
    interestArea: string;
    preScreenDate: string;
    disposition: VolunteerDisposition;
    screeningNotes: string;
  }
): Promise<string> {
  const initials = sanitizeText(input.initials, SCHEMA_LIMITS.VOLUNTEER_INITIALS_MAX).toUpperCase();
  const interestArea = sanitizeText(input.interestArea, SCHEMA_LIMITS.THERAPEUTIC_AREA_MAX);
  if (initials.length < 1) throw new Error('Volunteer initials are required.');
  if (interestArea.length < 2) throw new Error('Interest area must be at least 2 characters.');
  const id = generateRecordId('vol');
  const path = `workspaces/${workspaceId}/volunteers/${id}`;
  const cleanCandidateCode = sanitizeCode(input.candidateCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'volunteers', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      targetSiteId: input.targetSiteId,
      siteNumber: sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX),
      candidateCode: cleanCandidateCode,
      initials,
      interestArea,
      preScreenDate: input.preScreenDate,
      disposition: input.disposition,
      screeningNotes: sanitizeText(input.screeningNotes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: 'CREATE',
      entityType: 'VolunteerCandidate',
      entityId: id,
      summary: `Pre-screened volunteer ${cleanCandidateCode} (${initials}) for ${input.siteNumber} — ${input.disposition}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVolunteerCandidate(
  workspaceId: string,
  volunteerId: string,
  candidateCode: string,
  actor: AuditActor,
  updates: Pick<VolunteerCandidate, 'interestArea' | 'disposition' | 'screeningNotes'>
): Promise<void> {
  const interestArea = sanitizeText(updates.interestArea, SCHEMA_LIMITS.THERAPEUTIC_AREA_MAX);
  if (interestArea.length < 2) throw new Error('Interest area must be at least 2 characters.');
  const path = `workspaces/${workspaceId}/volunteers/${volunteerId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'volunteers', volunteerId), {
      interestArea,
      disposition: updates.disposition,
      screeningNotes: sanitizeText(updates.screeningNotes, SCHEMA_LIMITS.VISIT_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: 'UPDATE',
      entityType: 'VolunteerCandidate',
      entityId: volunteerId,
      summary: `Updated pre-screening candidate ${candidateCode} disposition to ${updates.disposition}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function convertVolunteerToSubject(
  workspaceId: string,
  actor: AuditActor,
  volunteer: VolunteerCandidate,
  input: {
    subjectCode: string;
    screeningDate: string;
    consentDate: string;
    randomizationArm: RandomizationArm;
    status: SubjectStatus;
    createStandardVisits: boolean;
  }
): Promise<string> {
  const subjectId = generateRecordId('subj');
  const cleanSubjectCode = sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX);
  const path = `workspaces/${workspaceId}/subjects/${subjectId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'subjects', subjectId), {
      id: subjectId,
      workspaceId,
      trialId: volunteer.trialId,
      siteId: volunteer.targetSiteId,
      siteNumber: volunteer.siteNumber,
      subjectCode: cleanSubjectCode,
      screeningDate: input.screeningDate,
      consentDate: input.consentDate,
      randomizationArm: input.randomizationArm,
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.createStandardVisits) {
      const standardVisits = [
        { code: 'V1-SCR', name: 'Screening & Consent', offset: 0 },
        { code: 'V2-BL', name: 'Baseline / Day 1 Dosing', offset: 14 },
        { code: 'V3-W4', name: 'Week 4 Safety & PK', offset: 42 },
        { code: 'V4-W12', name: 'Week 12 Primary Endpoint', offset: 98 },
      ];
      for (const v of standardVisits) {
        const visitId = generateRecordId('vis');
        batch.set(doc(db, 'workspaces', workspaceId, 'visits', visitId), {
          id: visitId,
          workspaceId,
          trialId: volunteer.trialId,
          subjectId,
          subjectCode: cleanSubjectCode,
          visitName: v.name,
          visitCode: v.code,
          scheduledDate: addDaysIso(input.screeningDate, v.offset),
          actualDate: v.offset === 0 ? input.screeningDate : '',
          windowStatus: v.offset === 0 ? ('Completed On Time' as VisitWindowStatus) : ('Scheduled' as VisitWindowStatus),
          notes: v.offset === 0 ? `Converted from pre-screen candidate ${volunteer.candidateCode}.` : '',
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (input.status === 'Enrolled' || input.status === 'Randomized') {
      batch.update(doc(db, 'workspaces', workspaceId, 'sites', volunteer.targetSiteId), {
        enrolledCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'workspaces', workspaceId, 'trials', volunteer.trialId), {
        enrolledCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'workspaces', workspaceId, 'volunteers', volunteer.id), {
      interestArea: volunteer.interestArea,
      disposition: 'Converted' as VolunteerDisposition,
      screeningNotes: sanitizeText(
        `${volunteer.screeningNotes ? `${volunteer.screeningNotes} | ` : ''}Converted to subject ${cleanSubjectCode}.`,
        SCHEMA_LIMITS.VISIT_NOTES_MAX
      ),
      updatedAt: serverTimestamp(),
    });

    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: 'CONVERT',
      entityType: 'VolunteerCandidate',
      entityId: volunteer.id,
      summary: `Converted volunteer ${volunteer.candidateCode} (${volunteer.initials}) into subject ${cleanSubjectCode} (${input.status}) at ${volunteer.siteNumber}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return subjectId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createVisitReminder(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    subjectId: string;
    subjectCode: string;
    visitCode: string;
    channel: ReminderChannel;
    scheduledFor: string;
    messagePreview: string;
    status: ReminderStatus;
  }
): Promise<string> {
  const messagePreview = sanitizeText(input.messagePreview, SCHEMA_LIMITS.REMINDER_MSG_MAX);
  if (messagePreview.length < 2) throw new Error('Reminder message preview must be at least 2 characters.');
  const id = generateRecordId('rem');
  const path = `workspaces/${workspaceId}/visitReminders/${id}`;
  const cleanSubjectCode = sanitizeCode(input.subjectCode, SCHEMA_LIMITS.SUBJECT_CODE_MAX);
  const cleanVisitCode = sanitizeCode(input.visitCode, SCHEMA_LIMITS.VISIT_CODE_MAX);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'visitReminders', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      subjectId: input.subjectId,
      subjectCode: cleanSubjectCode,
      visitCode: cleanVisitCode,
      channel: input.channel,
      scheduledFor: input.scheduledFor,
      messagePreview,
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: 'CREATE',
      entityType: 'VisitReminder',
      entityId: id,
      summary: `Queued ${input.channel} visit reminder for ${cleanSubjectCode} (${cleanVisitCode}) scheduled ${input.scheduledFor}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVisitReminder(
  workspaceId: string,
  reminderId: string,
  subjectCode: string,
  actor: AuditActor,
  updates: Pick<VisitReminder, 'channel' | 'scheduledFor' | 'messagePreview' | 'status'>
): Promise<void> {
  const messagePreview = sanitizeText(updates.messagePreview, SCHEMA_LIMITS.REMINDER_MSG_MAX);
  if (messagePreview.length < 2) throw new Error('Reminder message preview must be at least 2 characters.');
  const path = `workspaces/${workspaceId}/visitReminders/${reminderId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'visitReminders', reminderId), {
      channel: updates.channel,
      scheduledFor: updates.scheduledFor,
      messagePreview,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Subjects & Visits',
      action: 'UPDATE',
      entityType: 'VisitReminder',
      entityId: reminderId,
      summary: `Updated visit reminder for ${subjectCode} (${updates.channel}) to ${updates.status}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createDelegationEntry(
  workspaceId: string,
  actor: AuditActor,
  input: {
    trialId: string;
    siteNumber: string;
    staffName: string;
    staffRole: string;
    delegatedDuties: string;
    startDate: string;
    endDate: string;
    piApprovedBy: string;
    status: DoaStatus;
  }
): Promise<string> {
  const staffName = sanitizeText(input.staffName, SCHEMA_LIMITS.PERSON_NAME_MAX);
  const staffRole = sanitizeText(input.staffRole, 80);
  const delegatedDuties = sanitizeText(input.delegatedDuties, SCHEMA_LIMITS.DOA_DUTIES_MAX);
  if (staffName.length < 2) throw new Error('Staff name must be at least 2 characters.');
  if (staffRole.length < 2) throw new Error('Staff role must be at least 2 characters.');
  if (delegatedDuties.length < 2) throw new Error('Delegated duties must be at least 2 characters.');
  const id = generateRecordId('doa');
  const path = `workspaces/${workspaceId}/delegationEntries/${id}`;
  const cleanSiteNumber = sanitizeCode(input.siteNumber, SCHEMA_LIMITS.SITE_NUMBER_MAX);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'delegationEntries', id), {
      id,
      workspaceId,
      trialId: input.trialId,
      siteNumber: cleanSiteNumber,
      staffName,
      staffRole,
      delegatedDuties,
      startDate: input.startDate,
      endDate: input.endDate,
      piApprovedBy: sanitizeText(input.piApprovedBy, SCHEMA_LIMITS.PERSON_NAME_MAX),
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Compliance & DOA',
      action: input.status === 'Active' ? 'SIGN_OFF' : 'CREATE',
      entityType: 'DelegationEntry',
      entityId: id,
      summary: `Logged DOA assignment for ${staffName} (${staffRole}) at ${cleanSiteNumber} — ${input.status}.`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDelegationEntry(
  workspaceId: string,
  entryId: string,
  staffName: string,
  actor: AuditActor,
  updates: Pick<DelegationEntry, 'staffRole' | 'delegatedDuties' | 'startDate' | 'endDate' | 'piApprovedBy' | 'status'>,
  signatureMeta?: SignatureMetadata
): Promise<void> {
  const staffRole = sanitizeText(updates.staffRole, 80);
  const delegatedDuties = sanitizeText(updates.delegatedDuties, SCHEMA_LIMITS.DOA_DUTIES_MAX);
  if (staffRole.length < 2) throw new Error('Staff role must be at least 2 characters.');
  if (delegatedDuties.length < 2) throw new Error('Delegated duties must be at least 2 characters.');
  const path = `workspaces/${workspaceId}/delegationEntries/${entryId}`;
  const action: AuditAction =
    updates.status === 'Active' ? 'SIGN_OFF' : updates.status === 'Revoked' ? 'CLOSE' : 'UPDATE';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'delegationEntries', entryId), {
      staffRole,
      delegatedDuties,
      startDate: updates.startDate,
      endDate: updates.endDate,
      piApprovedBy: sanitizeText(updates.piApprovedBy, SCHEMA_LIMITS.PERSON_NAME_MAX),
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Compliance & DOA',
      action,
      entityType: 'DelegationEntry',
      entityId: entryId,
      summary: `${updates.status === 'Active' ? 'Signed off' : 'Updated'} DOA entry for ${staffName} (${staffRole}) — ${updates.status}.`,
      signatureMeaning: sanitizeText(signatureMeta?.signatureMeaning || '', SCHEMA_LIMITS.SIG_MEANING_MAX),
      reasonForChange: sanitizeText(signatureMeta?.reasonForChange || '', SCHEMA_LIMITS.REASON_MAX),
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordPrivacyAttestation(
  uid: string,
  workspaceId: string,
  actor: AuditActor
): Promise<string> {
  const attestedIso = new Date().toISOString();
  const privatePath = `users/${uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      privacyAttestedAt: attestedIso,
      privacyPolicyVersion: PRIVACY_POLICY_VERSION,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(workspaceId, actor, {
      module: 'Compliance & DOA',
      action: 'ATTEST',
      entityType: 'UserPrivateInfo',
      entityId: uid,
      summary: `${actor.displayName} attested to HIPAA, ICH-GCP, and confidentiality policy v${PRIVACY_POLICY_VERSION}.`,
      signatureMeaning: 'HIPAA & GCP Confidentiality Attestation',
      reasonForChange: `Initial or periodic policy acknowledgement v${PRIVACY_POLICY_VERSION}`,
    });
    return attestedIso;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, privatePath);
  }
}

export async function upsertWorkspacePrivacyPolicy(
  workspaceId: string,
  actor: AuditActor,
  input: {
    idleTimeoutMinutes: IdleTimeoutOption;
    defaultSafeHarborExport: boolean;
    requireStrictReAuthForESign: boolean;
    dataRetentionYears: DataRetentionYearsOption;
    dpoContact: string;
    hipaaBaaStatus: HipaaBaaStatus;
    gdprDpiaStatus: GdprDpiaStatus;
  },
  existingPolicy: WorkspacePrivacyPolicy | null
): Promise<void> {
  const path = `workspaces/${workspaceId}/privacyPolicies/config`;
  const cleanDpo = sanitizeText(input.dpoContact, SCHEMA_LIMITS.DPO_CONTACT_MAX);
  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'workspaces', workspaceId, 'privacyPolicies', 'config');
    if (existingPolicy) {
      batch.update(ref, {
        idleTimeoutMinutes: input.idleTimeoutMinutes,
        defaultSafeHarborExport: input.defaultSafeHarborExport,
        requireStrictReAuthForESign: input.requireStrictReAuthForESign,
        dataRetentionYears: input.dataRetentionYears,
        dpoContact: cleanDpo,
        hipaaBaaStatus: input.hipaaBaaStatus,
        gdprDpiaStatus: input.gdprDpiaStatus,
        policyVersion: PRIVACY_POLICY_VERSION,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        id: 'config',
        workspaceId,
        idleTimeoutMinutes: input.idleTimeoutMinutes,
        defaultSafeHarborExport: input.defaultSafeHarborExport,
        requireStrictReAuthForESign: input.requireStrictReAuthForESign,
        dataRetentionYears: input.dataRetentionYears,
        dpoContact: cleanDpo,
        hipaaBaaStatus: input.hipaaBaaStatus,
        gdprDpiaStatus: input.gdprDpiaStatus,
        policyVersion: PRIVACY_POLICY_VERSION,
        updatedBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Compliance & DOA',
      action: 'UPDATE',
      entityType: 'WorkspacePrivacyPolicy',
      entityId: 'config',
      summary: `Updated workspace privacy policy (Idle lock ${input.idleTimeoutMinutes}m, Safe Harbor default ${input.defaultSafeHarborExport ? 'ON' : 'OFF'}, Retention ${input.dataRetentionYears}y).`,
      signatureMeaning: 'Sponsor Lead Privacy Governance Update',
      reasonForChange: `Policy update (${input.hipaaBaaStatus} BAA / ${input.gdprDpiaStatus} DPIA)`,
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, existingPolicy ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function executeParticipantPrivacyRedaction(
  workspaceId: string,
  actor: AuditActor,
  input:
    | {
        targetType: 'volunteer';
        volunteer: VolunteerCandidate;
        signatureMeta: SignatureMetadata;
      }
    | {
        targetType: 'subject';
        subject: Subject;
        visits: SubjectVisit[];
        reminders: VisitReminder[];
        consents: EConsentRecord[];
        signatureMeta: SignatureMetadata;
      }
): Promise<void> {
  if (input.targetType === 'volunteer') {
    const v = input.volunteer;
    const path = `workspaces/${workspaceId}/volunteers/${v.id}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'workspaces', workspaceId, 'volunteers', v.id), {
        initials: 'REDACTED',
        interestArea: v.interestArea,
        disposition: 'Ineligible' as VolunteerDisposition,
        screeningNotes: '[REDACTED PER PRIVACY WITHDRAWAL REQUEST]',
        updatedAt: serverTimestamp(),
      });
      const logId = generateRecordId('log');
      batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
        id: logId,
        workspaceId,
        module: 'Compliance & DOA',
        action: 'REDACT',
        entityType: 'VolunteerCandidate',
        entityId: v.id,
        summary: `Executed GDPR/HIPAA redaction on pre-screen candidate ${v.candidateCode} at ${v.siteNumber}.`,
        signatureMeaning: sanitizeText(
          input.signatureMeta.signatureMeaning || 'Privacy & Consent Redaction Authorization',
          SCHEMA_LIMITS.SIG_MEANING_MAX
        ),
        reasonForChange: sanitizeText(
          input.signatureMeta.reasonForChange || 'Participant requested pre-screening data erasure.',
          SCHEMA_LIMITS.REASON_MAX
        ),
        actorUid: actor.uid,
        actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
        actorRole: actor.role,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    return;
  }

  const { subject, visits, reminders, consents, signatureMeta } = input;
  const path = `workspaces/${workspaceId}/subjects/${subject.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'subjects', subject.id), {
      consentDate: subject.consentDate,
      randomizationArm: subject.randomizationArm,
      status: 'Withdrawn' as SubjectStatus,
      updatedAt: serverTimestamp(),
    });

    for (const vis of visits) {
      batch.update(doc(db, 'workspaces', workspaceId, 'visits', vis.id), {
        scheduledDate: vis.scheduledDate,
        actualDate: vis.actualDate,
        windowStatus: vis.windowStatus,
        notes: '[REDACTED PER CONSENT WITHDRAWAL]',
        updatedAt: serverTimestamp(),
      });
    }

    for (const rem of reminders) {
      batch.update(doc(db, 'workspaces', workspaceId, 'visitReminders', rem.id), {
        channel: rem.channel,
        scheduledFor: rem.scheduledFor,
        messagePreview: '[CANCELLED & REDACTED PER CONSENT WITHDRAWAL]',
        status: 'Cancelled' as ReminderStatus,
        updatedAt: serverTimestamp(),
      });
    }

    for (const ec of consents) {
      batch.update(doc(db, 'workspaces', workspaceId, 'eConsentRecords', ec.id), {
        icfVersion: ec.icfVersion,
        consentType: ec.consentType,
        signedDate: ec.signedDate,
        participantMethod: ec.participantMethod,
        status: 'Re-Consent Required' as EConsentStatus,
        updatedAt: serverTimestamp(),
      });
    }

    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Compliance & DOA',
      action: 'REDACT',
      entityType: 'Subject',
      entityId: subject.id,
      summary: `Withdrew & redacted ${subject.subjectCode} (${visits.length} visit notes, ${reminders.length} reminders); de-identified safety & audit logs retained per GCP.`,
      signatureMeaning: sanitizeText(
        signatureMeta.signatureMeaning || 'Privacy & Consent Redaction Authorization',
        SCHEMA_LIMITS.SIG_MEANING_MAX
      ),
      reasonForChange: sanitizeText(
        signatureMeta.reasonForChange || 'Subject consent withdrawal and privacy redaction executed.',
        SCHEMA_LIMITS.REASON_MAX
      ),
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, SCHEMA_LIMITS.PERSON_NAME_MAX),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
