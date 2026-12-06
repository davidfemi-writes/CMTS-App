import { Timestamp } from 'firebase/firestore';

export type MemberRole = 'sponsor_lead' | 'cra_monitor' | 'site_coordinator' | 'pi';
export type TrialPhase = 'Phase I' | 'Phase II' | 'Phase III' | 'Phase IV';
export type TrialStatus = 'Planning' | 'Recruiting' | 'Active' | 'On Hold' | 'Closed';
export type IrbStatus = 'Pending' | 'Submitted' | 'Approved' | 'Expired';
export type SiteStatus = 'Pending IRB' | 'Initiated' | 'Enrolling' | 'Closed';
export type RandomizationArm = 'Unassigned' | 'Treatment A' | 'Placebo' | 'Open-Label';
export type SubjectStatus =
  | 'Screening'
  | 'Screen Failed'
  | 'Enrolled'
  | 'Randomized'
  | 'Completed'
  | 'Withdrawn';
export type VisitWindowStatus = 'Scheduled' | 'Completed On Time' | 'Out of Window' | 'Missed';
export type CtcaeGrade = 'Grade 1' | 'Grade 2' | 'Grade 3' | 'Grade 4' | 'Grade 5';
export type SeriousnessType = 'AE' | 'SAE';
export type CausalityType = 'Unrelated' | 'Unlikely' | 'Possible' | 'Probable' | 'Definite';
export type AeReviewStatus = 'Open' | 'Under Review' | 'Reported to IRB' | 'Resolved';
export type DeviationCategory =
  | 'Informed Consent'
  | 'Visit Window'
  | 'Dosing'
  | 'Inclusion/Exclusion'
  | 'Lab Assessment';
export type DeviationSeverity = 'Minor' | 'Major' | 'Critical';
export type DeviationStatus = 'Open' | 'CAPA Active' | 'Closed';
export type RegDocCategory =
  | 'IRB Approval'
  | 'Form FDA 1572'
  | 'Investigator Brochure'
  | 'Informed Consent'
  | 'Delegation Log'
  | 'Lab Certification';
export type RegDocStatus = 'Draft' | 'Submitted' | 'Approved' | 'Expiring';
export type MonitorVisitType = 'SQV' | 'SIV' | 'IMV' | 'COV';
export type MonitorReportStatus = 'Scheduled' | 'Draft' | 'Submitted' | 'Signed Off';
export type AuditType =
  | 'Routine QA'
  | 'For-Cause'
  | 'Pre-Inspection'
  | 'Pharmacy & IP'
  | 'eTMF Readiness';
export type AuditStatus =
  | 'Scheduled'
  | 'In Progress'
  | 'Findings Open'
  | 'CAPA Review'
  | 'Closed';

export type TaskCategory =
  | 'Visit Prep'
  | 'Regulatory'
  | 'Data Query'
  | 'Monitoring'
  | 'Finance'
  | 'General';
export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type TaskStatus = 'Open' | 'In Progress' | 'Completed';

export type BudgetCategory =
  | 'Site Startup'
  | 'Per-Patient Visit'
  | 'IRB Fee'
  | 'Pass-Through'
  | 'Closeout';
export type BudgetStatus = 'Draft' | 'Submitted' | 'Approved' | 'Paid';

export type StipendMethod =
  | 'Virtual Prepaid Card'
  | 'Direct Stipend'
  | 'Travel Reimbursement';
export type StipendStatus = 'Pending' | 'Approved' | 'Disbursed' | 'Voided';

export type ESourceTemplateType =
  | 'Vitals & Physical'
  | 'Eligibility Check'
  | 'Lab & Biomarkers'
  | 'Concomitant Meds';
export type ESourceStatus = 'Draft' | 'In Review' | 'Signed';

export type EConsentType = 'Initial ICF' | 'Protocol Amendment' | 'Sub-Study ICF';
export type EConsentMethod = 'Remote eConsent' | 'On-Site Tablet';
export type EConsentStatus = 'Pending' | 'Signed' | 'Re-Consent Required';

export type VolunteerDisposition =
  | 'New Lead'
  | 'Pre-Qualified'
  | 'Screen Scheduled'
  | 'Ineligible'
  | 'Converted';

