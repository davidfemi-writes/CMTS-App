import React, { useMemo, useState } from 'react';
import { Lock, Plus, Search, Sparkles } from 'lucide-react';
import {
  AuditActor,
  createParticipantStipend,
  createStudyBudget,
  updateParticipantStipend,
  updateStudyBudget,
} from '../lib/ctmsService';
import { downloadCsv, downloadJson, downloadMultiSectionCsv } from '../lib/csvExport';
import { seedEClinProOperationsSample } from '../lib/seedSamplePortfolio';
import {
  BudgetCategory,
  BudgetStatus,
  ClinicalSite,
  MemberRole,
  ParticipantStipend,
  SCHEMA_LIMITS,
  StipendMethod,
  StipendStatus,
  StudyBudget,
  Subject,
  SubjectVisit,
  Trial,
} from '../types/ctms';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';
import { StatusText } from './StatusText';

interface FinanceViewProps {
  workspaceId: string;
  actor: AuditActor;
  userRole: MemberRole;
  trials: Trial[];
  sites: ClinicalSite[];
  subjects: Subject[];
  visits: SubjectVisit[];
  studyBudgets: StudyBudget[];
  participantStipends: ParticipantStipend[];
  selectedTrialId: string;
  activeSubTab: 'budgets' | 'stipends';
  onChangeSubTab: (tab: 'budgets' | 'stipends') => void;
  createOpen: boolean;
  onCloseCreate: () => void;
  onOpenCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const BUDGET_CATEGORIES: BudgetCategory[] = [
  'Site Startup',
  'Per-Patient Visit',
  'IRB Fee',
  'Pass-Through',
  'Closeout',
];
const BUDGET_STATUSES: BudgetStatus[] = ['Draft', 'Submitted', 'Approved', 'Paid'];

const STIPEND_METHODS: StipendMethod[] = [
  'Virtual Prepaid Card',
  'Direct Stipend',
  'Travel Reimbursement',
];
const STIPEND_STATUSES: StipendStatus[] = ['Pending', 'Approved', 'Disbursed', 'Voided'];

function formatUsd(val: number): string {
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  workspaceId,
  actor,
  userRole,
  trials,
  sites,
  subjects,
  visits,
  studyBudgets,
  participantStipends,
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

  const [searchQuery, setSearchQuery] = useState('');
  const [budgetFilter, setBudgetFilter] = useState<'ALL' | BudgetStatus>('ALL');
  const [stipendFilter, setStipendFilter] = useState<'ALL' | StipendStatus>('ALL');
  const [submitting, setSubmitting] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);

  // Create budget state
  const [bTrialId, setBTrialId] = useState('');
  const [bSiteId, setBSiteId] = useState('');
  const [bMilestone, setBMilestone] = useState('');
  const [bCategory, setBCategory] = useState<BudgetCategory>('Per-Patient Visit');
  const [bAllocated, setBAllocated] = useState('15000');
  const [bInvoiced, setBInvoiced] = useState('0');
  const [bPaid, setBPaid] = useState('0');
  const [bDueDate, setBDueDate] = useState(() => todayIso);
  const [bStatus, setBStatus] = useState<BudgetStatus>('Draft');

  // Edit budget state
  const [editingBudget, setEditingBudget] = useState<StudyBudget | null>(null);
  const [editBMilestone, setEditBMilestone] = useState('');
  const [editBCategory, setEditBCategory] = useState<BudgetCategory>('Per-Patient Visit');
  const [editBAllocated, setEditBAllocated] = useState('0');
  const [editBInvoiced, setEditBInvoiced] = useState('0');
  const [editBPaid, setEditBPaid] = useState('0');
  const [editBDueDate, setEditBDueDate] = useState('');
  const [editBStatus, setEditBStatus] = useState<BudgetStatus>('Draft');

  // Create stipend state
  const [sTrialId, setSTrialId] = useState('');
  const [sSubjectId, setSSubjectId] = useState('');
  const [sVisitCode, setSVisitCode] = useState('V1-SCR');
  const [sAmount, setSAmount] = useState('125');
  const [sMethod, setSMethod] = useState<StipendMethod>('Virtual Prepaid Card');
  const [sScheduledDate, setSScheduledDate] = useState(() => todayIso);
  const [sDisbursedDate, setSDisbursedDate] = useState('');
  const [sStatus, setSStatus] = useState<StipendStatus>('Pending');
  const [sNotes, setSNotes] = useState('');

