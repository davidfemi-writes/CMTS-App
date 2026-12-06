import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, QueryConstraint, where } from 'firebase/firestore';
import { AuthGate } from './components/AuthGate';
import { CalendarSubTab, CalendarTasksView } from './components/CalendarTasksView';
import { ComplianceSubTab, ComplianceView } from './components/ComplianceView';
import { ConfidentialityModal } from './components/ConfidentialityModal';
import { EnrollmentOverview } from './components/EnrollmentOverview';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinanceView } from './components/FinanceView';
import { PortfolioView } from './components/PortfolioView';
import { RegulatoryView } from './components/RegulatoryView';
import { SafetyView } from './components/SafetyView';
import { SessionLockOverlay } from './components/SessionLockOverlay';
import { SitesView } from './components/SitesView';
import { SubjectsSubTab, SubjectsView } from './components/SubjectsView';
import { TeamView } from './components/TeamView';
import { Toast, ToastMessage } from './components/Toast';
import { WorkspaceShell } from './components/WorkspaceShell';
import { AuditActor, ensureUserWorkspace } from './lib/ctmsService';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { PrivacyProvider } from './lib/privacyContext';
import {
  AdverseEvent,
  AuditLogEntry,
  ClinicalSite,
  DelegationEntry,
  EConsentRecord,
  ESourceRecord,
  MemberRole,
  ModuleKey,
  MonitoringReport,
  ParticipantStipend,
  PRIVACY_POLICY_VERSION,
  ProtocolDeviation,
  RegulatoryDoc,
  SiteAudit,
  StudyBudget,
  StudyTask,
  Subject,
  SubjectVisit,
  Trial,
  UserPrivateInfo,
  VisitReminder,
  VolunteerCandidate,
  Workspace,
  WorkspaceMember,
  WorkspacePrivacyPolicy,
} from './types/ctms';

const PRIMARY_ACTION_LABELS: Record<ModuleKey, string> = {
  portfolio: 'New Protocol',
  enrollment: 'Screen Subject',
  sites: 'Add Site',
  calendar: 'Add Task',
  subjects: 'Screen Subject',
  finance: 'Add Milestone',
  safety: 'Log Safety Event',
  regulatory: 'Add Record',
  compliance: 'Add DOA Entry',
  team: 'Add Personnel',
};

