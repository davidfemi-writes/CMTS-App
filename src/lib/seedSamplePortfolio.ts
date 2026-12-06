import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, generateRecordId, handleFirestoreError, OperationType } from './firebase';
import { ClinicalSite, MemberRole, Subject, Trial } from '../types/ctms';

export async function seedSamplePortfolio(workspaceId: string, uid: string): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  try {
    const batch = writeBatch(db);

    const trials = [
      {
        id: 'trl-mrd-onc-301',
        protocolCode: 'MRD-ONC-301',
        title: 'Randomized Phase III Study of MRD-412 in Refractory Non-Small Cell Lung Cancer',
        therapeuticArea: 'Oncology',
        phase: 'Phase III',
        status: 'Recruiting',
        targetEnrollment: 240,
        enrolledCount: 4,
        sponsorLead: 'Dr. Elena Vance',
        startDate: '2026-02-15',
      },
      {
        id: 'trl-mrd-car-204',
        protocolCode: 'MRD-CAR-204',
        title: 'Double-Blind Phase II Trial of Oral Cardioprotectant in HFpEF Cohorts',
        therapeuticArea: 'Cardiology',
        phase: 'Phase II',
        status: 'Active',
        targetEnrollment: 120,
        enrolledCount: 2,
        sponsorLead: 'Marcus Chen, MD',
        startDate: '2026-04-01',
      },
      {
        id: 'trl-mrd-neu-108',
        protocolCode: 'MRD-NEU-108',
        title: 'Open-Label Dose-Escalation Safety Study in Early-Stage Lewy Body Dementia',
        therapeuticArea: 'Neurology',
        phase: 'Phase I',
        status: 'Planning',
        targetEnrollment: 48,
        enrolledCount: 0,
        sponsorLead: 'Dr. Priya Nair',
        startDate: '2026-10-10',
      },
    ];

    for (const t of trials) {
      batch.set(doc(db, 'workspaces', workspaceId, 'trials', t.id), {
        ...t,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sites = [
      {
        id: 'site-101',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-101',
        institutionName: 'Mass General Cancer Center',
        cityCountry: 'Boston, US',
        principalInvestigator: 'Dr. David Alvarez',
        irbStatus: 'Approved',
        status: 'Enrolling',
        targetEnrollment: 60,
        enrolledCount: 2,
      },
      {
        id: 'site-102',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-102',
        institutionName: 'Royal Marsden Clinical Research Unit',
        cityCountry: 'London, UK',
        principalInvestigator: 'Prof. Harriet Wells',
        irbStatus: 'Approved',
        status: 'Enrolling',
        targetEnrollment: 55,
        enrolledCount: 2,
      },
      {
        id: 'site-103',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-103',
        institutionName: 'Charite Oncology Institute',
        cityCountry: 'Berlin, DE',
        principalInvestigator: 'Dr. Lukas Weber',
        irbStatus: 'Submitted',
        status: 'Pending IRB',
        targetEnrollment: 45,
        enrolledCount: 0,
      },
      {
        id: 'site-201',
        trialId: 'trl-mrd-car-204',
        siteNumber: 'SITE-201',
        institutionName: 'Cleveland Heart & Vascular Institute',
        cityCountry: 'Cleveland, US',
        principalInvestigator: 'Dr. Naomi Brooks',
        irbStatus: 'Approved',
        status: 'Enrolling',
        targetEnrollment: 40,
        enrolledCount: 2,
      },
      {
        id: 'site-202',
        trialId: 'trl-mrd-car-204',
        siteNumber: 'SITE-202',
        institutionName: 'Zurich University Hospital',
        cityCountry: 'Zurich, CH',
        principalInvestigator: 'Prof. Stefan Keller',
        irbStatus: 'Approved',
        status: 'Initiated',
        targetEnrollment: 35,
        enrolledCount: 0,
      },
      {
        id: 'site-301',
        trialId: 'trl-mrd-neu-108',
        siteNumber: 'SITE-301',
        institutionName: 'UCSF Memory & Aging Center',
        cityCountry: 'San Francisco, US',
        principalInvestigator: 'Dr. Hannah Cho',
        irbStatus: 'Pending',
        status: 'Pending IRB',
        targetEnrollment: 24,
        enrolledCount: 0,
      },
    ];

    for (const s of sites) {
      batch.set(doc(db, 'workspaces', workspaceId, 'sites', s.id), {
        ...s,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const subjects = [
      {
        id: 'subj-101-001',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-101',
        siteNumber: 'SITE-101',
        subjectCode: 'SUBJ-101-001',
        screeningDate: '2026-08-12',
        consentDate: '2026-08-12',
        randomizationArm: 'Treatment A',
        status: 'Randomized',
      },
      {
        id: 'subj-101-002',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-101',
        siteNumber: 'SITE-101',
        subjectCode: 'SUBJ-101-002',
        screeningDate: '2026-09-03',
        consentDate: '2026-09-03',
        randomizationArm: 'Placebo',
        status: 'Randomized',
      },
      {
        id: 'subj-101-003',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-101',
        siteNumber: 'SITE-101',
        subjectCode: 'SUBJ-101-003',
        screeningDate: '2026-10-18',
        consentDate: '2026-10-18',
        randomizationArm: 'Unassigned',
        status: 'Screen Failed',
      },
      {
        id: 'subj-102-001',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-102',
        siteNumber: 'SITE-102',
        subjectCode: 'SUBJ-102-001',
        screeningDate: '2026-09-14',
        consentDate: '2026-09-15',
        randomizationArm: 'Treatment A',
        status: 'Randomized',
      },
      {
        id: 'subj-102-002',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-102',
        siteNumber: 'SITE-102',
        subjectCode: 'SUBJ-102-002',
        screeningDate: '2026-11-22',
        consentDate: '2026-11-22',
        randomizationArm: 'Unassigned',
        status: 'Enrolled',
      },
      {
        id: 'subj-201-001',
        trialId: 'trl-mrd-car-204',
        siteId: 'site-201',
        siteNumber: 'SITE-201',
        subjectCode: 'SUBJ-201-001',
        screeningDate: '2026-07-08',
        consentDate: '2026-07-08',
        randomizationArm: 'Treatment A',
        status: 'Randomized',
      },
      {
        id: 'subj-201-002',
        trialId: 'trl-mrd-car-204',
        siteId: 'site-201',
        siteNumber: 'SITE-201',
        subjectCode: 'SUBJ-201-002',
        screeningDate: '2026-10-01',
        consentDate: '2026-10-02',
        randomizationArm: 'Placebo',
        status: 'Randomized',
      },
      {
        id: 'subj-201-003',
        trialId: 'trl-mrd-car-204',
        siteId: 'site-201',
        siteNumber: 'SITE-201',
        subjectCode: 'SUBJ-201-003',
        screeningDate: '2026-11-29',
        consentDate: '2026-11-29',
        randomizationArm: 'Unassigned',
        status: 'Screening',
      },
    ];

    for (const sub of subjects) {
      batch.set(doc(db, 'workspaces', workspaceId, 'subjects', sub.id), {
        ...sub,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const visits = [
      {
        id: 'vis-101-1',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        visitName: 'Screening & Consent',
        visitCode: 'V1-SCR',
        scheduledDate: '2026-08-12',
        actualDate: '2026-08-12',
        windowStatus: 'Completed On Time',
        notes: 'Baseline CT and hematology panel within protocol range.',
      },
      {
        id: 'vis-101-2',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        visitName: 'Baseline / Day 1 Dosing',
        visitCode: 'V2-BL',
        scheduledDate: '2026-08-26',
        actualDate: '2026-08-26',
        windowStatus: 'Completed On Time',
        notes: 'Randomized via IRT; first infusion tolerated.',
      },
      {
        id: 'vis-101-3',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        visitName: 'Week 4 Safety & PK',
        visitCode: 'V3-W4',
        scheduledDate: '2026-09-23',
        actualDate: '2026-09-28',
        windowStatus: 'Out of Window',
        notes: 'Rescheduled +5d due to subject travel; deviation logged.',
      },
      {
        id: 'vis-101-4',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        visitName: 'Week 12 Primary Endpoint',
        visitCode: 'V4-W12',
        scheduledDate: '2026-12-10',
        actualDate: '',
        windowStatus: 'Scheduled',
        notes: 'RECIST 1.1 tumor imaging scheduled.',
      },
      {
        id: 'vis-102-1',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-102-001',
        subjectCode: 'SUBJ-102-001',
        visitName: 'Baseline / Day 1 Dosing',
        visitCode: 'V2-BL',
        scheduledDate: '2026-09-29',
        actualDate: '2026-09-29',
        windowStatus: 'Completed On Time',
        notes: 'PK blood draw completed pre-dose and +2h.',
      },
      {
        id: 'vis-201-1',
        trialId: 'trl-mrd-car-204',
        subjectId: 'subj-201-001',
        subjectCode: 'SUBJ-201-001',
        visitName: 'Week 12 Echocardiogram',
        visitCode: 'V4-W12',
        scheduledDate: '2026-10-14',
        actualDate: '2026-10-14',
        windowStatus: 'Completed On Time',
        notes: 'LVEF and NT-proBNP central lab samples shipped.',
      },
      {
        id: 'vis-201-2',
        trialId: 'trl-mrd-car-204',
        subjectId: 'subj-201-003',
        subjectCode: 'SUBJ-201-003',
        visitName: 'Screening & Consent',
        visitCode: 'V1-SCR',
        scheduledDate: '2026-12-08',
        actualDate: '',
        windowStatus: 'Scheduled',
        notes: 'Awaiting central echo eligibility confirmation.',
      },
    ];

    for (const v of visits) {
      batch.set(doc(db, 'workspaces', workspaceId, 'visits', v.id), {
        ...v,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const adverseEvents = [
      {
        id: 'ae-001',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        siteNumber: 'SITE-101',
        term: 'Febrile Neutropenia',
        ctcaeGrade: 'Grade 3',
        seriousness: 'SAE',
        causality: 'Probable',
        onsetDate: '2026-10-04',
        resolutionDate: '',
        reviewStatus: 'Reported to IRB',
        description: 'Hospitalization for IV antibiotics; ANC recovered to >1.5x10^9/L on Day 6.',
      },
      {
        id: 'ae-002',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-102-001',
        subjectCode: 'SUBJ-102-001',
        siteNumber: 'SITE-102',
        term: 'Alanine Aminotransferase Increased',
        ctcaeGrade: 'Grade 2',
        seriousness: 'AE',
        causality: 'Possible',
        onsetDate: '2026-10-19',
        resolutionDate: '2026-11-02',
        reviewStatus: 'Resolved',
        description: 'Transient ALT 3.4x ULN; resolved without dose modification.',
      },
      {
        id: 'ae-003',
        trialId: 'trl-mrd-car-204',
        subjectId: 'subj-201-001',
        subjectCode: 'SUBJ-201-001',
        siteNumber: 'SITE-201',
        term: 'Acute Decompensated Heart Failure',
        ctcaeGrade: 'Grade 3',
        seriousness: 'SAE',
        causality: 'Unlikely',
        onsetDate: '2026-11-16',
        resolutionDate: '',
        reviewStatus: 'Under Review',
        description: '24-hour inpatient diuresis following viral URI; medical monitor narrative pending.',
      },
      {
        id: 'ae-004',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-002',
        subjectCode: 'SUBJ-101-002',
        siteNumber: 'SITE-101',
        term: 'Fatigue',
        ctcaeGrade: 'Grade 1',
        seriousness: 'AE',
        causality: 'Possible',
        onsetDate: '2026-09-22',
        resolutionDate: '2026-10-01',
        reviewStatus: 'Resolved',
        description: 'Mild self-limiting fatigue post Cycle 1.',
      },
    ];

    for (const ae of adverseEvents) {
      batch.set(doc(db, 'workspaces', workspaceId, 'adverseEvents', ae.id), {
        ...ae,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const deviations = [
      {
        id: 'dev-001',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-101',
        subjectCode: 'SUBJ-101-001',
        category: 'Visit Window',
        severity: 'Minor',
        detectedDate: '2026-09-28',
        status: 'Closed',
        capaNotes: 'Subject notified of +3/-3d window; coordinator calendar reminders updated.',
      },
      {
        id: 'dev-002',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-102',
        subjectCode: 'SUBJ-102-002',
        category: 'Informed Consent',
        severity: 'Major',
        detectedDate: '2026-11-23',
        status: 'CAPA Active',
        capaNotes: 'Signed v2.1 ICF instead of v3.0; re-consent scheduled and site staff retrained.',
      },
      {
        id: 'dev-003',
        trialId: 'trl-mrd-car-204',
        siteNumber: 'SITE-201',
        subjectCode: 'SUBJ-201-002',
        category: 'Lab Assessment',
        severity: 'Minor',
        detectedDate: '2026-11-05',
        status: 'Open',
        capaNotes: 'PK sample tube hemolyzed; redraw scheduled for Week 8 visit.',
      },
    ];

    for (const d of deviations) {
      batch.set(doc(db, 'workspaces', workspaceId, 'deviations', d.id), {
        ...d,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const regulatoryDocs = [
      {
        id: 'reg-001',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-101',
        category: 'IRB Approval',
        title: 'MGH IRB Continuing Review Approval Letter',
        version: 'v3.0',
        expirationDate: '2027-02-10',
        status: 'Approved',
      },
      {
        id: 'reg-002',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-101',
        category: 'Form FDA 1572',
        title: 'Signed Form FDA 1572 — Dr. David Alvarez',
        version: 'v2.1',
        expirationDate: '',
        status: 'Approved',
      },
      {
        id: 'reg-003',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-102',
        category: 'Informed Consent',
        title: 'UK HRA Approved Main ICF Amendment 3',
        version: 'v3.0',
        expirationDate: '2027-01-15',
        status: 'Expiring',
      },
      {
        id: 'reg-004',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-103',
        category: 'IRB Approval',
        title: 'Berlin Ethics Committee Initial Submission Package',
        version: 'v1.0',
        expirationDate: '',
        status: 'Submitted',
      },
      {
        id: 'reg-005',
        trialId: 'trl-mrd-car-204',
        siteNumber: 'SITE-201',
        category: 'Lab Certification',
        title: 'CAP / CLIA Central Laboratory Certificate',
        version: '2026-27',
        expirationDate: '2027-06-30',
        status: 'Approved',
      },
    ];

    for (const r of regulatoryDocs) {
      batch.set(doc(db, 'workspaces', workspaceId, 'regulatoryDocs', r.id), {
        ...r,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const monitoringReports = [
      {
        id: 'mvr-001',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-101',
        visitType: 'IMV',
        craName: 'Claire Bennett, CCRP',
        visitDate: '2026-11-12',
        openFindings: 1,
        status: 'Signed Off',
        summary: '100% SDV completed for SUBJ-101-001 and SUBJ-101-002; IP accountability reconciled.',
      },
      {
        id: 'mvr-002',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-102',
        visitType: 'IMV',
        craName: 'Liam OConnor, CRA',
        visitDate: '2026-11-26',
        openFindings: 3,
        status: 'Submitted',
        summary: 'ICF v3.0 re-consent action item opened; delegation log signature pending for sub-I.',
      },
      {
        id: 'mvr-003',
        trialId: 'trl-mrd-car-204',
        siteNumber: 'SITE-202',
        visitType: 'SIV',
        craName: 'Claire Bennett, CCRP',
        visitDate: '2026-11-18',
        openFindings: 0,
        status: 'Signed Off',
        summary: 'Site initiation visit completed; pharmacy temperature excursion SOP verified.',
      },
      {
        id: 'mvr-004',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-103',
        visitType: 'SQV',
        craName: 'Liam OConnor, CRA',
        visitDate: '2026-12-14',
        openFindings: 0,
        status: 'Scheduled',
        summary: 'Qualification visit scheduled following Berlin Ethics Committee review.',
      },
    ];

    for (const m of monitoringReports) {
      batch.set(doc(db, 'workspaces', workspaceId, 'monitoringReports', m.id), {
        ...m,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const siteAudits = [
      {
        id: 'aud-001',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-101',
        siteNumber: 'SITE-101',
        auditType: 'Routine QA',
        leadAuditor: 'Victoria Morales, CQA',
        auditDate: '2026-10-28',
        findingsCount: 1,
        capaSummary: 'Minor temperature log signature gap reconciled; pharmacy staff retrained on daily min/max verification.',
        status: 'Closed',
      },
      {
        id: 'aud-002',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-102',
        siteNumber: 'SITE-102',
        auditType: 'For-Cause',
        leadAuditor: 'Victoria Morales, CQA',
        auditDate: '2026-11-29',
        findingsCount: 2,
        capaSummary: 'ICF v3.0 re-consent tracking matrix and delegation log start-date discrepancies under CAPA review.',
        status: 'CAPA Review',
      },
      {
        id: 'aud-003',
        trialId: 'trl-mrd-car-204',
        siteId: 'site-201',
        siteNumber: 'SITE-201',
        auditType: 'Pharmacy & IP',
        leadAuditor: 'Daniel Park, QA',
        auditDate: '2026-12-03',
        findingsCount: 2,
        capaSummary: 'Unblinded drug accountability binder verification open; two kit return receipts awaiting coordinator sign-off.',
        status: 'Findings Open',
      },
      {
        id: 'aud-004',
        trialId: 'trl-mrd-car-204',
        siteId: 'site-202',
        siteNumber: 'SITE-202',
        auditType: 'eTMF Readiness',
        leadAuditor: 'Daniel Park, QA',
        auditDate: '2026-12-18',
        findingsCount: 0,
        capaSummary: 'Scheduled pre-inspection eTMF and essential document readiness audit.',
        status: 'Scheduled',
      },
    ];

    for (const a of siteAudits) {
      batch.set(doc(db, 'workspaces', workspaceId, 'siteAudits', a.id), {
        ...a,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const studyTasks = [
      {
        id: 'tsk-001',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-101',
        title: 'Confirm Week 12 RECIST CT prep for SUBJ-101-001',
        category: 'Visit Prep',
        assigneeName: 'Claire Bennett, CCRP',
        dueDate: '2026-12-09',
        priority: 'High',
        status: 'In Progress',
        notes: 'Verify contrast clearance labs prior to scheduled imaging window.',
      },
      {
        id: 'tsk-002',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-102',
        title: 'Collect PI signature on Amendment 3 ICF v3.0 re-consent log',
        category: 'Regulatory',
        assigneeName: 'Liam OConnor, CRA',
        dueDate: '2026-12-11',
        priority: 'Urgent',
        status: 'Open',
        notes: 'Follow-up from IMV report MVR-002 finding #1.',
      },
      {
        id: 'tsk-003',
        trialId: 'trl-mrd-car-204',
        siteNumber: 'SITE-201',
        title: 'Reconcile Q4 per-patient visit invoice against EDC visit log',
        category: 'Finance',
        assigneeName: 'Elena Vance, Lead',
        dueDate: '2026-12-16',
        priority: 'Medium',
        status: 'Open',
        notes: 'Three completed baseline and Week 12 visits eligible for milestone payout.',
      },
    ];

    for (const task of studyTasks) {
      batch.set(doc(db, 'workspaces', workspaceId, 'studyTasks', task.id), {
        ...task,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const studyBudgets = [
      {
        id: 'bdg-001',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-101',
        siteNumber: 'SITE-101',
        milestoneName: 'Site Activation & IRB Startup Fee',
        category: 'Site Startup',
        allocatedAmount: 18500,
        invoicedAmount: 18500,
        paidAmount: 18500,
        dueDate: '2026-09-15',
        status: 'Paid',
      },
      {
        id: 'bdg-002',
        trialId: 'trl-mrd-onc-301',
        siteId: 'site-102',
        siteNumber: 'SITE-102',
        milestoneName: 'Q4 Per-Patient Visit Bundle (V1-V3)',
        category: 'Per-Patient Visit',
        allocatedAmount: 24000,
        invoicedAmount: 16200,
        paidAmount: 0,
        dueDate: '2026-12-20',
        status: 'Approved',
      },
      {
        id: 'bdg-003',
        trialId: 'trl-mrd-car-204',
        siteId: 'site-201',
        siteNumber: 'SITE-201',
        milestoneName: 'Central Echocardiogram Pass-Through',
        category: 'Pass-Through',
        allocatedAmount: 9600,
        invoicedAmount: 6400,
        paidAmount: 0,
        dueDate: '2026-12-28',
        status: 'Submitted',
      },
    ];

    for (const b of studyBudgets) {
      batch.set(doc(db, 'workspaces', workspaceId, 'studyBudgets', b.id), {
        ...b,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const participantStipends = [
      {
        id: 'stp-001',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        siteNumber: 'SITE-101',
        visitCode: 'V2-BL',
        amount: 125,
        method: 'Virtual Prepaid Card',
        scheduledDate: '2026-08-26',
        disbursedDate: '2026-08-27',
        status: 'Disbursed',
        notes: 'Baseline infusion visit stipend + parking reimbursement.',
      },
      {
        id: 'stp-002',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-102-001',
        subjectCode: 'SUBJ-102-001',
        siteNumber: 'SITE-102',
        visitCode: 'V2-BL',
        amount: 95,
        method: 'Travel Reimbursement',
        scheduledDate: '2026-09-29',
        disbursedDate: '',
        status: 'Approved',
        notes: 'Rail transit receipt verified; queued for weekly ePay batch.',
      },
      {
        id: 'stp-003',
        trialId: 'trl-mrd-car-204',
        subjectId: 'subj-201-001',
        subjectCode: 'SUBJ-201-001',
        siteNumber: 'SITE-201',
        visitCode: 'V4-W12',
        amount: 150,
        method: 'Direct Stipend',
        scheduledDate: '2026-12-08',
        disbursedDate: '',
        status: 'Pending',
        notes: 'Awaiting coordinator confirmation of completed Week 12 echo.',
      },
    ];

    for (const s of participantStipends) {
      batch.set(doc(db, 'workspaces', workspaceId, 'participantStipends', s.id), {
        ...s,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const eSourceRecords = [
      {
        id: 'esrc-001',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        siteNumber: 'SITE-101',
        visitCode: 'V2-BL',
        templateType: 'Vitals & Physical',
        recordedDate: '2026-08-26',
        summaryData: 'BP 118/74 mmHg, HR 72 bpm, Temp 36.7 C, ECOG 1; physical exam unremarkable pre-infusion.',
        enteredBy: 'Maya Lin, RN',
        signedBy: 'Dr. David Alvarez',
        status: 'Signed',
      },
      {
        id: 'esrc-002',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-102-002',
        subjectCode: 'SUBJ-102-002',
        siteNumber: 'SITE-102',
        visitCode: 'V1-SCR',
        templateType: 'Eligibility Check',
        recordedDate: '2026-11-22',
        summaryData: 'All 14 inclusion criteria met; no exclusionary CNS metastases on baseline MRI.',
        enteredBy: 'Oliver Grant, CRC',
        signedBy: '',
        status: 'In Review',
      },
      {
        id: 'esrc-003',
        trialId: 'trl-mrd-car-204',
        subjectId: 'subj-201-001',
        subjectCode: 'SUBJ-201-001',
        siteNumber: 'SITE-201',
        visitCode: 'V4-W12',
        templateType: 'Lab & Biomarkers',
        recordedDate: '2026-10-14',
        summaryData: 'NT-proBNP 412 pg/mL, eGFR 68 mL/min, potassium 4.3 mmol/L; central sample accessioned.',
        enteredBy: 'Rachel Kim, CRC',
        signedBy: '',
        status: 'Draft',
      },
    ];

    for (const r of eSourceRecords) {
      batch.set(doc(db, 'workspaces', workspaceId, 'eSourceRecords', r.id), {
        ...r,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const eConsentRecords = [
      {
        id: 'ecns-001',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        siteNumber: 'SITE-101',
        icfVersion: 'v3.0',
        consentType: 'Initial ICF',
        signedDate: '2026-08-12',
        participantMethod: 'On-Site Tablet',
        status: 'Signed',
      },
      {
        id: 'ecns-002',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-102-002',
        subjectCode: 'SUBJ-102-002',
        siteNumber: 'SITE-102',
        icfVersion: 'v3.0',
        consentType: 'Protocol Amendment',
        signedDate: '',
        participantMethod: 'Remote eConsent',
        status: 'Re-Consent Required',
      },
      {
        id: 'ecns-003',
        trialId: 'trl-mrd-car-204',
        subjectId: 'subj-201-003',
        subjectCode: 'SUBJ-201-003',
        siteNumber: 'SITE-201',
        icfVersion: 'v2.0',
        consentType: 'Initial ICF',
        signedDate: '2026-11-29',
        participantMethod: 'Remote eConsent',
        status: 'Signed',
      },
    ];

    for (const c of eConsentRecords) {
      batch.set(doc(db, 'workspaces', workspaceId, 'eConsentRecords', c.id), {
        ...c,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const volunteers = [
      {
        id: 'vol-001',
        trialId: 'trl-mrd-onc-301',
        targetSiteId: 'site-101',
        siteNumber: 'SITE-101',
        candidateCode: 'VOL-101-014',
        initials: 'J.M.',
        interestArea: 'Stage IIIB/IV NSCLC',
        preScreenDate: '2026-12-01',
        disposition: 'Pre-Qualified',
        screeningNotes: 'Prior platinum + checkpoint inhibitor; ECOG 1 verified via phone pre-screen.',
      },
      {
        id: 'vol-002',
        trialId: 'trl-mrd-car-204',
        targetSiteId: 'site-201',
        siteNumber: 'SITE-201',
        candidateCode: 'VOL-201-009',
        initials: 'R.K.',
        interestArea: 'HFpEF Cardiology',
        preScreenDate: '2026-12-03',
        disposition: 'Screen Scheduled',
        screeningNotes: 'Scheduled for on-site screening echo on 2026-12-11.',
      },
      {
        id: 'vol-003',
        trialId: 'trl-mrd-onc-301',
        targetSiteId: 'site-102',
        siteNumber: 'SITE-102',
        candidateCode: 'VOL-102-021',
        initials: 'A.T.',
        interestArea: 'NSCLC Second-Line',
        preScreenDate: '2026-12-04',
        disposition: 'New Lead',
        screeningNotes: 'Referral from thoracic oncology clinic; pathology molecular report requested.',
      },
    ];

    for (const v of volunteers) {
      batch.set(doc(db, 'workspaces', workspaceId, 'volunteers', v.id), {
        ...v,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const visitReminders = [
      {
        id: 'rem-001',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-101-001',
        subjectCode: 'SUBJ-101-001',
        visitCode: 'V4-W12',
        channel: 'SMS + Email',
        scheduledFor: '2026-12-08',
        messagePreview: 'Reminder: Your Week 12 RECIST imaging visit at Mass General is scheduled for Dec 10 at 09:00.',
        status: 'Confirmed',
      },
      {
        id: 'rem-002',
        trialId: 'trl-mrd-car-204',
        subjectId: 'subj-201-003',
        subjectCode: 'SUBJ-201-003',
        visitCode: 'V1-SCR',
        channel: 'SMS',
        scheduledFor: '2026-12-07',
        messagePreview: 'Reminder: Fasting lab draw and screening visit at Cleveland Heart Institute on Dec 8.',
        status: 'Sent',
      },
      {
        id: 'rem-003',
        trialId: 'trl-mrd-onc-301',
        subjectId: 'subj-102-002',
        subjectCode: 'SUBJ-102-002',
        visitCode: 'V2-BL',
        channel: 'Email',
        scheduledFor: '2026-12-12',
        messagePreview: 'Please review Amendment 3 eConsent prior to your upcoming infusion visit.',
        status: 'Scheduled',
      },
    ];

    for (const rem of visitReminders) {
      batch.set(doc(db, 'workspaces', workspaceId, 'visitReminders', rem.id), {
        ...rem,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const delegationEntries = [
      {
        id: 'doa-001',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-101',
        staffName: 'Dr. David Alvarez',
        staffRole: 'Principal Investigator',
        delegatedDuties: 'Overall site oversight, SAE causality assessment, eSource sign-off, ICF supervision',
        startDate: '2026-02-15',
        endDate: '',
        piApprovedBy: 'Dr. David Alvarez',
        status: 'Active',
      },
      {
        id: 'doa-002',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-101',
        staffName: 'Maya Lin, RN',
        staffRole: 'Lead Study Coordinator',
        delegatedDuties: 'Vitals eSource capture, IRT drug dispensing coordination, visit scheduling',
        startDate: '2026-03-01',
        endDate: '',
        piApprovedBy: 'Dr. David Alvarez',
        status: 'Active',
      },
      {
        id: 'doa-003',
        trialId: 'trl-mrd-onc-301',
        siteNumber: 'SITE-102',
        staffName: 'Dr. Simon Mercer',
        staffRole: 'Sub-Investigator',
        delegatedDuties: 'Physical exams, eligibility confirmation, AE grading',
        startDate: '2026-11-28',
        endDate: '',
        piApprovedBy: '',
        status: 'Pending Sign-Off',
      },
    ];

    for (const d of delegationEntries) {
      batch.set(doc(db, 'workspaces', workspaceId, 'delegationEntries', d.id), {
        ...d,
        workspaceId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const auditLogs = [
      {
        id: 'log-001',
        module: 'Portfolio & Trials',
        action: 'CREATE',
        entityType: 'Trial',
        entityId: 'trl-mrd-onc-301',
        summary: 'Initialized protocol MRD-ONC-301 (Phase III NSCLC) with 240 target subjects.',
        actorUid: uid,
        actorName: 'Sponsor Lead',
        actorRole: 'sponsor_lead',
      },
      {
        id: 'log-002',
        module: 'Subjects & Visits',
        action: 'SIGN_OFF',
        entityType: 'ESourceRecord',
        entityId: 'esrc-001',
        summary: 'Electronically signed Vitals & Physical eSource for SUBJ-101-001 (V2-BL).',
        actorUid: uid,
        actorName: 'Dr. David Alvarez',
        actorRole: 'pi',
      },
      {
        id: 'log-003',
        module: 'Budget & ePay',
        action: 'DISBURSE',
        entityType: 'ParticipantStipend',
        entityId: 'stp-001',
        summary: 'Disbursed $125.00 Virtual Prepaid Card stipend for SUBJ-101-001 (V2-BL).',
        actorUid: uid,
        actorName: 'Sponsor Lead',
        actorRole: 'sponsor_lead',
      },
    ];

    for (const log of auditLogs) {
      batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', log.id), {
        ...log,
        workspaceId,
        createdAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'workspaces', workspaceId), {
      seeded: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedEClinProOperationsSample(
  workspaceId: string,
  actor: { uid: string; displayName: string; role: MemberRole },
  trials: Trial[],
  sites: ClinicalSite[],
  subjects: Subject[]
): Promise<void> {
  if (trials.length === 0 || sites.length === 0) {
    throw new Error('At least one protocol and one site are required before loading operational samples.');
  }
  const path = `workspaces/${workspaceId}`;
  const isLead = actor.role === 'sponsor_lead';
  const isLeadOrPi = isLead || actor.role === 'pi';
  const primaryTrial = trials[0];
  const secondaryTrial = trials[1] ?? primaryTrial;
  const primarySite = sites.find((s) => s.trialId === primaryTrial.id) ?? sites[0];
  const secondarySite = sites.find((s) => s.trialId === secondaryTrial.id && s.id !== primarySite.id) ?? primarySite;
  const primarySubject = subjects.find((sub) => sub.trialId === primaryTrial.id) ?? subjects[0];
  const secondarySubject = subjects.find((sub) => sub.id !== primarySubject?.id) ?? primarySubject;

  try {
    const batch = writeBatch(db);

    const taskDefs = [
      {
        trialId: primaryTrial.id,
        siteNumber: primarySite.siteNumber,
        title: `Verify upcoming visit readiness at ${primarySite.siteNumber}`,
        category: 'Visit Prep',
        assigneeName: actor.displayName || 'Clinical Staff',
        dueDate: '2026-12-10',
        priority: 'High',
        status: 'In Progress',
        notes: 'Confirm lab kits and source worksheets prior to subject arrival.',
      },
      {
        trialId: secondaryTrial.id,
        siteNumber: secondarySite.siteNumber,
        title: `Review eTMF expiration notice for ${secondaryTrial.protocolCode}`,
        category: 'Regulatory',
        assigneeName: 'Claire Bennett, CCRP',
        dueDate: '2026-12-14',
        priority: 'Urgent',
        status: 'Open',
        notes: 'Coordinate updated IRB approval letter upload.',
      },
    ];

    for (const t of taskDefs) {
      const id = generateRecordId('tsk');
      batch.set(doc(db, 'workspaces', workspaceId, 'studyTasks', id), {
        id,
        workspaceId,
        ...t,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const budgetDefs = [
      {
        trialId: primaryTrial.id,
        siteId: primarySite.id,
        siteNumber: primarySite.siteNumber,
        milestoneName: 'Site Startup & Regulatory Package',
        category: 'Site Startup',
        allocatedAmount: 16000,
        invoicedAmount: 16000,
        paidAmount: isLead ? 16000 : 0,
        dueDate: '2026-12-15',
        status: isLead ? 'Paid' : 'Approved',
      },
      {
        trialId: secondaryTrial.id,
        siteId: secondarySite.id,
        siteNumber: secondarySite.siteNumber,
        milestoneName: 'Per-Patient Visit Milestone Q4',
        category: 'Per-Patient Visit',
        allocatedAmount: 22500,
        invoicedAmount: 12000,
        paidAmount: 0,
        dueDate: '2026-12-22',
        status: 'Submitted',
      },
    ];

    for (const b of budgetDefs) {
      const id = generateRecordId('bdg');
      batch.set(doc(db, 'workspaces', workspaceId, 'studyBudgets', id), {
        id,
        workspaceId,
        ...b,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const volunteerDefs = [
      {
        trialId: primaryTrial.id,
        targetSiteId: primarySite.id,
        siteNumber: primarySite.siteNumber,
        candidateCode: `VOL-${Math.floor(100 + Math.random() * 899)}`,
        initials: 'J.M.',
        interestArea: primaryTrial.therapeuticArea,
        preScreenDate: '2026-12-03',
        disposition: 'Pre-Qualified',
        screeningNotes: 'Meets key eligibility criteria from phone pre-screen.',
      },
      {
        trialId: secondaryTrial.id,
        targetSiteId: secondarySite.id,
        siteNumber: secondarySite.siteNumber,
        candidateCode: `VOL-${Math.floor(100 + Math.random() * 899)}`,
        initials: 'K.L.',
        interestArea: secondaryTrial.therapeuticArea,
        preScreenDate: '2026-12-05',
        disposition: 'Screen Scheduled',
        screeningNotes: 'On-site screening visit scheduled for next week.',
      },
    ];

    for (const v of volunteerDefs) {
      const id = generateRecordId('vol');
      batch.set(doc(db, 'workspaces', workspaceId, 'volunteers', id), {
        id,
        workspaceId,
        ...v,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const doaId = generateRecordId('doa');
    batch.set(doc(db, 'workspaces', workspaceId, 'delegationEntries', doaId), {
      id: doaId,
      workspaceId,
      trialId: primaryTrial.id,
      siteNumber: primarySite.siteNumber,
      staffName: primarySite.principalInvestigator,
      staffRole: 'Principal Investigator',
      delegatedDuties: 'Overall clinical oversight, eligibility verification, eSource and SAE sign-off',
      startDate: primaryTrial.startDate,
      endDate: '',
      piApprovedBy: isLeadOrPi ? actor.displayName : '',
      status: isLeadOrPi ? 'Active' : 'Pending Sign-Off',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (primarySubject) {
      const stipendId = generateRecordId('stp');
      batch.set(doc(db, 'workspaces', workspaceId, 'participantStipends', stipendId), {
        id: stipendId,
        workspaceId,
        trialId: primarySubject.trialId,
        subjectId: primarySubject.id,
        subjectCode: primarySubject.subjectCode,
        siteNumber: primarySubject.siteNumber,
        visitCode: 'V1-SCR',
        amount: 125,
        method: 'Virtual Prepaid Card',
        scheduledDate: '2026-12-06',
        disbursedDate: isLead ? '2026-12-06' : '',
        status: isLead ? 'Disbursed' : 'Approved',
        notes: 'Screening visit stipend and local transit reimbursement.',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const esrcId = generateRecordId('esrc');
      batch.set(doc(db, 'workspaces', workspaceId, 'eSourceRecords', esrcId), {
        id: esrcId,
        workspaceId,
        trialId: primarySubject.trialId,
        subjectId: primarySubject.id,
        subjectCode: primarySubject.subjectCode,
        siteNumber: primarySubject.siteNumber,
        visitCode: 'V1-SCR',
        templateType: 'Vitals & Physical',
        recordedDate: '2026-12-05',
        summaryData: 'BP 120/76 mmHg, HR 68 bpm, Temp 36.6 C; physical assessment within normal limits.',
        enteredBy: actor.displayName,
        signedBy: isLeadOrPi ? actor.displayName : '',
        status: isLeadOrPi ? 'Signed' : 'In Review',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const ecnsId = generateRecordId('ecns');
      batch.set(doc(db, 'workspaces', workspaceId, 'eConsentRecords', ecnsId), {
        id: ecnsId,
        workspaceId,
        trialId: primarySubject.trialId,
        subjectId: primarySubject.id,
        subjectCode: primarySubject.subjectCode,
        siteNumber: primarySubject.siteNumber,
        icfVersion: 'v3.0',
        consentType: 'Initial ICF',
        signedDate: primarySubject.consentDate || '2026-12-05',
        participantMethod: 'On-Site Tablet',
        status: 'Signed',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const remSubject = secondarySubject ?? primarySubject;
      const remId = generateRecordId('rem');
      batch.set(doc(db, 'workspaces', workspaceId, 'visitReminders', remId), {
        id: remId,
        workspaceId,
        trialId: remSubject.trialId,
        subjectId: remSubject.id,
        subjectCode: remSubject.subjectCode,
        visitCode: 'V2-BL',
        channel: 'SMS + Email',
        scheduledFor: '2026-12-10',
        messagePreview: `Reminder for ${remSubject.subjectCode}: Upcoming baseline clinical visit scheduled.`,
        status: 'Scheduled',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const logId = generateRecordId('log');
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      module: 'Compliance & DOA',
      action: 'CREATE',
      entityType: 'Workspace',
      entityId: workspaceId,
      summary: 'Loaded sample operational records for Calendar, Budget & ePay, eSource/eConsent, Reminders, and DOA.',
      actorUid: actor.uid,
      actorName: actor.displayName || 'Clinical Staff',
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