  // Edit stipend state
  const [editingStipend, setEditingStipend] = useState<ParticipantStipend | null>(null);
  const [editSAmount, setEditSAmount] = useState('0');
  const [editSMethod, setEditSMethod] = useState<StipendMethod>('Virtual Prepaid Card');
  const [editSScheduledDate, setEditSScheduledDate] = useState('');
  const [editSDisbursedDate, setEditSDisbursedDate] = useState('');
  const [editSStatus, setEditSStatus] = useState<StipendStatus>('Pending');
  const [editSNotes, setEditSNotes] = useState('');

  const trialById = useMemo(() => {
    const map = new Map<string, Trial>();
    for (const t of trials) map.set(t.id, t);
    return map;
  }, [trials]);

  const effectiveBTrialId =
    bTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');

  const availableBudgetSites = useMemo(
    () => sites.filter((s) => s.trialId === effectiveBTrialId),
    [sites, effectiveBTrialId]
  );

  const effectiveBSiteId = useMemo(() => {
    if (bSiteId && availableBudgetSites.some((s) => s.id === bSiteId)) return bSiteId;
    return availableBudgetSites[0]?.id || '';
  }, [bSiteId, availableBudgetSites]);

  const effectiveSTrialId =
    sTrialId || (selectedTrialId !== 'ALL' ? selectedTrialId : trials[0]?.id || '');

  const availableStipendSubjects = useMemo(
    () => subjects.filter((sub) => sub.trialId === effectiveSTrialId),
    [subjects, effectiveSTrialId]
  );

  const effectiveSSubjectId = useMemo(() => {
    if (sSubjectId && availableStipendSubjects.some((sub) => sub.id === sSubjectId)) {
      return sSubjectId;
    }
    return availableStipendSubjects[0]?.id || '';
  }, [sSubjectId, availableStipendSubjects]);

  const visitsForSelectedSubject = useMemo(
    () => visits.filter((v) => v.subjectId === effectiveSSubjectId),
    [visits, effectiveSSubjectId]
  );

