import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardCheck,
  FileCheck2,
  FolderKanban,
  Lock,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { MemberRole, ModuleKey, ROLE_LABELS, Trial, Workspace, WorkspaceMember } from '../types/ctms';

interface WorkspaceShellProps {
  workspace: Workspace;
  member: WorkspaceMember;
  activeModule: ModuleKey;
  onSelectModule: (mod: ModuleKey) => void;
  perspective: MemberRole;
  onChangePerspective: (role: MemberRole) => void;
  trials: Trial[];
  selectedTrialId: string;
  onSelectTrialId: (trialId: string) => void;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
  onLockSession?: () => void;
  assignedSiteScope?: string;
  onSignOut: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { key: ModuleKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'portfolio', label: 'Portfolio & Studies', icon: FolderKanban },
  { key: 'enrollment', label: 'Enrollment Overview', icon: BarChart3 },
  { key: 'sites', label: 'Clinical Sites', icon: Building2 },
  { key: 'calendar', label: 'Calendar & Tasks', icon: CalendarDays },
  { key: 'subjects', label: 'Subjects & Visits', icon: Activity },
  { key: 'finance', label: 'Budget & ePay', icon: Wallet },
  { key: 'safety', label: 'Safety & Deviations', icon: ClipboardCheck },
  { key: 'regulatory', label: 'Regulatory & MVR', icon: FileCheck2 },
  { key: 'compliance', label: 'Compliance & DOA', icon: ShieldCheck },
  { key: 'team', label: 'Team & Roles', icon: Users },
];

const MODULE_TITLES: Record<ModuleKey, string> = {
  portfolio: 'Portfolio & Studies',
  enrollment: 'Enrollment Overview',
  sites: 'Clinical Sites',
  calendar: 'Calendar & Tasks',
  subjects: 'Subjects & Visits',
  finance: 'Budget & ePay',
  safety: 'Safety & Deviations',
  regulatory: 'Regulatory & MVR',
  compliance: 'Compliance & DOA',
  team: 'Team & Roles',
};

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  workspace,
  member,
  activeModule,
  onSelectModule,
  perspective,
  onChangePerspective,
  trials,
  selectedTrialId,
  onSelectTrialId,
  onPrimaryAction,
  primaryActionLabel,
  onLockSession,
  assignedSiteScope,
  onSignOut,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const selectedTrial = trials.find((t) => t.id === selectedTrialId);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          Meridian CTMS
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 pt-4 pb-3 border-b border-slate-100">
        <p className="text-[11px] font-medium text-slate-500 mb-1.5">View Perspective</p>
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              { role: 'sponsor_lead' as MemberRole, short: 'Sponsor' },
              { role: 'cra_monitor' as MemberRole, short: 'CRA' },
              { role: 'site_coordinator' as MemberRole, short: 'Site' },
            ]
          ).map((item) => {
            const active = perspective === item.role;
            return (
              <button
                key={item.role}
                type="button"
                onClick={() => onChangePerspective(item.role)}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.short}
              </button>
            );
          })}
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary modules">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onSelectModule(item.key);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-700 font-medium'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 bg-slate-50/70">
        <p className="text-xs font-medium text-slate-900 truncate">{workspace.name}</p>
        <p className="text-xs text-slate-500 mt-0.5 truncate">
          {member.displayName} · {ROLE_LABELS[member.role]}
        </p>
        {assignedSiteScope && assignedSiteScope !== 'ALL' && member.role !== 'sponsor_lead' && (
          <p className="text-[11px] font-mono-tabular text-slate-600 mt-1 truncate">
            Site Scope: {assignedSiteScope}
          </p>
        )}
        <div className="mt-3 flex items-center gap-2">
          {onLockSession && (
            <button
              type="button"
              onClick={onLockSession}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/30" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-64 h-full">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="font-medium text-slate-900 whitespace-nowrap shrink-0">
                {MODULE_TITLES[activeModule]}
              </span>
              {selectedTrial && activeModule !== 'team' && (
                <>
                  <span className="text-slate-300" aria-hidden="true">/</span>
                  <span className="font-mono-tabular text-xs text-slate-600 truncate">
                    {selectedTrial.protocolCode}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeModule !== 'team' && trials.length > 0 && (
              <select
                aria-label="Scope by clinical study"
                value={selectedTrialId}
                onChange={(e) => onSelectTrialId(e.target.value)}
                className="hidden sm:block h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30 max-w-[220px]"
              >
                <option value="ALL">All Protocols ({trials.length})</option>
                {trials.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.protocolCode} · {t.phase}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{primaryActionLabel}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