export type ReminderChannel = 'SMS' | 'Email' | 'SMS + Email';
export type ReminderStatus =
  | 'Scheduled'
  | 'Sent'
  | 'Confirmed'
  | 'Reschedule Requested'
  | 'Cancelled';

export type DoaStatus = 'Pending Sign-Off' | 'Active' | 'Revoked';

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'SIGN_OFF'
  | 'APPROVE'
  | 'DISBURSE'
  | 'CLOSE'
  | 'CONVERT'
  | 'EXPORT'
  | 'REDACT'
  | 'ATTEST'
  | 'LOCK';

export type ModuleKey =
  | 'portfolio'
  | 'enrollment'
  | 'sites'
  | 'calendar'
  | 'subjects'
  | 'finance'
  | 'safety'
  | 'regulatory'
  | 'compliance'
  | 'team';

export interface UserPrivateInfo {
  uid: string;
  email: string;
  displayName: string;
  activeWorkspaceId: string;
  privacyAttestedAt?: string;
  privacyPolicyVersion?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type IdleTimeoutOption = 5 | 15 | 30 | 60;
export type DataRetentionYearsOption = 5 | 7 | 15 | 25;
export type HipaaBaaStatus = 'Active' | 'Pending Review';
export type GdprDpiaStatus = 'Completed' | 'Pending Review';

export interface WorkspacePrivacyPolicy {
  id: string;
  workspaceId: string;
  idleTimeoutMinutes: IdleTimeoutOption;
  defaultSafeHarborExport: boolean;
  requireStrictReAuthForESign: boolean;
  dataRetentionYears: DataRetentionYearsOption;
  dpoContact: string;
  hipaaBaaStatus: HipaaBaaStatus;
  gdprDpiaStatus: GdprDpiaStatus;
  policyVersion: string;
  updatedBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string;
  seeded: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WorkspaceMember {
  uid: string;
  workspaceId: string;
  displayName: string;
  role: MemberRole;
  assignedSiteNumber: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Trial {
  id: string;
  workspaceId: string;
  protocolCode: string;
  title: string;
  therapeuticArea: string;
  phase: TrialPhase;
  status: TrialStatus;
  targetEnrollment: number;
  enrolledCount: number;
  sponsorLead: string;
  startDate: string;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ClinicalSite {
  id: string;
  workspaceId: string;
  trialId: string;
  siteNumber: string;
  institutionName: string;
  cityCountry: string;
  principalInvestigator: string;
  irbStatus: IrbStatus;
  status: SiteStatus;
  targetEnrollment: number;
  enrolledCount: number;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Subject {
  id: string;
  workspaceId: string;
  trialId: string;
  siteId: string;
  siteNumber: string;
  subjectCode: string;
  screeningDate: string;
  consentDate: string;
  randomizationArm: RandomizationArm;
  status: SubjectStatus;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SubjectVisit {
  id: string;
  workspaceId: string;
  trialId: string;
  subjectId: string;
  subjectCode: string;
  visitName: string;
  visitCode: string;
  scheduledDate: string;
  actualDate: string;
  windowStatus: VisitWindowStatus;
  notes: string;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AdverseEvent {
  id: string;
  workspaceId: string;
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
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ProtocolDeviation {
  id: string;
  workspaceId: string;
  trialId: string;
  siteNumber: string;
  subjectCode: string;
  category: DeviationCategory;
  severity: DeviationSeverity;
  detectedDate: string;
  status: DeviationStatus;
  capaNotes: string;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RegulatoryDoc {
  id: string;
  workspaceId: string;
  trialId: string;
  siteNumber: string;
  category: RegDocCategory;
  title: string;
  version: string;
  expirationDate: string;
  status: RegDocStatus;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MonitoringReport {
  id: string;
  workspaceId: string;
  trialId: string;
  siteNumber: string;
  visitType: MonitorVisitType;
  craName: string;
  visitDate: string;
  openFindings: number;
  status: MonitorReportStatus;
  summary: string;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SiteAudit {
  id: string;
  workspaceId: string;
  trialId: string;
  siteId: string;
  siteNumber: string;
  auditType: AuditType;
  leadAuditor: string;
  auditDate: string;
  findingsCount: number;
  capaSummary: string;
  status: AuditStatus;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StudyTask {
  id: string;
  workspaceId: string;
  trialId: string;
  siteNumber: string;
  title: string;
  category: TaskCategory;
  assigneeName: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  notes: string;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StudyBudget {
  id: string;
  workspaceId: string;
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
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ParticipantStipend {
  id: string;
  workspaceId: string;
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
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ESourceRecord {
  id: string;
  workspaceId: string;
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
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EConsentRecord {
  id: string;
  workspaceId: string;
  trialId: string;
  subjectId: string;
  subjectCode: string;
  siteNumber: string;
  icfVersion: string;
  consentType: EConsentType;
  signedDate: string;
  participantMethod: EConsentMethod;
  status: EConsentStatus;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface VolunteerCandidate {
  id: string;
  workspaceId: string;
  trialId: string;
  targetSiteId: string;
  siteNumber: string;
  candidateCode: string;
  initials: string;
  interestArea: string;
  preScreenDate: string;
  disposition: VolunteerDisposition;
  screeningNotes: string;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface VisitReminder {
  id: string;
  workspaceId: string;
  trialId: string;
  subjectId: string;
  subjectCode: string;
  visitCode: string;
  channel: ReminderChannel;
  scheduledFor: string;
  messagePreview: string;
  status: ReminderStatus;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DelegationEntry {
  id: string;
  workspaceId: string;
  trialId: string;
  siteNumber: string;
  staffName: string;
  staffRole: string;
  delegatedDuties: string;
  startDate: string;
  endDate: string;
  piApprovedBy: string;
  status: DoaStatus;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AuditLogEntry {
  id: string;
  workspaceId: string;
  module: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  summary: string;
  signatureMeaning?: string;
  reasonForChange?: string;
  actorUid: string;
  actorName: string;
  actorRole: MemberRole;
  createdAt: Timestamp;
}

export const SCHEMA_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  CODE_REGEX: /^[A-Z0-9-_]+$/,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  PROTOCOL_CODE_MAX: 40,
  TRIAL_TITLE_MAX: 200,
  THERAPEUTIC_AREA_MAX: 80,
  SITE_NUMBER_MAX: 32,
  INSTITUTION_MAX: 160,
  CITY_COUNTRY_MAX: 120,
  PERSON_NAME_MAX: 120,
  SUBJECT_CODE_MAX: 40,
  VISIT_NAME_MAX: 80,
  VISIT_CODE_MAX: 24,
  VISIT_NOTES_MAX: 600,
  AE_TERM_MAX: 160,
  AE_DESC_MAX: 800,
  CAPA_NOTES_MAX: 800,
  REG_TITLE_MAX: 180,
  REG_VERSION_MAX: 32,
  MVR_SUMMARY_MAX: 1000,
  AUDIT_CAPA_MAX: 1000,
  TASK_TITLE_MAX: 180,
  MILESTONE_MAX: 160,
  ESOURCE_DATA_MAX: 1200,
  VOLUNTEER_INITIALS_MAX: 12,
  REMINDER_MSG_MAX: 400,
  DOA_DUTIES_MAX: 400,
  AUDIT_SUMMARY_MAX: 400,
  SIG_MEANING_MAX: 120,
  REASON_MAX: 400,
  DPO_CONTACT_MAX: 160,
} as const;

export const PRIVACY_POLICY_VERSION = '2026.1';

export const SIGNATURE_MEANINGS = [
  'PI Source Data Verification',
  'Sponsor Lead Quality Approval',
  'CRA Monitoring Sign-Off',
  'Delegation of Authority Approval',
  'Regulatory Audit & CAPA Closure',
  'Privacy & Consent Redaction Authorization',
] as const;

export const ROLE_LABELS: Record<MemberRole, string> = {
  sponsor_lead: 'Sponsor Lead',
  cra_monitor: 'CRA Monitor',
  site_coordinator: 'Site Coordinator',
  pi: 'Principal Investigator',
};