function CtmsApplication() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [member, setMember] = useState<WorkspaceMember | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [privacyPolicy, setPrivacyPolicy] = useState<WorkspacePrivacyPolicy | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [sessionLocked, setSessionLocked] = useState(false);
  const [manualLockSignal, setManualLockSignal] = useState(0);

  const [activeModule, setActiveModule] = useState<ModuleKey>('portfolio');
  const [sitesSubTab, setSitesSubTab] = useState<'directory' | 'audits'>('directory');
  const [subjectsSubTab, setSubjectsSubTab] = useState<SubjectsSubTab>('enrolled');
  const [calendarSubTab, setCalendarSubTab] = useState<CalendarSubTab>('calendar');
  const [financeSubTab, setFinanceSubTab] = useState<'budgets' | 'stipends'>('budgets');
  const [complianceSubTab, setComplianceSubTab] = useState<ComplianceSubTab>('audit_trail');
  const [perspective, setPerspective] = useState<MemberRole>('sponsor_lead');
  const [selectedTrialId, setSelectedTrialId] = useState<string>('ALL');
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [loadingData, setLoadingData] = useState(true);
  const [trials, setTrials] = useState<Trial[]>([]);
  const [sites, setSites] = useState<ClinicalSite[]>([]);
  const [siteAudits, setSiteAudits] = useState<SiteAudit[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [visits, setVisits] = useState<SubjectVisit[]>([]);
  const [adverseEvents, setAdverseEvents] = useState<AdverseEvent[]>([]);
  const [deviations, setDeviations] = useState<ProtocolDeviation[]>([]);
  const [regulatoryDocs, setRegulatoryDocs] = useState<RegulatoryDoc[]>([]);
  const [monitoringReports, setMonitoringReports] = useState<MonitoringReport[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [studyTasks, setStudyTasks] = useState<StudyTask[]>([]);
  const [studyBudgets, setStudyBudgets] = useState<StudyBudget[]>([]);
  const [participantStipends, setParticipantStipends] = useState<ParticipantStipend[]>([]);
  const [eSourceRecords, setESourceRecords] = useState<ESourceRecord[]>([]);
  const [eConsentRecords, setEConsentRecords] = useState<EConsentRecord[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerCandidate[]>([]);
  const [visitReminders, setVisitReminders] = useState<VisitReminder[]>([]);
  const [delegationEntries, setDelegationEntries] = useState<DelegationEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ id: String(Date.now()), type, message });
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setWorkspace(null);
        setMember(null);
        setPrivateInfo(null);
        setPrivacyPolicy(null);
        setSessionLocked(false);
        setManualLockSignal(0);
        setTrials([]);
        setSites([]);
        setSiteAudits([]);
        setSubjects([]);
        setVisits([]);
        setAdverseEvents([]);
        setDeviations([]);
        setRegulatoryDocs([]);
        setMonitoringReports([]);
        setMembers([]);
        setStudyTasks([]);
        setStudyBudgets([]);
        setParticipantStipends([]);
        setESourceRecords([]);
        setEConsentRecords([]);
        setVolunteers([]);
        setVisitReminders([]);
        setDelegationEntries([]);
        setAuditLogs([]);
        setLoadingData(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    if (!user.emailVerified) {
      setBootError('Your account email must be verified before accessing clinical workspaces.');
      return;
    }

    let cancelled = false;
    setBootError(null);
    setLoadingData(true);

    ensureUserWorkspace(user)
      .then(({ workspace: ws, member: mem, privateInfo: priv }) => {
        if (cancelled) return;
        setWorkspace(ws);
        setMember(mem);
        setPrivateInfo(priv);
        setPerspective(mem.role);
      })
      .catch((err) => {
        if (cancelled) return;
        setBootError(err instanceof Error ? err.message : 'Unable to initialize workspace.');
        setLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const workspaceId = workspace?.id || null;
  const uid = user?.uid || null;
  const memberRole = member?.role || null;
  const memberAssignedSite = member?.assignedSiteNumber || null;

  useEffect(() => {
    if (!authReady || !uid || !workspaceId || !memberRole) return;

    const unsubWs = onSnapshot(
      doc(db, 'workspaces', workspaceId),
      (snap) => {
        if (snap.exists()) setWorkspace(snap.data() as Workspace);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`)
    );

    const unsubPolicy = onSnapshot(
      doc(db, 'workspaces', workspaceId, 'privacyPolicies', 'config'),
      (snap) => {
        setPrivacyPolicy(snap.exists() ? (snap.data() as WorkspacePrivacyPolicy) : null);
      },
      (err) =>
        handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}/privacyPolicies/config`)
    );

    const isSiteScopedQuery = Boolean(
      memberRole !== 'sponsor_lead' && memberAssignedSite && memberAssignedSite !== 'ALL'
    );
    const SITE_SCOPED_COLLECTIONS = new Set([
      'sites',
      'siteAudits',
      'subjects',
      'adverseEvents',
      'deviations',
      'regulatoryDocs',
      'monitoringReports',
      'studyTasks',
      'studyBudgets',
      'participantStipends',
      'eSourceRecords',
      'eConsentRecords',
      'volunteers',
      'delegationEntries',
    ]);

    const bindCollection = <T,>(
      subName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      onLoaded?: () => void
    ) => {
      const path = `workspaces/${workspaceId}/${subName}`;
      const constraints: QueryConstraint[] = [where('workspaceId', '==', workspaceId)];
      if (isSiteScopedQuery && SITE_SCOPED_COLLECTIONS.has(subName) && memberAssignedSite) {
        constraints.push(where('siteNumber', '==', memberAssignedSite));
      }
      constraints.push(limit(100));
      const q = query(collection(db, 'workspaces', workspaceId, subName), ...constraints);
      return onSnapshot(
        q,
        (snap) => {
          setter(snap.docs.map((d) => d.data() as T));
          onLoaded?.();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, path)
      );
    };

    const unsubs = [
      unsubWs,
      unsubPolicy,
      bindCollection<Trial>('trials', setTrials, () => setLoadingData(false)),
      bindCollection<ClinicalSite>('sites', setSites),
      bindCollection<SiteAudit>('siteAudits', setSiteAudits),
      bindCollection<Subject>('subjects', setSubjects),
      bindCollection<SubjectVisit>('visits', setVisits),
      bindCollection<AdverseEvent>('adverseEvents', setAdverseEvents),
      bindCollection<ProtocolDeviation>('deviations', setDeviations),
      bindCollection<RegulatoryDoc>('regulatoryDocs', setRegulatoryDocs),
      bindCollection<MonitoringReport>('monitoringReports', setMonitoringReports),
      bindCollection<WorkspaceMember>('members', setMembers),
      bindCollection<StudyTask>('studyTasks', setStudyTasks),
      bindCollection<StudyBudget>('studyBudgets', setStudyBudgets),
      bindCollection<ParticipantStipend>('participantStipends', setParticipantStipends),
      bindCollection<ESourceRecord>('eSourceRecords', setESourceRecords),
      bindCollection<EConsentRecord>('eConsentRecords', setEConsentRecords),
      bindCollection<VolunteerCandidate>('volunteers', setVolunteers),
      bindCollection<VisitReminder>('visitReminders', setVisitReminders),
      bindCollection<DelegationEntry>('delegationEntries', setDelegationEntries),
      bindCollection<AuditLogEntry>('auditLogs', setAuditLogs),
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, uid, workspaceId, memberRole, memberAssignedSite]);

  const handleSelectModule = (mod: ModuleKey) => {
    setActiveModule(mod);
    setCreateDrawerOpen(false);
  };

  const handleNavigateSites = (trialId: string) => {
    setSelectedTrialId(trialId);
    setSitesSubTab('directory');
    setActiveModule('sites');
    setCreateDrawerOpen(false);
  };

  const handleNavigateSubjects = (trialId: string) => {
    setSelectedTrialId(trialId);
    setSubjectsSubTab('enrolled');
    setActiveModule('subjects');
    setCreateDrawerOpen(false);
  };

  const handlePrimaryAction = () => {
    if (activeModule === 'enrollment') {
      setSubjectsSubTab('enrolled');
      setActiveModule('subjects');
      setCreateDrawerOpen(true);
      return;
    }
    if (activeModule === 'compliance') {
      setComplianceSubTab('doa');
      setCreateDrawerOpen(true);
      return;
    }
    setCreateDrawerOpen(true);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleExportLogged = useCallback(
    (msg: string) => showToast('success', msg),
    [showToast]
  );

  const isSiteScoped = Boolean(
    member &&
      member.role !== 'sponsor_lead' &&
      member.assignedSiteNumber &&
      member.assignedSiteNumber !== 'ALL'
  );

  const allowedSubjectIds = useMemo(() => new Set(subjects.map((s) => s.id)), [subjects]);
  const scopedVisits = useMemo(
    () => (isSiteScoped ? visits.filter((v) => allowedSubjectIds.has(v.subjectId)) : visits),
    [isSiteScoped, visits, allowedSubjectIds]
  );
  const scopedVisitReminders = useMemo(
    () =>
      isSiteScoped
        ? visitReminders.filter((r) => allowedSubjectIds.has(r.subjectId))
        : visitReminders,
    [isSiteScoped, visitReminders, allowedSubjectIds]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Initializing clinical workspace...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  if (bootError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-6">
          <h1 className="text-lg font-semibold text-slate-900 mb-2">Workspace Initialization Error</h1>
          <p className="text-sm text-slate-600 mb-5 break-words">{bootError}</p>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  if (!workspace || !member) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Loading Meridian CTMS workspace...</p>
      </div>
    );
  }

  const auditActor: AuditActor = {
    uid: user.uid,
    displayName: member.displayName || user.displayName || 'Clinical Staff',
    role: member.role,
  };

  const needsConfidentiality =
    !privateInfo?.privacyAttestedAt || privateInfo.privacyPolicyVersion !== PRIVACY_POLICY_VERSION;

  const primaryActionLabel = (() => {
    if (activeModule === 'sites' && sitesSubTab === 'audits') return 'Schedule Audit';
    if (activeModule === 'subjects') {
      if (subjectsSubTab === 'volunteers') return 'Log Volunteer';
      if (subjectsSubTab === 'esource') return 'Capture eSource';
      if (subjectsSubTab === 'reminders') return 'Queue Reminder';
      return 'Screen Subject';
    }
    if (activeModule === 'finance') {
      return financeSubTab === 'stipends' ? 'Issue Stipend' : 'Add Milestone';
    }
    return PRIMARY_ACTION_LABELS[activeModule];
  })();

  return (
    <PrivacyProvider
      workspaceId={workspace.id}
      actor={auditActor}
      policy={privacyPolicy}
      onExportLogged={handleExportLogged}
    >
      {!sessionLocked && !needsConfidentiality && (
        <WorkspaceShell
          workspace={workspace}
          member={member}
          activeModule={activeModule}
          onSelectModule={handleSelectModule}
          perspective={perspective}
          onChangePerspective={setPerspective}
          trials={trials}
          selectedTrialId={selectedTrialId}
          onSelectTrialId={setSelectedTrialId}
          onPrimaryAction={handlePrimaryAction}
          primaryActionLabel={primaryActionLabel}
          onLockSession={() => setManualLockSignal((s) => s + 1)}
          assignedSiteScope={member.assignedSiteNumber}
          onSignOut={handleSignOut}
        >
          {activeModule === 'portfolio' && (
            <PortfolioView
              workspace={workspace}
              uid={user.uid}
              actor={auditActor}
              userRole={member.role}
              trials={trials}
              sites={sites}
              adverseEvents={adverseEvents}
              deviations={deviations}
              monitoringReports={monitoringReports}
              loading={loadingData}
              selectedTrialId={selectedTrialId}
              onSelectTrialId={setSelectedTrialId}
              onNavigateSites={handleNavigateSites}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onOpenCreate={() => setCreateDrawerOpen(true)}
              onToast={showToast}
            />
          )}

          {activeModule === 'enrollment' && (
            <EnrollmentOverview
              trials={trials}
              sites={sites}
              subjects={subjects}
              visits={scopedVisits}
              loading={loadingData}
              selectedTrialId={selectedTrialId}
              onSelectTrialId={setSelectedTrialId}
              onNavigateSites={handleNavigateSites}
              onNavigateSubjects={handleNavigateSubjects}
              onNavigatePortfolio={() => setActiveModule('portfolio')}
            />
          )}

          {activeModule === 'sites' && (
            <SitesView
              workspaceId={workspace.id}
              uid={user.uid}
              actor={auditActor}
              userRole={member.role}
              trials={trials}
              sites={sites}
              siteAudits={siteAudits}
              selectedTrialId={selectedTrialId}
              activeSubTab={sitesSubTab}
              onChangeSubTab={setSitesSubTab}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onOpenCreate={() => setCreateDrawerOpen(true)}
              onToast={showToast}
            />
          )}

          {activeModule === 'calendar' && (
            <CalendarTasksView
              workspaceId={workspace.id}
              actor={auditActor}
              trials={trials}
              sites={sites}
              subjects={subjects}
              visits={scopedVisits}
              siteAudits={siteAudits}
              monitoringReports={monitoringReports}
              studyTasks={studyTasks}
              deviations={deviations}
              regulatoryDocs={regulatoryDocs}
              selectedTrialId={selectedTrialId}
              activeSubTab={calendarSubTab}
              onChangeSubTab={setCalendarSubTab}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onOpenCreate={() => setCreateDrawerOpen(true)}
              onToast={showToast}
            />
          )}

          {activeModule === 'subjects' && (
            <SubjectsView
              workspaceId={workspace.id}
              uid={user.uid}
              actor={auditActor}
              userRole={member.role}
              trials={trials}
              sites={sites}
              subjects={subjects}
              visits={scopedVisits}
              volunteers={volunteers}
              eSourceRecords={eSourceRecords}
              eConsentRecords={eConsentRecords}
              visitReminders={scopedVisitReminders}
              selectedTrialId={selectedTrialId}
              activeSubTab={subjectsSubTab}
              onChangeSubTab={setSubjectsSubTab}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onOpenCreate={() => setCreateDrawerOpen(true)}
              onToast={showToast}
            />
          )}

          {activeModule === 'finance' && (
            <FinanceView
              workspaceId={workspace.id}
              actor={auditActor}
              userRole={member.role}
              trials={trials}
              sites={sites}
              subjects={subjects}
              visits={scopedVisits}
              studyBudgets={studyBudgets}
              participantStipends={participantStipends}
              selectedTrialId={selectedTrialId}
              activeSubTab={financeSubTab}
              onChangeSubTab={setFinanceSubTab}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onOpenCreate={() => setCreateDrawerOpen(true)}
              onToast={showToast}
            />
          )}

          {activeModule === 'safety' && (
            <SafetyView
              workspaceId={workspace.id}
              uid={user.uid}
              actor={auditActor}
              userRole={member.role}
              trials={trials}
              subjects={subjects}
              adverseEvents={adverseEvents}
              deviations={deviations}
              selectedTrialId={selectedTrialId}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onOpenCreate={() => setCreateDrawerOpen(true)}
              onToast={showToast}
            />
          )}

          {activeModule === 'regulatory' && (
            <RegulatoryView
              workspaceId={workspace.id}
              uid={user.uid}
              actor={auditActor}
              userRole={member.role}
              trials={trials}
              regulatoryDocs={regulatoryDocs}
              monitoringReports={monitoringReports}
              selectedTrialId={selectedTrialId}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onOpenCreate={() => setCreateDrawerOpen(true)}
              onToast={showToast}
            />
          )}

          {activeModule === 'compliance' && (
            <ComplianceView
              workspaceId={workspace.id}
              workspaceName={workspace.name}
              uid={user.uid}
              actor={auditActor}
              userRole={member.role}
              privateInfo={privateInfo}
              onPrivateInfoUpdated={(attestedIso, version) => {
                setPrivateInfo((prev) =>
                  prev
                    ? { ...prev, privacyAttestedAt: attestedIso, privacyPolicyVersion: version }
                    : prev
                );
                showToast('success', 'Confidentiality attestation recorded.');
              }}
              privacyPolicy={privacyPolicy}
              trials={trials}
              sites={sites}
              subjects={subjects}
              visits={scopedVisits}
              visitReminders={scopedVisitReminders}
              eConsentRecords={eConsentRecords}
              volunteers={volunteers}
              auditLogs={auditLogs}
              delegationEntries={delegationEntries}
              selectedTrialId={selectedTrialId}
              activeSubTab={complianceSubTab}
              onChangeSubTab={setComplianceSubTab}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onOpenCreate={() => setCreateDrawerOpen(true)}
              onToast={showToast}
            />
          )}

          {activeModule === 'team' && (
            <TeamView
              workspace={workspace}
              currentMember={member}
              actor={auditActor}
              members={members}
              createOpen={createDrawerOpen}
              onCloseCreate={() => setCreateDrawerOpen(false)}
              onToast={showToast}
            />
          )}
        </WorkspaceShell>
      )}

      <ConfidentialityModal
        open={needsConfidentiality}
        uid={user.uid}
        workspaceId={workspace.id}
        workspaceName={workspace.name}
        actor={auditActor}
        onAttested={(attestedIso, version) => {
          setPrivateInfo((prev) =>
            prev ? { ...prev, privacyAttestedAt: attestedIso, privacyPolicyVersion: version } : prev
          );
          showToast('success', 'HIPAA & ICH-GCP confidentiality attestation recorded.');
        }}
        onSignOut={handleSignOut}
        onError={(msg) => showToast('error', msg)}
      />

      <SessionLockOverlay
        idleTimeoutMinutes={privacyPolicy?.idleTimeoutMinutes ?? 15}
        userEmail={user.email || ''}
        displayName={auditActor.displayName}
        workspaceId={workspace.id}
        actor={auditActor}
        manualLockSignal={manualLockSignal}
        locked={sessionLocked}
        onLockStateChange={setSessionLocked}
        onSignOut={handleSignOut}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </PrivacyProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CtmsApplication />
    </ErrorBoundary>
  );
}
