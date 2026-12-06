import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  AuditActor,
  createStudyTask,
  PreVisitChecklistTaskInput,
  scheduleMonitoringVisitWithChecklist,
  updateStudyTask,
} from '../lib/ctmsService';
import { downloadCsv, downloadJson } from '../lib/csvExport';
import { seedEClinProOperationsSample } from '../lib/seedSamplePortfolio';
import {
  ClinicalSite,
  MonitoringReport,
  MonitorVisitType,
  ProtocolDeviation,
  RegulatoryDoc,
  SCHEMA_LIMITS,
  SiteAudit,
  StudyTask,
  Subject,
  SubjectVisit,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  Trial,
} from '../types/ctms';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';
import { StatusText } from './StatusText';

export type CalendarSubTab = 'calendar' | 'tasks' | 'planner';

interface CalendarTasksViewProps {
  workspaceId: string;
  actor: AuditActor;
  trials: Trial[];
  sites: ClinicalSite[];
  subjects: Subject[];
  visits: SubjectVisit[];
  siteAudits: SiteAudit[];
  monitoringReports: MonitoringReport[];
  studyTasks: StudyTask[];
  deviations: ProtocolDeviation[];
  regulatoryDocs: RegulatoryDoc[];
  selectedTrialId: string;
  activeSubTab: CalendarSubTab;
  onChangeSubTab: (tab: CalendarSubTab) => void;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

type EventKind = 'visit' | 'task' | 'audit' | 'mvr';

interface CalendarEventItem {
  id: string;
  kind: EventKind;
  date: string;
  title: string;
  subtitle: string;
  protocolCode: string;
  status: string;
  taskRef?: StudyTask;
}

const TASK_CATEGORIES: TaskCategory[] = [
  'Visit Prep',
  'Regulatory',
  'Data Query',
  'Monitoring',
  'Finance',
  'General',
];
const TASK_PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High', 'Urgent'];
const TASK_STATUSES: TaskStatus[] = ['Open', 'In Progress', 'Completed'];
const MONITOR_VISIT_TYPES: { value: MonitorVisitType; label: string }[] = [
  { value: 'SQV', label: 'SQV · Site Qualification' },
  { value: 'SIV', label: 'SIV · Site Initiation' },
  { value: 'IMV', label: 'IMV · Interim Monitoring' },
  { value: 'COV', label: 'COV · Close-Out Visit' },
];

type ChecklistSourceKind = 'deviation' | 'regulatory' | 'audit' | 'baseline' | 'custom';

interface PlannedChecklistItem {
  key: string;
  included: boolean;
  sourceKind: ChecklistSourceKind;
  sourceLabel: string;
  title: string;
  category: TaskCategory;
  assigneeName: string;
  dueDate: string;
  priority: TaskPriority;
  notes: string;
}

const SOURCE_KIND_LABELS: Record<ChecklistSourceKind, string> = {
  deviation: 'Protocol Deviation Trigger',
  regulatory: 'Regulatory Requirement Trigger',
  audit: 'Open QA Audit Trigger',
  baseline: 'GCP Visit Baseline',
  custom: 'Custom Manager Item',
};

const KIND_LABELS: Record<EventKind, string> = {
  visit: 'Subject Visits',
  task: 'Study Tasks',
  audit: 'Site Audits',
  mvr: 'Monitoring Visits',
};

const KIND_DOT_STYLES: Record<EventKind, string> = {
  visit: 'bg-blue-600',
  task: 'bg-amber-600',
  audit: 'bg-purple-600',
  mvr: 'bg-emerald-600',
};

const KIND_TAG_STYLES: Record<EventKind, string> = {
  visit: 'text-blue-700 bg-blue-50 border-blue-200',
  task: 'text-amber-700 bg-amber-50 border-amber-200',
  audit: 'text-purple-700 bg-purple-50 border-purple-200',
  mvr: 'text-emerald-700 bg-emerald-50 border-emerald-200',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function stepYearMonth(yearMonth: string, delta: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return dt.toISOString().slice(0, 7);
}

function shiftIsoDate(dateStr: string, deltaDays: number): string {
  if (!SCHEMA_LIMITS.DATE_REGEX.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function computePreVisitDueDate(visitDate: string, daysBefore: number, todayIso: string): string {
  const target = shiftIsoDate(visitDate, -daysBefore);
  if (visitDate >= todayIso && target < todayIso) return todayIso;
  return target;
}

export const CalendarTasksView: React.FC<CalendarTasksViewProps> = ({
  workspaceId,
  actor,
  trials,
  sites,
  subjects,
  visits,
  siteAudits,
  monitoringReports,
  studyTasks,
  deviations,
  regulatoryDocs,
  selectedTrialId,
  activeSubTab,
  onChangeSubTab,
  createOpen,
  onCloseCreate,
  onOpenCreate,
  onToast,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [currentMonth, setCurrentMonth] = useState(() => todayIso.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(() => todayIso);
  const [enabledKinds, setEnabledKinds] = useState<Record<EventKind, boolean>>({
    visit: true,
    task: true,
    audit: true,
    mvr: true,
  });

  const [taskScope, setTaskScope] = useState<'all' | 'mine'>('all');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaskStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);

  // Create task form
  const [trialId, setTrialId] = useState('');
  const [siteNumber, setSiteNumber] = useState('ALL');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Visit Prep');
  const [assigneeName, setAssigneeName] = useState(() => actor.displayName || '');
  const [dueDate, setDueDate] = useState(() => todayIso);
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [status, setStatus] = useState<TaskStatus>('Open');
  const [notes, setNotes] = useState('');

  // Edit task form
  const [editingTask, setEditingTask] = useState<StudyTask | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<TaskCategory>('Visit Prep');
  const [editAssignee, setEditAssignee] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('Medium');
  const [editStatus, setEditStatus] = useState<TaskStatus>('Open');
  const [editNotes, setEditNotes] = useState('');

  // Site-Visit Planner state
  const [plannerTrialId, setPlannerTrialId] = useState('');
  const [plannerSiteNumber, setPlannerSiteNumber] = useState('');
  const [plannerVisitType, setPlannerVisitType] = useState<MonitorVisitType>('IMV');
  const [plannerVisitDate, setPlannerVisitDate] = useState(() => shiftIsoDate(todayIso, 7));
  const [plannerCraName, setPlannerCraName] = useState(() => actor.displayName || '');
  const [plannerSummary, setPlannerSummary] = useState('');
  const [summaryEditedManually, setSummaryEditedManually] = useState(false);
  const [checklistDraft, setChecklistDraft] = useState<PlannedChecklistItem[]>([]);
  const [schedulingVisit, setSchedulingVisit] = useState(false);

  // Custom item adder in planner
  const [customItemTitle, setCustomItemTitle] = useState('');
  const [customItemCategory, setCustomItemCategory] = useState<TaskCategory>('Visit Prep');
  const [customItemPriority, setCustomItemPriority] = useState<TaskPriority>('Medium');
  const [customItemDueDate, setCustomItemDueDate] = useState(() => shiftIsoDate(todayIso, 5));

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

  const effectivePlannerTrialId = useMemo(() => {
    if (plannerTrialId && trials.some((t) => t.id === plannerTrialId)) return plannerTrialId;
    if (selectedTrialId !== 'ALL' && trials.some((t) => t.id === selectedTrialId)) {
      return selectedTrialId;
    }
    return trials[0]?.id || '';
  }, [plannerTrialId, trials, selectedTrialId]);

  const plannerSitesForTrial = useMemo(
    () => sites.filter((s) => !effectivePlannerTrialId || s.trialId === effectivePlannerTrialId),
    [sites, effectivePlannerTrialId]
  );

  const effectivePlannerSite = useMemo(() => {
    const matched = plannerSitesForTrial.find((s) => s.siteNumber === plannerSiteNumber);
    return matched || plannerSitesForTrial[0] || null;
  }, [plannerSitesForTrial, plannerSiteNumber]);

  const effectivePlannerSiteNumber = effectivePlannerSite?.siteNumber || '';

  const siteOpenDeviations = useMemo(
    () =>
      deviations.filter(
        (d) =>
          d.trialId === effectivePlannerTrialId &&
          d.siteNumber === effectivePlannerSiteNumber &&
          d.status !== 'Closed'
      ),
    [deviations, effectivePlannerTrialId, effectivePlannerSiteNumber]
  );

  const sitePendingRegDocs = useMemo(() => {
    const renewalCutoff = shiftIsoDate(plannerVisitDate, 30);
    return regulatoryDocs.filter((doc) => {
      if (doc.trialId !== effectivePlannerTrialId) return false;
      if (doc.siteNumber !== effectivePlannerSiteNumber && doc.siteNumber !== 'ALL') return false;
      const isPendingStatus = doc.status !== 'Approved';
      const isExpiringSoon = Boolean(doc.expirationDate && doc.expirationDate <= renewalCutoff);
      return isPendingStatus || isExpiringSoon;
    });
  }, [regulatoryDocs, effectivePlannerTrialId, effectivePlannerSiteNumber, plannerVisitDate]);

  const siteOpenAudits = useMemo(
    () =>
      siteAudits.filter(
        (a) =>
          a.trialId === effectivePlannerTrialId &&
          a.siteNumber === effectivePlannerSiteNumber &&
          a.status !== 'Closed'
      ),
    [siteAudits, effectivePlannerTrialId, effectivePlannerSiteNumber]
  );

  const buildChecklistItems = useMemo(() => {
    return (): PlannedChecklistItem[] => {
      if (!effectivePlannerTrialId || !effectivePlannerSiteNumber) return [];
      const assignee = (plannerCraName || actor.displayName || 'Clinical Staff').trim();
      const items: PlannedChecklistItem[] = [];

      // 1. Open Protocol Deviations
      for (const dev of siteOpenDeviations) {
        const priorityVal: TaskPriority =
          dev.severity === 'Critical' ? 'Urgent' : dev.severity === 'Major' ? 'High' : 'Medium';
        items.push({
          key: `dev-${dev.id}`,
          included: true,
          sourceKind: 'deviation',
          sourceLabel: `Open ${dev.severity} Deviation · ${dev.status} · Detected ${dev.detectedDate}`,
          title: `Verify CAPA & source docs for ${dev.category} deviation (${dev.subjectCode})`,
          category: dev.category === 'Informed Consent' ? 'Regulatory' : 'Data Query',
          assigneeName: assignee,
          dueDate: computePreVisitDueDate(plannerVisitDate, 2, todayIso),
          priority: priorityVal,
          notes: `[Site-Visit Planner ${plannerVisitType} ${plannerVisitDate}] Subject ${dev.subjectCode} (${dev.severity}). CAPA: ${dev.capaNotes}`,
        });
      }

      // 2. Site IRB Status Check
      if (effectivePlannerSite && effectivePlannerSite.irbStatus !== 'Approved') {
        items.push({
          key: `irb-${effectivePlannerSite.id}`,
          included: true,
          sourceKind: 'regulatory',
          sourceLabel: `Site IRB Status: ${effectivePlannerSite.irbStatus}`,
          title: `Confirm IRB approval packet for ${effectivePlannerSiteNumber} (currently ${effectivePlannerSite.irbStatus})`,
          category: 'Regulatory',
          assigneeName: assignee,
          dueDate: computePreVisitDueDate(plannerVisitDate, 5, todayIso),
          priority: effectivePlannerSite.irbStatus === 'Expired' ? 'Urgent' : 'High',
          notes: `[Site-Visit Planner ${plannerVisitType} ${plannerVisitDate}] Site IRB status is ${effectivePlannerSite.irbStatus}. Resolve prior to monitoring arrival.`,
        });
      }

      // 3. Pending or Expiring Regulatory Requirements
      for (const doc of sitePendingRegDocs) {
        const isExpiredOrImminent =
          doc.status === 'Expiring' ||
          Boolean(doc.expirationDate && doc.expirationDate <= plannerVisitDate);
        items.push({
          key: `reg-${doc.id}`,
          included: true,
          sourceKind: 'regulatory',
          sourceLabel: `Regulatory ${doc.status}${doc.expirationDate ? ` · Exp ${doc.expirationDate}` : ''}`,
          title: `Resolve ${doc.category}: ${doc.title} (v${doc.version})`,
          category: 'Regulatory',
          assigneeName: assignee,
          dueDate: computePreVisitDueDate(plannerVisitDate, 3, todayIso),
          priority: isExpiredOrImminent ? 'Urgent' : 'High',
          notes: `[Site-Visit Planner ${plannerVisitType} ${plannerVisitDate}] Filing ${doc.status} for ${doc.siteNumber}${doc.expirationDate ? ` (expires ${doc.expirationDate})` : ''}. Collect updated signed copy.`,
        });
      }

      // 4. Open QA Site Audits
      for (const aud of siteOpenAudits) {
        items.push({
          key: `aud-${aud.id}`,
          included: true,
          sourceKind: 'audit',
          sourceLabel: `Open QA Audit · ${aud.status} · ${aud.findingsCount} finding(s)`,
          title: `Follow up ${aud.auditType} QA audit remediation (${aud.findingsCount} open findings)`,
          category: 'Monitoring',
          assigneeName: assignee,
          dueDate: computePreVisitDueDate(plannerVisitDate, 2, todayIso),
          priority: aud.findingsCount > 0 ? 'High' : 'Medium',
          notes: `[Site-Visit Planner ${plannerVisitType} ${plannerVisitDate}] Audit (${aud.auditDate}, Lead: ${aud.leadAuditor}). CAPA: ${aud.capaSummary || 'Verify remediation evidence.'}`,
        });
      }

      // 5. Visit-Type Baseline GCP Readiness Items
      const baselineTemplates: Record<
        MonitorVisitType,
        { title: string; category: TaskCategory; daysBefore: number; priority: TaskPriority; notes: string }[]
      > = {
        SQV: [
          {
            title: `Confirm PI availability, facility tour & pharmacy/lab equipment calibration for ${effectivePlannerSiteNumber}`,
            category: 'Visit Prep',
            daysBefore: 5,
            priority: 'Medium',
            notes: `Pre-SQV readiness check for ${effectivePlannerSiteNumber}.`,
          },
          {
            title: `Collect site feasibility metrics, PI CV/medical license & IRB submission packet`,
            category: 'Regulatory',
            daysBefore: 3,
            priority: 'Medium',
            notes: `Pre-SQV regulatory qualification dossier review.`,
          },
        ],
        SIV: [
          {
            title: `Finalize Delegation of Authority (DOA) log, GCP certificates & PI sign-off at ${effectivePlannerSiteNumber}`,
            category: 'Regulatory',
            daysBefore: 3,
            priority: 'High',
            notes: `Ensure all delegated site personnel have signed DOA duties prior to enrollment.`,
          },
          {
            title: `Verify IP shipment receipt, temperature excursion logs & SIV protocol training deck`,
            category: 'Monitoring',
            daysBefore: 2,
            priority: 'High',
            notes: `Confirm study drug accountability and site initiation readiness.`,
          },
        ],
        IMV: [
          {
            title: `Confirm IMV agenda, EDC query backlog & eSource chart availability with ${effectivePlannerSiteNumber} coordinator`,
            category: 'Visit Prep',
            daysBefore: 5,
            priority: 'Medium',
            notes: `Send pre-visit confirmation letter and targeted SDV subject list.`,
          },
          {
            title: `Prepare SDV scope for enrolled subjects, eConsent versions & AE/SAE source reconciliation`,
            category: 'Monitoring',
            daysBefore: 2,
            priority: 'High',
            notes: `Review 100% ICF verification and critical data point SDV scope.`,
          },
        ],
        COV: [
          {
            title: `Reconcile final IP accountability, return/destruction certificates & temperature logs at ${effectivePlannerSiteNumber}`,
            category: 'Monitoring',
            daysBefore: 5,
            priority: 'High',
            notes: `Confirm zero unverified investigational product discrepancies before close-out.`,
          },
          {
            title: `Verify all EDC queries closed, DOA end dates completed & final eTMF archival packet ready`,
            category: 'Data Query',
            daysBefore: 3,
            priority: 'High',
            notes: `Close-out database lock and regulatory archive readiness check.`,
          },
        ],
      };

      baselineTemplates[plannerVisitType].forEach((tpl, idx) => {
        items.push({
          key: `base-${plannerVisitType}-${idx}`,
          included: true,
          sourceKind: 'baseline',
          sourceLabel: `Standard ${plannerVisitType} Readiness`,
          title: tpl.title,
          category: tpl.category,
          assigneeName: assignee,
          dueDate: computePreVisitDueDate(plannerVisitDate, tpl.daysBefore, todayIso),
          priority: tpl.priority,
          notes: `[Site-Visit Planner ${plannerVisitType} ${plannerVisitDate}] ${tpl.notes}`,
        });
      });

      return items;
    };
  }, [
    effectivePlannerTrialId,
    effectivePlannerSiteNumber,
    effectivePlannerSite,
    plannerVisitType,
    plannerVisitDate,
    plannerCraName,
    actor.displayName,
    siteOpenDeviations,
    sitePendingRegDocs,
    siteOpenAudits,
    todayIso,
  ]);

  const autoDefaultSummary = useMemo(() => {
    if (!effectivePlannerSiteNumber) return '';
    const regAlerts =
      sitePendingRegDocs.length +
      (effectivePlannerSite && effectivePlannerSite.irbStatus !== 'Approved' ? 1 : 0);
    return `Scheduled ${plannerVisitType} monitoring visit at ${effectivePlannerSiteNumber} (${effectivePlannerSite?.institutionName || 'Site'}). Pre-visit scope covers ${siteOpenDeviations.length} open protocol deviation(s), ${regAlerts} pending/expiring regulatory item(s), and ${siteOpenAudits.length} open QA audit(s).`;
  }, [
    effectivePlannerSiteNumber,
    effectivePlannerSite,
    plannerVisitType,
    siteOpenDeviations.length,
    sitePendingRegDocs.length,
    siteOpenAudits.length,
  ]);

  useEffect(() => {
    setChecklistDraft((prev) => {
      const customItems = prev.filter((item) => item.sourceKind === 'custom');
      return [...buildChecklistItems(), ...customItems];
    });
  }, [buildChecklistItems]);

  useEffect(() => {
    if (!summaryEditedManually) {
      setPlannerSummary(autoDefaultSummary);
    }
  }, [autoDefaultSummary, summaryEditedManually]);

  const calendarEvents = useMemo<CalendarEventItem[]>(() => {
    const items: CalendarEventItem[] = [];

    if (enabledKinds.visit) {
      for (const v of visits) {
        if (selectedTrialId !== 'ALL' && v.trialId !== selectedTrialId) continue;
        items.push({
          id: `visit-${v.id}`,
          kind: 'visit',
          date: v.scheduledDate,
          title: `${v.subjectCode} · ${v.visitName}`,
          subtitle: `Visit ${v.visitCode}`,
          protocolCode: trialById.get(v.trialId)?.protocolCode || '—',
          status: v.windowStatus,
        });
      }
    }

    if (enabledKinds.task) {
      for (const t of studyTasks) {
        if (selectedTrialId !== 'ALL' && t.trialId !== selectedTrialId) continue;
        items.push({
          id: `task-${t.id}`,
          kind: 'task',
          date: t.dueDate,
          title: t.title,
          subtitle: `${t.siteNumber} · ${t.assigneeName}`,
          protocolCode: trialById.get(t.trialId)?.protocolCode || '—',
          status: t.status,
          taskRef: t,
        });
      }
    }

    if (enabledKinds.audit) {
      for (const a of siteAudits) {
        if (selectedTrialId !== 'ALL' && a.trialId !== selectedTrialId) continue;
        items.push({
          id: `audit-${a.id}`,
          kind: 'audit',
          date: a.auditDate,
          title: `${a.auditType} Audit (${a.siteNumber})`,
          subtitle: `Auditor: ${a.leadAuditor}`,
          protocolCode: trialById.get(a.trialId)?.protocolCode || '—',
          status: a.status,
        });
      }
    }

    if (enabledKinds.mvr) {
      for (const m of monitoringReports) {
        if (selectedTrialId !== 'ALL' && m.trialId !== selectedTrialId) continue;
        items.push({
          id: `mvr-${m.id}`,
          kind: 'mvr',
          date: m.visitDate,
          title: `${m.visitType} Monitoring Visit (${m.siteNumber})`,
          subtitle: `CRA: ${m.craName}`,
          protocolCode: trialById.get(m.trialId)?.protocolCode || '—',
          status: m.status,
        });
      }
    }

    return items.sort((a, b) => a.date.localeCompare(b.date));
  }, [enabledKinds, visits, studyTasks, siteAudits, monitoringReports, selectedTrialId, trialById]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of calendarEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [calendarEvents]);

  const calendarDays = useMemo(() => {
    const [year, month] = currentMonth.split('-').map(Number);
    const firstDay = new Date(Date.UTC(year, month - 1, 1));
    const startWeekday = firstDay.getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

    const cells: { dateStr: string; dayNum: number; inCurrentMonth: boolean }[] = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      const dt = new Date(Date.UTC(year, month - 1, -i));
      cells.push({
        dateStr: dt.toISOString().slice(0, 10),
        dayNum: dt.getUTCDate(),
        inCurrentMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(Date.UTC(year, month - 1, d));
      cells.push({
        dateStr: dt.toISOString().slice(0, 10),
        dayNum: d,
        inCurrentMonth: true,
      });
    }
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const fill = 7 - remainder;
      for (let i = 1; i <= fill; i++) {
        const dt = new Date(Date.UTC(year, month, i));
        cells.push({
          dateStr: dt.toISOString().slice(0, 10),
          dayNum: dt.getUTCDate(),
          inCurrentMonth: false,
        });
      }
    }
    return cells;
  }, [currentMonth]);

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDate) ?? [],
    [eventsByDate, selectedDate]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const actorLower = (actor.displayName || '').trim().toLowerCase();
    return studyTasks
      .filter((t) => {
        if (selectedTrialId !== 'ALL' && t.trialId !== selectedTrialId) return false;
        if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
        if (taskScope === 'mine') {
          const matchesName =
            actorLower.length > 0 && t.assigneeName.toLowerCase().includes(actorLower);
          if (!matchesName && t.createdBy !== actor.uid) return false;
        }
        if (!q) return true;
        const protocol = trialById.get(t.trialId)?.protocolCode || '';
        return (
          t.title.toLowerCase().includes(q) ||
          t.assigneeName.toLowerCase().includes(q) ||
          t.siteNumber.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          protocol.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [studyTasks, selectedTrialId, statusFilter, taskScope, searchQuery, actor, trialById]);

  const openTaskCount = useMemo(
    () =>
      studyTasks.filter(
        (t) =>
          (selectedTrialId === 'ALL' || t.trialId === selectedTrialId) && t.status !== 'Completed'
      ).length,
    [studyTasks, selectedTrialId]
  );

  const urgentTaskCount = useMemo(
    () =>
      studyTasks.filter(
        (t) =>
          (selectedTrialId === 'ALL' || t.trialId === selectedTrialId) &&
          t.status !== 'Completed' &&
          (t.priority === 'Urgent' || t.priority === 'High')
      ).length,
    [studyTasks, selectedTrialId]
  );

  const monthEventCount = useMemo(
    () => calendarEvents.filter((ev) => ev.date.startsWith(currentMonth)).length,
    [calendarEvents, currentMonth]
  );

  const openEditTask = (task: StudyTask) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditCategory(task.category);
    setEditAssignee(task.assigneeName);
    setEditDueDate(task.dueDate);
    setEditPriority(task.priority);
    setEditStatus(task.status);
    setEditNotes(task.notes);
  };

  const handleOpenCreateForDate = (targetDate: string) => {
    setDueDate(targetDate);
    onOpenCreate();
  };

  const handleJumpToPlanner = (targetDate?: string) => {
    if (targetDate && SCHEMA_LIMITS.DATE_REGEX.test(targetDate)) {
      setPlannerVisitDate(targetDate);
      setCustomItemDueDate(computePreVisitDueDate(targetDate, 3, todayIso));
    }
    onChangeSubTab('planner');
  };

  const handleToggleChecklistItem = (key: string) => {
    setChecklistDraft((prev) =>
      prev.map((item) => (item.key === key ? { ...item, included: !item.included } : item))
    );
  };

  const handleUpdateChecklistItem = (
    key: string,
    patch: Partial<Pick<PlannedChecklistItem, 'title' | 'priority' | 'dueDate' | 'assigneeName' | 'category'>>
  ) => {
    setChecklistDraft((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  };

  const handleAddCustomChecklistItem = () => {
    const clean = customItemTitle.trim();
    if (clean.length < 2) {
      onToast('error', 'Enter a checklist task title (at least 2 characters).');
      return;
    }
    const newItem: PlannedChecklistItem = {
      key: `custom-${Date.now()}`,
      included: true,
      sourceKind: 'custom',
      sourceLabel: 'Custom Manager Item',
      title: clean,
      category: customItemCategory,
      assigneeName: (plannerCraName || actor.displayName || 'Clinical Staff').trim(),
      dueDate: SCHEMA_LIMITS.DATE_REGEX.test(customItemDueDate)
        ? customItemDueDate
        : computePreVisitDueDate(plannerVisitDate, 3, todayIso),
      priority: customItemPriority,
      notes: `[Site-Visit Planner ${plannerVisitType} ${plannerVisitDate}] Custom pre-visit action item.`,
    };
    setChecklistDraft((prev) => [...prev, newItem]);
    setCustomItemTitle('');
  };

  const handleSchedulePlannedVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectivePlannerTrialId || !effectivePlannerSiteNumber) {
      onToast('error', 'Select a clinical protocol and site before scheduling a monitoring visit.');
      return;
    }
    const selectedItems: PreVisitChecklistTaskInput[] = checklistDraft
      .filter((item) => item.included)
      .map((item) => ({
        title: item.title,
        category: item.category,
        assigneeName: item.assigneeName || plannerCraName || actor.displayName || 'Clinical Staff',
        dueDate: item.dueDate,
        priority: item.priority,
        notes: item.notes,
      }));

    setSchedulingVisit(true);
    try {
      const { taskIds } = await scheduleMonitoringVisitWithChecklist(workspaceId, actor, {
        trialId: effectivePlannerTrialId,
        siteNumber: effectivePlannerSiteNumber,
        visitType: plannerVisitType,
        craName: plannerCraName || actor.displayName || 'CRA Monitor',
        visitDate: plannerVisitDate,
        summary: plannerSummary || autoDefaultSummary,
        checklistTasks: selectedItems,
      });
      setCurrentMonth(plannerVisitDate.slice(0, 7));
      setSelectedDate(plannerVisitDate);
      setSummaryEditedManually(false);
      onToast(
        'success',
        `Scheduled ${plannerVisitType} visit at ${effectivePlannerSiteNumber} and created ${taskIds.length} pre-visit checklist task(s).`
      );
    } catch (error) {
      onToast(
        'error',
        error instanceof Error ? error.message : 'Unable to schedule monitoring visit.'
      );
    } finally {
      setSchedulingVisit(false);
    }
  };

  const upcomingScheduledVisits = useMemo(() => {
    return monitoringReports
      .filter((m) => {
        if (selectedTrialId !== 'ALL' && m.trialId !== selectedTrialId) return false;
        return m.status === 'Scheduled' || m.status === 'Draft';
      })
      .sort((a, b) => a.visitDate.localeCompare(b.visitDate));
  }, [monitoringReports, selectedTrialId]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveTrialId) {
      onToast('error', 'Create a clinical protocol before assigning study tasks.');
      return;
    }
    setSubmitting(true);
    try {
      await createStudyTask(workspaceId, actor, {
        trialId: effectiveTrialId,
        siteNumber: siteNumber || 'ALL',
        title,
        category,
        assigneeName: assigneeName || actor.displayName || 'Clinical Staff',
        dueDate,
        priority,
        status,
        notes,
      });
      onToast('success', 'Operational task scheduled and logged to audit trail.');
      setTitle('');
      setNotes('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to create task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    setSubmitting(true);
    try {
      await updateStudyTask(workspaceId, editingTask.id, actor, {
        title: editTitle,
        category: editCategory,
        assigneeName: editAssignee,
        dueDate: editDueDate,
        priority: editPriority,
        status: editStatus,
        notes: editNotes,
      });
      onToast('success', 'Task updated.');
      setEditingTask(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickComplete = async (task: StudyTask) => {
    setSubmitting(true);
    try {
      await updateStudyTask(workspaceId, task.id, actor, {
        title: task.title,
        category: task.category,
        assigneeName: task.assigneeName,
        dueDate: task.dueDate,
        priority: task.priority,
        status: 'Completed',
        notes: task.notes,
      });
      onToast('success', `Marked "${task.title}" completed.`);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to complete task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadSamples = async () => {
    setSeedingSample(true);
    try {
      await seedEClinProOperationsSample(workspaceId, actor, trials, sites, subjects);
      onToast('success', 'Sample operational tasks and eClinPro records loaded.');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to load sample records.');
    } finally {
      setSeedingSample(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'meridian-study-tasks.csv',
      ['Protocol', 'Site', 'Title', 'Category', 'Assignee', 'Due Date', 'Priority', 'Status', 'Notes'],
      filteredTasks.map((t) => [
        trialById.get(t.trialId)?.protocolCode || '—',
        t.siteNumber,
        t.title,
        t.category,
        t.assigneeName,
        t.dueDate,
        t.priority,
        t.status,
        t.notes,
      ])
    );
    onToast('success', `Exported ${filteredTasks.length} operational tasks to CSV.`);
  };

  const handleExportJson = () => {
    downloadJson(
      'meridian-study-tasks.json',
      filteredTasks.map((t) => ({
        protocolCode: trialById.get(t.trialId)?.protocolCode || null,
        siteNumber: t.siteNumber,
        title: t.title,
        category: t.category,
        assigneeName: t.assigneeName,
        dueDate: t.dueDate,
        priority: t.priority,
        status: t.status,
        notes: t.notes,
      }))
    );
    onToast('success', `Exported ${filteredTasks.length} operational tasks to JSON.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Study Calendar &amp; Operational Tasks
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Unified clinical schedule spanning subject visits, QA site audits, CRA monitoring, and team task assignments.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {studyTasks.length === 0 && trials.length > 0 && sites.length > 0 && (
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
            moduleName="Calendar & Tasks"
            onExportCsv={handleExportCsv}
            onExportJson={handleExportJson}
            disabled={filteredTasks.length === 0}
          />
          <button
            type="button"
            onClick={() => handleJumpToPlanner(selectedDate || todayIso)}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Plan Site Visit</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenCreateForDate(selectedDate || todayIso)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Sub-tabs & KPI summary */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeSubTab('calendar')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === 'calendar'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Study Calendar ({monthEventCount})
          </button>
          <button
            type="button"
            onClick={() => onChangeSubTab('tasks')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === 'tasks'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Operational Tasks ({studyTasks.length})
          </button>
          <button
            type="button"
            onClick={() => onChangeSubTab('planner')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === 'planner'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Site-Visit Planner ({upcomingScheduledVisits.length})
          </button>
        </div>

        <div className="flex items-center gap-6 text-xs text-slate-600">
          <span>
            Open Tasks:{' '}
            <strong className="font-mono-tabular text-slate-900">{openTaskCount}</strong>
          </span>
          <span>
            High / Urgent:{' '}
            <strong className="font-mono-tabular text-amber-700">{urgentTaskCount}</strong>
          </span>
          <span>
            Events This Month:{' '}
            <strong className="font-mono-tabular text-slate-900">{monthEventCount}</strong>
          </span>
        </div>
      </div>

      {activeSubTab === 'calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Calendar Grid */}
          <section className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentMonth((m) => stepYearMonth(m, -1))}
                  aria-label="Previous month"
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="text-sm font-semibold text-slate-900 min-w-[140px] text-center">
                  {formatMonthLabel(currentMonth)}
                </h2>
                <button
                  type="button"
                  onClick={() => setCurrentMonth((m) => stepYearMonth(m, 1))}
                  aria-label="Next month"
                  className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentMonth(todayIso.slice(0, 7));
                    setSelectedDate(todayIso);
                  }}
                  className="ml-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap"
                >
                  Today
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(Object.keys(KIND_LABELS) as EventKind[]).map((kind) => {
                  const active = enabledKinds[kind];
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() =>
                        setEnabledKinds((prev) => ({ ...prev, [kind]: !prev[kind] }))
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-900 border-slate-300'
                          : 'bg-slate-50 text-slate-400 border-slate-200'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          active ? KIND_DOT_STYLES[kind] : 'bg-slate-300'
                        }`}
                      />
                      <span>{KIND_LABELS[kind]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="px-2 py-2 text-[11px] font-semibold text-slate-500 text-center"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {calendarDays.map((cell) => {
                const dayEvents = eventsByDate.get(cell.dateStr) ?? [];
                const isSelected = cell.dateStr === selectedDate;
                const isToday = cell.dateStr === todayIso;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr)}
                    className={`min-h-[88px] p-2 text-left align-top transition-colors flex flex-col justify-between ${
                      cell.inCurrentMonth ? 'bg-white' : 'bg-slate-50/60'
                    } ${
                      isSelected
                        ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/30'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`font-mono-tabular text-xs font-medium inline-flex items-center justify-center w-6 h-6 rounded ${
                          isToday
                            ? 'bg-blue-700 text-white'
                            : cell.inCurrentMonth
                            ? 'text-slate-900'
                            : 'text-slate-400'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="font-mono-tabular text-[11px] text-slate-500">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 space-y-1 w-full">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center gap-1 text-[11px] text-slate-700 truncate"
                        >
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${KIND_DOT_STYLES[ev.kind]}`} />
                          <span className="truncate">{ev.title}</span>
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <p className="text-[10px] font-mono-tabular text-slate-500 pl-2.5">
                          +{dayEvents.length - 2} more
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Agenda Panel */}
          <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  Selected Date Agenda
                </p>
                <h3 className="font-mono-tabular text-base font-semibold text-slate-900 mt-0.5">
                  {selectedDate}
                </h3>
              </div>
                <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleJumpToPlanner(selectedDate)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                >
                  Plan Visit
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCreateForDate(selectedDate)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Task</span>
                </button>
              </div>
            </div>

            {selectedDayEvents.length === 0 ? (
              <div className="py-10 text-center">
                <CalendarIcon className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-900">No scheduled events</p>
                <p className="text-xs text-slate-500 mt-1">
                  Select a highlighted date, plan a monitoring visit, or schedule a task for {selectedDate}.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedDayEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 border border-slate-200 rounded-md hover:border-slate-300 transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-medium border rounded ${KIND_TAG_STYLES[ev.kind]}`}
                      >
                        {KIND_LABELS[ev.kind]}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500">
                        {ev.protocolCode}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900 leading-snug">{ev.title}</p>
                    <p className="text-xs text-slate-600">{ev.subtitle}</p>
                    <div className="flex items-center justify-between pt-1">
                      <StatusText value={ev.status} />
                      {ev.taskRef && (
                        <button
                          type="button"
                          onClick={() => openEditTask(ev.taskRef!)}
                          className="text-xs font-medium text-blue-700 hover:underline"
                        >
                          Manage Task
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {activeSubTab === 'tasks' && (
        /* Operational Tasks Tab */
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search task, assignee, site, or protocol..."
                  className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
                />
              </div>
              <div className="inline-flex bg-slate-100 p-1 rounded-md">
                <button
                  type="button"
                  onClick={() => setTaskScope('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    taskScope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  All Team Tasks
                </button>
                <button
                  type="button"
                  onClick={() => setTaskScope('mine')}
                  className={`px-2.5 py-1 text-xs font-medium rounded ${
                    taskScope === 'mine' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  My Tasks
                </button>
              </div>
            </div>

            <select
              aria-label="Filter tasks by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TaskStatus)}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
            >
              <option value="ALL">All Statuses ({studyTasks.length})</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {filteredTasks.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-900">No operational tasks found</p>
                <p className="text-xs text-slate-500 mt-1">
                  Create a new study task or adjust your filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70">
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Task
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Protocol / Site
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Category
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Assignee
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Due Date
                      </th>
                      <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Priority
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
                    {filteredTasks.map((task) => {
                      const protocol = trialById.get(task.trialId)?.protocolCode || '—';
                      return (
                        <tr key={task.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{task.title}</p>
                            {task.notes && (
                              <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                                {task.notes}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                            {protocol} · {task.siteNumber}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                            {task.category}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-800">{task.assigneeName}</td>
                          <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                            {task.dueDate}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText value={task.priority} />
                          </td>
                          <td className="py-3 px-4">
                            <StatusText value={task.status} />
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {task.status !== 'Completed' && (
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleQuickComplete(task)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Complete</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditTask(task)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
                              >
                                Manage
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
          </div>
        </div>
      )}

      {activeSubTab === 'planner' && (
        <div className="space-y-6">
          {/* Site Readiness Signal Strip */}
          <section
            aria-label="Site pre-visit risk signals"
            className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
          >
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">Open Protocol Deviations</p>
              <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
                {siteOpenDeviations.length}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                {siteOpenDeviations.filter((d) => d.severity === 'Critical' || d.severity === 'Major').length} Major / Critical
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">Pending / Expiring Reg Docs</p>
              <p className="font-mono-tabular text-2xl font-bold text-amber-700 mt-1">
                {sitePendingRegDocs.length + (effectivePlannerSite && effectivePlannerSite.irbStatus !== 'Approved' ? 1 : 0)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                IRB Status: <span className="font-medium text-slate-800">{effectivePlannerSite?.irbStatus || '—'}</span>
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">Open QA Site Audits</p>
              <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
                {siteOpenAudits.length}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                {siteOpenAudits.reduce((acc, a) => acc + a.findingsCount, 0)} open audit finding(s)
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-500">Checklist Items Selected</p>
              <p className="font-mono-tabular text-2xl font-bold text-blue-700 mt-1">
                {checklistDraft.filter((i) => i.included).length}{' '}
                <span className="text-sm font-normal text-slate-500">/ {checklistDraft.length}</span>
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-generated into Operational Tasks
              </p>
            </div>
          </section>

          {trials.length === 0 || sites.length === 0 ? (
            <section className="bg-white border border-slate-200 rounded-lg p-10 text-center">
              <p className="text-sm font-medium text-slate-900">
                Clinical trials and active sites are required before planning monitoring visits
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Add a study protocol and at least one investigative site to generate pre-visit checklists.
              </p>
            </section>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left Column: Visit Schedule Configuration & Detected Triggers */}
              <div className="xl:col-span-5 space-y-6">
                <form
                  onSubmit={handleSchedulePlannedVisit}
                  className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
                >
                  <div className="border-b border-slate-100 pb-3">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Monitoring Visit Schedule Parameters
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Select the target protocol, site, and visit type to compile site-specific pre-visit actions.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Clinical Protocol
                      </label>
                      <select
                        value={effectivePlannerTrialId}
                        onChange={(e) => {
                          setPlannerTrialId(e.target.value);
                          setPlannerSiteNumber('');
                          setSummaryEditedManually(false);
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
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Investigative Site
                      </label>
                      <select
                        value={effectivePlannerSiteNumber}
                        onChange={(e) => {
                          setPlannerSiteNumber(e.target.value);
                          setSummaryEditedManually(false);
                        }}
                        required
                        className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                      >
                        {plannerSitesForTrial.length === 0 ? (
                          <option value="">No sites in protocol</option>
                        ) : (
                          plannerSitesForTrial.map((s) => (
                            <option key={s.id} value={s.siteNumber}>
                              {s.siteNumber} · {s.institutionName}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Monitoring Visit Type
                      </label>
                      <select
                        value={plannerVisitType}
                        onChange={(e) => {
                          setPlannerVisitType(e.target.value as MonitorVisitType);
                          setSummaryEditedManually(false);
                        }}
                        className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                      >
                        {MONITOR_VISIT_TYPES.map((vt) => (
                          <option key={vt.value} value={vt.value}>
                            {vt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Planned Visit Date
                      </label>
                      <input
                        type="date"
                        value={plannerVisitDate}
                        onChange={(e) => setPlannerVisitDate(e.target.value)}
                        required
                        className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Assigned CRA / Lead Monitor
                    </label>
                    <input
                      type="text"
                      value={plannerCraName}
                      onChange={(e) => setPlannerCraName(e.target.value)}
                      maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                      required
                      placeholder="e.g., Elena Vance, CRA"
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Monitoring Visit Scope Summary
                      </label>
                      {summaryEditedManually && (
                        <button
                          type="button"
                          onClick={() => setSummaryEditedManually(false)}
                          className="text-[11px] font-medium text-blue-700 hover:underline"
                        >
                          Reset Auto Summary
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={3}
                      value={plannerSummary}
                      onChange={(e) => {
                        setPlannerSummary(e.target.value);
                        setSummaryEditedManually(true);
                      }}
                      maxLength={SCHEMA_LIMITS.MVR_SUMMARY_MAX}
                      required
                      className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">
                      Creates scheduled MVR +{' '}
                      <strong className="font-mono-tabular text-slate-800">
                        {checklistDraft.filter((i) => i.included).length}
                      </strong>{' '}
                      pre-visit task(s)
                    </span>
                    <button
                      type="submit"
                      disabled={schedulingVisit || !effectivePlannerSiteNumber}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {schedulingVisit
                        ? 'Scheduling Visit...'
                        : `Schedule Visit & Generate Tasks`}
                    </button>
                  </div>
                </form>

                {/* Detected Site Triggers Breakdown */}
                <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Detected Triggers for {effectivePlannerSiteNumber || 'Site'}
                    </h3>
                    <span className="text-xs font-mono-tabular text-slate-500">
                      {siteOpenDeviations.length +
                        sitePendingRegDocs.length +
                        siteOpenAudits.length +
                        (effectivePlannerSite && effectivePlannerSite.irbStatus !== 'Approved'
                          ? 1
                          : 0)}{' '}
                      active signal(s)
                    </span>
                  </div>

                  {siteOpenDeviations.length === 0 &&
                  sitePendingRegDocs.length === 0 &&
                  siteOpenAudits.length === 0 &&
                  (!effectivePlannerSite || effectivePlannerSite.irbStatus === 'Approved') ? (
                    <div className="py-4 text-xs text-slate-600 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        No open protocol deviations, pending regulatory filings, or open QA audits at{' '}
                        {effectivePlannerSiteNumber}. Baseline GCP monitoring items are queued.
                      </span>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 text-xs">
                      {effectivePlannerSite && effectivePlannerSite.irbStatus !== 'Approved' && (
                        <li className="py-2.5 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">
                              Site IRB Approval {effectivePlannerSite.irbStatus}
                            </p>
                            <p className="text-slate-500 mt-0.5">
                              {effectivePlannerSite.institutionName} · PI:{' '}
                              {effectivePlannerSite.principalInvestigator}
                            </p>
                          </div>
                        </li>
                      )}
                      {siteOpenDeviations.map((d) => (
                        <li key={d.id} className="py-2.5 flex items-start gap-2">
                          <AlertTriangle
                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                              d.severity === 'Critical' ? 'text-red-600' : 'text-amber-600'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">
                              {d.severity} {d.category} Deviation ·{' '}
                              <span className="font-mono-tabular">{d.subjectCode}</span>
                            </p>
                            <p className="text-slate-500 mt-0.5">
                              {d.status} · Detected {d.detectedDate} · {d.capaNotes}
                            </p>
                          </div>
                        </li>
                      ))}
                      {sitePendingRegDocs.map((doc) => (
                        <li key={doc.id} className="py-2.5 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">
                              {doc.category}: {doc.title} (v{doc.version})
                            </p>
                            <p className="text-slate-500 mt-0.5 font-mono-tabular">
                              {doc.status} · Site {doc.siteNumber}
                              {doc.expirationDate ? ` · Exp ${doc.expirationDate}` : ''}
                            </p>
                          </div>
                        </li>
                      ))}
                      {siteOpenAudits.map((aud) => (
                        <li key={aud.id} className="py-2.5 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">
                              {aud.auditType} QA Audit ({aud.status})
                            </p>
                            <p className="text-slate-500 mt-0.5">
                              {aud.findingsCount} finding(s) · Auditor: {aud.leadAuditor}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              {/* Right Column: Auto-Generated Interactive Pre-Visit Checklist */}
              <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Auto-Generated Pre-Visit Checklist
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Review, edit priorities or due dates, toggle inclusion, or add custom tasks before scheduling.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setChecklistDraft((prev) => prev.map((i) => ({ ...i, included: true })))
                      }
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setChecklistDraft((prev) =>
                          prev.map((i) => ({
                            ...i,
                            included: i.sourceKind !== 'baseline',
                          }))
                        )
                      }
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                    >
                      Triggers Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setChecklistDraft(buildChecklistItems())}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Regenerate</span>
                    </button>
                  </div>
                </div>

                {/* Inline Add Custom Checklist Item */}
                <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={customItemTitle}
                    onChange={(e) => setCustomItemTitle(e.target.value)}
                    maxLength={SCHEMA_LIMITS.TASK_TITLE_MAX}
                    placeholder="Add custom pre-visit checklist item..."
                    className="sm:col-span-5 h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  <select
                    aria-label="Custom item category"
                    value={customItemCategory}
                    onChange={(e) => setCustomItemCategory(e.target.value as TaskCategory)}
                    className="sm:col-span-2 h-8 px-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Custom item priority"
                    value={customItemPriority}
                    onChange={(e) => setCustomItemPriority(e.target.value as TaskPriority)}
                    className="sm:col-span-2 h-8 px-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    aria-label="Custom item due date"
                    value={customItemDueDate}
                    onChange={(e) => setCustomItemDueDate(e.target.value)}
                    className="sm:col-span-2 h-8 px-2 text-xs font-mono-tabular bg-white border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomChecklistItem}
                    className="sm:col-span-1 h-8 px-2.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                  >
                    Add
                  </button>
                </div>

                {checklistDraft.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    Select a protocol and site to generate pre-visit checklist items.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {checklistDraft.map((item) => (
                      <div
                        key={item.key}
                        className={`px-5 py-3.5 transition-colors ${
                          item.included ? 'bg-white' : 'bg-slate-50/70 opacity-60'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={item.included}
                            onChange={() => handleToggleChecklistItem(item.key)}
                            aria-label={`Include task ${item.title}`}
                            className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <div className="flex-1 min-w-0 space-y-2">
                            <input
                              type="text"
                              value={item.title}
                              onChange={(e) =>
                                handleUpdateChecklistItem(item.key, { title: e.target.value })
                              }
                              maxLength={SCHEMA_LIMITS.TASK_TITLE_MAX}
                              className="w-full text-xs font-semibold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-blue-600 focus:outline-none py-0.5"
                            />
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                              <span className="font-medium text-slate-700">
                                {SOURCE_KIND_LABELS[item.sourceKind]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{item.sourceLabel}</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-0.5">
                              <select
                                aria-label="Task category"
                                value={item.category}
                                onChange={(e) =>
                                  handleUpdateChecklistItem(item.key, {
                                    category: e.target.value as TaskCategory,
                                  })
                                }
                                className="h-7 px-2 text-xs bg-white border border-slate-200 rounded"
                              >
                                {TASK_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label="Task priority"
                                value={item.priority}
                                onChange={(e) =>
                                  handleUpdateChecklistItem(item.key, {
                                    priority: e.target.value as TaskPriority,
                                  })
                                }
                                className="h-7 px-2 text-xs bg-white border border-slate-200 rounded"
                              >
                                {TASK_PRIORITIES.map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="date"
                                aria-label="Task due date"
                                value={item.dueDate}
                                onChange={(e) =>
                                  handleUpdateChecklistItem(item.key, { dueDate: e.target.value })
                                }
                                className="h-7 px-2 text-xs font-mono-tabular bg-white border border-slate-200 rounded"
                              />
                              <input
                                type="text"
                                aria-label="Task assignee"
                                value={item.assigneeName}
                                onChange={(e) =>
                                  handleUpdateChecklistItem(item.key, {
                                    assigneeName: e.target.value,
                                  })
                                }
                                maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                                placeholder="Assignee"
                                className="h-7 px-2 text-xs bg-white border border-slate-200 rounded"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Scheduled Monitoring Visits & Checklist Readiness Tracker */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Scheduled &amp; Draft Monitoring Visits
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live pre-visit checklist completion progress across upcoming site monitoring visits.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500">
                {upcomingScheduledVisits.length} visit(s)
              </span>
            </div>

            {upcomingScheduledVisits.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No scheduled or draft monitoring visits in the current scope. Use the planner above to schedule one.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70">
                      <th className="py-2.5 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Protocol / Site
                      </th>
                      <th className="py-2.5 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Visit Type
                      </th>
                      <th className="py-2.5 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        CRA Monitor
                      </th>
                      <th className="py-2.5 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Visit Date
                      </th>
                      <th className="py-2.5 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Site Pre-Visit Tasks
                      </th>
                      <th className="py-2.5 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Status
                      </th>
                      <th className="py-2.5 px-4 text-right text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {upcomingScheduledVisits.map((mvr) => {
                      const protocol = trialById.get(mvr.trialId)?.protocolCode || '—';
                      const siteTasksForVisit = studyTasks.filter(
                        (t) => t.trialId === mvr.trialId && t.siteNumber === mvr.siteNumber
                      );
                      const completedSiteTasks = siteTasksForVisit.filter(
                        (t) => t.status === 'Completed'
                      ).length;
                      return (
                        <tr key={mvr.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                            {protocol} · {mvr.siteNumber}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-800 whitespace-nowrap">
                            {mvr.visitType}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{mvr.craName}</td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                            {mvr.visitDate}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                            {siteTasksForVisit.length === 0
                              ? 'None logged'
                              : `${completedSiteTasks} / ${siteTasksForVisit.length} completed`}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText value={mvr.status} />
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery(mvr.siteNumber);
                                onChangeSubTab('tasks');
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                            >
                              View Site Tasks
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
        </div>
      )}

      {/* Create Task Drawer */}
      <SlideOverDrawer
        open={createOpen}
        onClose={onCloseCreate}
        title="Schedule Operational Task"
        subtitle="Study Calendar & Task Assignment"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                value={effectiveTrialId}
                onChange={(e) => {
                  setTrialId(e.target.value);
                  setSiteNumber('ALL');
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Site Scope</label>
              <select
                value={siteNumber}
                onChange={(e) => setSiteNumber(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="ALL">ALL (Protocol-Wide)</option>
                {sitesForTrial.map((s) => (
                  <option key={s.id} value={s.siteNumber}>
                    {s.siteNumber} · {s.institutionName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Task Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={SCHEMA_LIMITS.TASK_TITLE_MAX}
              required
              placeholder="e.g., Verify IRB Amendment 3 upload and PI sign-off"
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {TASK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assignee Name</label>
              <input
                type="text"
                value={assigneeName}
                onChange={(e) => setAssigneeName(e.target.value)}
                maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Operational Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={SCHEMA_LIMITS.VISIT_NOTES_MAX}
              placeholder="Context, dependencies, or source document references..."
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md"
            />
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
              {submitting ? 'Saving...' : 'Schedule Task'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit Task Drawer */}
      <SlideOverDrawer
        open={Boolean(editingTask)}
        onClose={() => setEditingTask(null)}
        title="Manage Study Task"
        subtitle={editingTask ? `${trialById.get(editingTask.trialId)?.protocolCode || ''} · ${editingTask.siteNumber}` : ''}
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Task Title</label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              maxLength={SCHEMA_LIMITS.TASK_TITLE_MAX}
              required
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as TaskCategory)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {TASK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assignee</label>
              <input
                type="text"
                value={editAssignee}
                onChange={(e) => setEditAssignee(e.target.value)}
                maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as TaskStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              rows={3}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              maxLength={SCHEMA_LIMITS.VISIT_NOTES_MAX}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setEditingTask(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Updating...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
};