  const filteredBudgets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return studyBudgets
      .filter((b) => {
        if (selectedTrialId !== 'ALL' && b.trialId !== selectedTrialId) return false;
        if (budgetFilter !== 'ALL' && b.status !== budgetFilter) return false;
        if (!q) return true;
        const protocol = trialById.get(b.trialId)?.protocolCode || '';
        return (
          b.milestoneName.toLowerCase().includes(q) ||
          b.siteNumber.toLowerCase().includes(q) ||
          b.category.toLowerCase().includes(q) ||
          protocol.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [studyBudgets, selectedTrialId, budgetFilter, searchQuery, trialById]);

  const filteredStipends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return participantStipends
      .filter((s) => {
        if (selectedTrialId !== 'ALL' && s.trialId !== selectedTrialId) return false;
        if (stipendFilter !== 'ALL' && s.status !== stipendFilter) return false;
        if (!q) return true;
        const protocol = trialById.get(s.trialId)?.protocolCode || '';
        return (
          s.subjectCode.toLowerCase().includes(q) ||
          s.siteNumber.toLowerCase().includes(q) ||
          s.visitCode.toLowerCase().includes(q) ||
          s.method.toLowerCase().includes(q) ||
          protocol.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
  }, [participantStipends, selectedTrialId, stipendFilter, searchQuery, trialById]);

  const metrics = useMemo(() => {
    const scopedBudgets = studyBudgets.filter(
      (b) => selectedTrialId === 'ALL' || b.trialId === selectedTrialId
    );
    const scopedStipends = participantStipends.filter(
      (s) => selectedTrialId === 'ALL' || s.trialId === selectedTrialId
    );
    const totalAllocated = scopedBudgets.reduce((acc, b) => acc + b.allocatedAmount, 0);
    const totalInvoiced = scopedBudgets.reduce((acc, b) => acc + b.invoicedAmount, 0);
    const totalPaid = scopedBudgets.reduce((acc, b) => acc + b.paidAmount, 0);
    const totalDisbursed = scopedStipends
      .filter((s) => s.status === 'Disbursed')
      .reduce((acc, s) => acc + s.amount, 0);
    return { totalAllocated, totalInvoiced, totalPaid, totalDisbursed };
  }, [studyBudgets, participantStipends, selectedTrialId]);

  const handleLoadSamples = async () => {
    setSeedingSample(true);
    try {
      await seedEClinProOperationsSample(workspaceId, actor, trials, sites, subjects);
      onToast('success', 'Sample study budgets and ePay stipend records loaded.');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to load sample records.');
    } finally {
      setSeedingSample(false);
    }
  };

  const handleCreateBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSite = sites.find((s) => s.id === effectiveBSiteId);
    if (!effectiveBTrialId || !targetSite) {
      onToast('error', 'Select a valid protocol and clinical site.');
      return;
    }
    if (bStatus === 'Paid' && !isSponsorLead) {
      onToast('error', 'Only a Sponsor Lead can record Paid budget milestones.');
      return;
    }
    setSubmitting(true);
    try {
      await createStudyBudget(workspaceId, actor, {
        trialId: effectiveBTrialId,
        siteId: targetSite.id,
        siteNumber: targetSite.siteNumber,
        milestoneName: bMilestone,
        category: bCategory,
        allocatedAmount: Number(bAllocated) || 0,
        invoicedAmount: Number(bInvoiced) || 0,
        paidAmount: Number(bPaid) || 0,
        dueDate: bDueDate,
        status: bStatus,
      });
      onToast('success', `Budget milestone added for ${targetSite.siteNumber}.`);
      setBMilestone('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to add budget milestone.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditBudget = (budget: StudyBudget) => {
    setEditingBudget(budget);
    setEditBMilestone(budget.milestoneName);
    setEditBCategory(budget.category);
    setEditBAllocated(String(budget.allocatedAmount));
    setEditBInvoiced(String(budget.invoicedAmount));
    setEditBPaid(String(budget.paidAmount));
    setEditBDueDate(budget.dueDate);
    setEditBStatus(budget.status);
  };

  const handleEditBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBudget) return;
    if ((editingBudget.status === 'Paid' || editBStatus === 'Paid') && !isSponsorLead) {
      onToast('error', 'Only a Sponsor Lead can transition or edit Paid milestones.');
      return;
    }
    setSubmitting(true);
    try {
      await updateStudyBudget(workspaceId, editingBudget.id, actor, {
        milestoneName: editBMilestone,
        category: editBCategory,
        allocatedAmount: Number(editBAllocated) || 0,
        invoicedAmount: Number(editBInvoiced) || 0,
        paidAmount: Number(editBPaid) || 0,
        dueDate: editBDueDate,
        status: editBStatus,
      });
      onToast('success', 'Budget milestone updated.');
      setEditingBudget(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update budget.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateStipend = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSub = subjects.find((s) => s.id === effectiveSSubjectId);
    if (!effectiveSTrialId || !targetSub) {
      onToast('error', 'Select an enrolled or screened subject before issuing a stipend.');
      return;
    }
    if ((sStatus === 'Disbursed' || sStatus === 'Voided') && !isSponsorLead) {
      onToast('error', 'Only a Sponsor Lead can mark stipends Disbursed or Voided.');
      return;
    }
    setSubmitting(true);
    try {
      await createParticipantStipend(workspaceId, actor, {
        trialId: effectiveSTrialId,
        subjectId: targetSub.id,
        subjectCode: targetSub.subjectCode,
        siteNumber: targetSub.siteNumber,
        visitCode: sVisitCode,
        amount: Number(sAmount) || 0,
        method: sMethod,
        scheduledDate: sScheduledDate,
        disbursedDate: sStatus === 'Disbursed' ? sDisbursedDate || todayIso : sDisbursedDate,
        status: sStatus,
        notes: sNotes,
      });
      onToast('success', `Participant stipend queued for ${targetSub.subjectCode}.`);
      setSNotes('');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to issue stipend.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditStipend = (stipend: ParticipantStipend) => {
    setEditingStipend(stipend);
    setEditSAmount(String(stipend.amount));
    setEditSMethod(stipend.method);
    setEditSScheduledDate(stipend.scheduledDate);
    setEditSDisbursedDate(stipend.disbursedDate);
    setEditSStatus(stipend.status);
    setEditSNotes(stipend.notes);
  };

  const handleEditStipend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStipend) return;
    const lockedOld = editingStipend.status === 'Disbursed' || editingStipend.status === 'Voided';
    const lockedNew = editSStatus === 'Disbursed' || editSStatus === 'Voided';
    if ((lockedOld || lockedNew) && !isSponsorLead) {
      onToast('error', 'Only a Sponsor Lead can disburse, void, or edit settled ePay stipends.');
      return;
    }
    setSubmitting(true);
    try {
      await updateParticipantStipend(
        workspaceId,
        editingStipend.id,
        editingStipend.subjectCode,
        actor,
        {
          amount: Number(editSAmount) || 0,
          method: editSMethod,
          scheduledDate: editSScheduledDate,
          disbursedDate:
            editSStatus === 'Disbursed'
              ? editSDisbursedDate || todayIso
              : editSDisbursedDate,
          status: editSStatus,
          notes: editSNotes,
        }
      );
      onToast('success', `Stipend updated for ${editingStipend.subjectCode}.`);
      setEditingStipend(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update stipend.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    if (activeSubTab === 'budgets') {
      downloadCsv(
        'meridian-site-budgets.csv',
        ['Protocol', 'Site', 'Milestone', 'Category', 'Allocated', 'Invoiced', 'Paid', 'Due Date', 'Status'],
        filteredBudgets.map((b) => [
          trialById.get(b.trialId)?.protocolCode || '—',
          b.siteNumber,
          b.milestoneName,
          b.category,
          b.allocatedAmount,
          b.invoicedAmount,
          b.paidAmount,
          b.dueDate,
          b.status,
        ])
      );
      onToast('success', `Exported ${filteredBudgets.length} budget milestones to CSV.`);
    } else {
      downloadCsv(
        'meridian-participant-stipends.csv',
        ['Protocol', 'Subject', 'Site', 'Visit', 'Amount', 'Method', 'Scheduled Date', 'Disbursed Date', 'Status', 'Notes'],
        filteredStipends.map((s) => [
          trialById.get(s.trialId)?.protocolCode || '—',
          s.subjectCode,
          s.siteNumber,
          s.visitCode,
          s.amount,
          s.method,
          s.scheduledDate,
          s.disbursedDate || '',
          s.status,
          s.notes,
        ])
      );
      onToast('success', `Exported ${filteredStipends.length} participant stipends to CSV.`);
    }
  };

  const handleExportJson = () => {
    if (activeSubTab === 'budgets') {
      downloadJson('meridian-site-budgets.json', filteredBudgets);
      onToast('success', `Exported ${filteredBudgets.length} budget milestones to JSON.`);
    } else {
      downloadJson('meridian-participant-stipends.json', filteredStipends);
      onToast('success', `Exported ${filteredStipends.length} participant stipends to JSON.`);
    }
  };

  const handleExportDossier = () => {
    downloadMultiSectionCsv('meridian-finance-dossier.csv', [
      {
        title: 'Site Budgets & Milestones',
        headers: ['Protocol', 'Site', 'Milestone', 'Category', 'Allocated', 'Invoiced', 'Paid', 'Due Date', 'Status'],
        rows: filteredBudgets.map((b) => [
          trialById.get(b.trialId)?.protocolCode || '—',
          b.siteNumber,
          b.milestoneName,
          b.category,
          b.allocatedAmount,
          b.invoicedAmount,
          b.paidAmount,
          b.dueDate,
          b.status,
        ]),
      },
      {
        title: 'Participant ePay Stipends',
        headers: ['Protocol', 'Subject', 'Site', 'Visit', 'Amount', 'Method', 'Scheduled Date', 'Disbursed Date', 'Status'],
        rows: filteredStipends.map((s) => [
          trialById.get(s.trialId)?.protocolCode || '—',
          s.subjectCode,
          s.siteNumber,
          s.visitCode,
          s.amount,
          s.method,
          s.scheduledDate,
          s.disbursedDate || '',
          s.status,
        ]),
      },
    ]);
    onToast('success', 'Exported combined financial dossier (CSV).');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Study Budgeting &amp; Participant ePay
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Site milestone invoicing, budget allocations, and participant visit stipends with Sponsor Lead payout controls.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {studyBudgets.length === 0 &&
            participantStipends.length === 0 &&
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
          <ExportMenu
            moduleName="Budget & ePay"
            onExportCsv={handleExportCsv}
            onExportJson={handleExportJson}
            onExportFullBundle={handleExportDossier}
            fullBundleLabel="Financial Dossier (CSV)"
            disabled={
              activeSubTab === 'budgets'
                ? filteredBudgets.length === 0
                : filteredStipends.length === 0
            }
          />
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{activeSubTab === 'budgets' ? 'Add Milestone' : 'Issue Stipend'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Allocated Site Budget</p>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
            {formatUsd(metrics.totalAllocated)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Invoiced Milestones</p>
          <p className="font-mono-tabular text-2xl font-bold text-blue-700 mt-1">
            {formatUsd(metrics.totalInvoiced)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Paid to Sites</p>
          <p className="font-mono-tabular text-2xl font-bold text-emerald-700 mt-1">
            {formatUsd(metrics.totalPaid)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Stipends Disbursed</p>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
            {formatUsd(metrics.totalDisbursed)}
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => {
            onCloseCreate();
            setSearchQuery('');
            onChangeSubTab('budgets');
          }}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'budgets'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Site Budgets &amp; Invoices ({studyBudgets.length})
        </button>
        <button
          type="button"
          onClick={() => {
            onCloseCreate();
            setSearchQuery('');
            onChangeSubTab('stipends');
          }}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'stipends'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Participant Stipends ({participantStipends.length})
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeSubTab === 'budgets'
                ? 'Search milestone, site number, category, or protocol...'
                : 'Search subject code, site, visit, or payment method...'
            }
            className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30"
          />
        </div>

        {activeSubTab === 'budgets' ? (
          <select
            aria-label="Filter budget status"
            value={budgetFilter}
            onChange={(e) => setBudgetFilter(e.target.value as 'ALL' | BudgetStatus)}
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
          >
            <option value="ALL">All Budget Statuses ({studyBudgets.length})</option>
            {BUDGET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label="Filter stipend status"
            value={stipendFilter}
            onChange={(e) => setStipendFilter(e.target.value as 'ALL' | StipendStatus)}
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
          >
            <option value="ALL">All Stipend Statuses ({participantStipends.length})</option>
            {STIPEND_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Tables */}
      {activeSubTab === 'budgets' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredBudgets.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">No site budget milestones found</p>
              <p className="text-xs text-slate-500 mt-1">
                Add a milestone allocation or adjust your filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70">
                    <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Milestone
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Protocol / Site
                    </th>
                    <th className="py-3 px-4 text-right text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Allocated
                    </th>
                    <th className="py-3 px-4 text-right text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Invoiced
                    </th>
                    <th className="py-3 px-4 text-right text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Paid
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Due Date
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
                  {filteredBudgets.map((b) => {
                    const protocol = trialById.get(b.trialId)?.protocolCode || '—';
                    return (
                      <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{b.milestoneName}</p>
                          <p className="text-xs text-slate-500">{b.category}</p>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                          {protocol} · {b.siteNumber}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-900">
                          {formatUsd(b.allocatedAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-700">
                          {formatUsd(b.invoicedAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-xs font-medium text-emerald-700">
                          {formatUsd(b.paidAmount)}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                          {b.dueDate}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText value={b.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openEditBudget(b)}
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
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredStipends.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">No participant stipends recorded</p>
              <p className="text-xs text-slate-500 mt-1">
                Issue an ePay stipend linked to a subject visit or adjust filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70">
                    <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Subject / Site
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Visit
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Method
                    </th>
                    <th className="py-3 px-4 text-right text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Amount
                    </th>
                    <th className="py-3 px-4 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Scheduled / Disbursed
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
                  {filteredStipends.map((s) => {
                    const protocol = trialById.get(s.trialId)?.protocolCode || '—';
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-mono-tabular font-medium text-slate-900">
                            {s.subjectCode}
                          </p>
                          <p className="font-mono-tabular text-xs text-slate-500">
                            {protocol} · {s.siteNumber}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700">
                          {s.visitCode}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">{s.method}</td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-xs font-semibold text-slate-900">
                          {formatUsd(s.amount)}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                          {s.scheduledDate}
                          {s.disbursedDate ? ` → ${s.disbursedDate}` : ''}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText value={s.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openEditStipend(s)}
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
      )}

      {/* Create Budget Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'budgets'}
        onClose={onCloseCreate}
        title="Add Site Budget Milestone"
        subtitle="Site Budgeting & Milestone Invoicing"
      >
        <form onSubmit={handleCreateBudget} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                value={effectiveBTrialId}
                onChange={(e) => {
                  setBTrialId(e.target.value);
                  setBSiteId('');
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Site</label>
              <select
                value={effectiveBSiteId}
                onChange={(e) => setBSiteId(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {availableBudgetSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.siteNumber} · {s.institutionName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Milestone Name</label>
            <input
              type="text"
              value={bMilestone}
              onChange={(e) => setBMilestone(e.target.value)}
              maxLength={SCHEMA_LIMITS.MILESTONE_MAX}
              required
              placeholder="e.g., Q1 Per-Patient Visit Bundle (10 Subjects)"
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={bCategory}
                onChange={(e) => setBCategory(e.target.value as BudgetCategory)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {BUDGET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                value={bDueDate}
                onChange={(e) => setBDueDate(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Allocated ($)</label>
              <input
                type="number"
                min={0}
                max={10000000}
                step="0.01"
                value={bAllocated}
                onChange={(e) => setBAllocated(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Invoiced ($)</label>
              <input
                type="number"
                min={0}
                max={10000000}
                step="0.01"
                value={bInvoiced}
                onChange={(e) => setBInvoiced(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Paid ($)</label>
              <input
                type="number"
                min={0}
                max={10000000}
                step="0.01"
                value={bPaid}
                onChange={(e) => setBPaid(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
            <select
              value={bStatus}
              onChange={(e) => setBStatus(e.target.value as BudgetStatus)}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
            >
              {BUDGET_STATUSES.map((s) => (
                <option key={s} value={s} disabled={s === 'Paid' && !isSponsorLead}>
                  {s}
                  {s === 'Paid' && !isSponsorLead ? ' (Sponsor Lead only)' : ''}
                </option>
              ))}
            </select>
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
              {submitting ? 'Saving...' : 'Save Milestone'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit Budget Drawer */}
      <SlideOverDrawer
        open={Boolean(editingBudget)}
        onClose={() => setEditingBudget(null)}
        title="Manage Budget Milestone"
        subtitle={
          editingBudget
            ? `${trialById.get(editingBudget.trialId)?.protocolCode || ''} · ${editingBudget.siteNumber}`
            : ''
        }
      >
        {editingBudget && (
          <form onSubmit={handleEditBudget} className="space-y-4">
            {editingBudget.status === 'Paid' && !isSponsorLead && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2 text-xs text-amber-800">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This milestone is settled as Paid. Only a Sponsor Lead can modify finalized site payouts.
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Milestone Name</label>
              <input
                type="text"
                value={editBMilestone}
                onChange={(e) => setEditBMilestone(e.target.value)}
                maxLength={SCHEMA_LIMITS.MILESTONE_MAX}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={editBCategory}
                  onChange={(e) => setEditBCategory(e.target.value as BudgetCategory)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {BUDGET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={editBDueDate}
                  onChange={(e) => setEditBDueDate(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Allocated ($)</label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="0.01"
                  value={editBAllocated}
                  onChange={(e) => setEditBAllocated(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Invoiced ($)</label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="0.01"
                  value={editBInvoiced}
                  onChange={(e) => setEditBInvoiced(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Paid ($)</label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="0.01"
                  value={editBPaid}
                  onChange={(e) => setEditBPaid(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={editBStatus}
                onChange={(e) => setEditBStatus(e.target.value as BudgetStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {BUDGET_STATUSES.map((s) => (
                  <option key={s} value={s} disabled={s === 'Paid' && !isSponsorLead}>
                    {s}
                    {s === 'Paid' && !isSponsorLead ? ' (Sponsor Lead only)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingBudget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || (editingBudget.status === 'Paid' && !isSponsorLead)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Updating...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>

      {/* Issue Stipend Drawer */}
      <SlideOverDrawer
        open={createOpen && activeSubTab === 'stipends'}
        onClose={onCloseCreate}
        title="Issue Participant Stipend (ePay)"
        subtitle="Visit Reimbursement & Prepaid Stipend Ledger"
      >
        <form onSubmit={handleCreateStipend} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Protocol</label>
              <select
                value={effectiveSTrialId}
                onChange={(e) => {
                  setSTrialId(e.target.value);
                  setSSubjectId('');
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <select
                value={effectiveSSubjectId}
                onChange={(e) => setSSubjectId(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              >
                {availableStipendSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.subjectCode} ({sub.siteNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Visit Code</label>
              <input
                type="text"
                list="stipend-visit-codes"
                value={sVisitCode}
                onChange={(e) => setSVisitCode(e.target.value.toUpperCase())}
                maxLength={SCHEMA_LIMITS.VISIT_CODE_MAX}
                required
                placeholder="V1-SCR"
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
              <datalist id="stipend-visit-codes">
                {visitsForSelectedSubject.map((v) => (
                  <option key={v.id} value={v.visitCode}>
                    {v.visitName} ({v.scheduledDate})
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount ($)</label>
              <input
                type="number"
                min={0}
                max={50000}
                step="0.01"
                value={sAmount}
                onChange={(e) => setSAmount(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
              <select
                value={sMethod}
                onChange={(e) => setSMethod(e.target.value as StipendMethod)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {STIPEND_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={sStatus}
                onChange={(e) => setSStatus(e.target.value as StipendStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {STIPEND_STATUSES.map((st) => (
                  <option
                    key={st}
                    value={st}
                    disabled={(st === 'Disbursed' || st === 'Voided') && !isSponsorLead}
                  >
                    {st}
                    {(st === 'Disbursed' || st === 'Voided') && !isSponsorLead
                      ? ' (Sponsor Lead only)'
                      : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Scheduled Date</label>
              <input
                type="date"
                value={sScheduledDate}
                onChange={(e) => setSScheduledDate(e.target.value)}
                required
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Disbursed Date (Optional)
              </label>
              <input
                type="date"
                value={sDisbursedDate}
                onChange={(e) => setSDisbursedDate(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reimbursement Notes</label>
            <textarea
              rows={3}
              value={sNotes}
              onChange={(e) => setSNotes(e.target.value)}
              maxLength={SCHEMA_LIMITS.VISIT_NOTES_MAX}
              placeholder="Visit verification or travel receipt details..."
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
              {submitting ? 'Submitting...' : 'Queue Stipend'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Edit Stipend Drawer */}
      <SlideOverDrawer
        open={Boolean(editingStipend)}
        onClose={() => setEditingStipend(null)}
        title="Manage Participant Stipend"
        subtitle={
          editingStipend
            ? `${editingStipend.subjectCode} · ${editingStipend.visitCode} (${editingStipend.siteNumber})`
            : ''
        }
      >
        {editingStipend && (
          <form onSubmit={handleEditStipend} className="space-y-4">
            {(editingStipend.status === 'Disbursed' || editingStipend.status === 'Voided') &&
              !isSponsorLead && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2 text-xs text-amber-800">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    This stipend is {editingStipend.status}. Only a Sponsor Lead can modify settled or voided ePay entries.
                  </span>
                </div>
              )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Amount ($)</label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  step="0.01"
                  value={editSAmount}
                  onChange={(e) => setEditSAmount(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
                <select
                  value={editSMethod}
                  onChange={(e) => setEditSMethod(e.target.value as StipendMethod)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {STIPEND_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Scheduled Date</label>
                <input
                  type="date"
                  value={editSScheduledDate}
                  onChange={(e) => setEditSScheduledDate(e.target.value)}
                  required
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Disbursed Date</label>
                <input
                  type="date"
                  value={editSDisbursedDate}
                  onChange={(e) => setEditSDisbursedDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={editSStatus}
                onChange={(e) => setEditSStatus(e.target.value as StipendStatus)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
              >
                {STIPEND_STATUSES.map((st) => (
                  <option
                    key={st}
                    value={st}
                    disabled={(st === 'Disbursed' || st === 'Voided') && !isSponsorLead}
                  >
                    {st}
                    {(st === 'Disbursed' || st === 'Voided') && !isSponsorLead
                      ? ' (Sponsor Lead only)'
                      : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <textarea
                rows={3}
                value={editSNotes}
                onChange={(e) => setEditSNotes(e.target.value)}
                maxLength={SCHEMA_LIMITS.VISIT_NOTES_MAX}
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingStipend(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  ((editingStipend.status === 'Disbursed' || editingStipend.status === 'Voided') &&
                    !isSponsorLead)
                }
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Updating...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>
    </div>
  );
};
