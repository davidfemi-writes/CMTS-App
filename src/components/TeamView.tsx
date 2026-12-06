import React, { useState } from 'react';
import { AuditActor, recordAuditLog, removeTeamMember, updateWorkspaceName, upsertTeamMember } from '../lib/ctmsService';
import { downloadCsv, downloadJson } from '../lib/csvExport';
import { generateRecordId } from '../lib/firebase';
import {
  MemberRole,
  ROLE_LABELS,
  SCHEMA_LIMITS,
  Workspace,
  WorkspaceMember,
} from '../types/ctms';
import { ExportMenu } from './ExportMenu';
import { SlideOverDrawer } from './SlideOverDrawer';

interface TeamViewProps {
  workspace: Workspace;
  currentMember: WorkspaceMember;
  actor: AuditActor;
  members: WorkspaceMember[];
  createOpen: boolean;
  onCloseCreate: () => void;
  onToast: (type: 'success' | 'error', message: string) => void;
}

const ROLES: MemberRole[] = ['sponsor_lead', 'cra_monitor', 'site_coordinator', 'pi'];

export const TeamView: React.FC<TeamViewProps> = ({
  workspace,
  currentMember,
  actor,
  members,
  createOpen,
  onCloseCreate,
  onToast,
}) => {
  const [wsName, setWsName] = useState(workspace.name);
  const [savingWs, setSavingWs] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUid, setNewUid] = useState('');
  const [newRole, setNewRole] = useState<MemberRole>('cra_monitor');
  const [newSite, setNewSite] = useState('ALL');
  const [submitting, setSubmitting] = useState(false);

  const [editingMember, setEditingMember] = useState<WorkspaceMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<MemberRole>('cra_monitor');
  const [editSite, setEditSite] = useState('ALL');

  const isLead = currentMember.role === 'sponsor_lead' || workspace.ownerId === currentMember.uid;

  const handleSaveWorkspaceName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim()) return;
    setSavingWs(true);
    try {
      await updateWorkspaceName(workspace.id, wsName);
      await recordAuditLog(workspace.id, actor, {
        module: 'Team & Roles',
        action: 'UPDATE',
        entityType: 'Workspace',
        entityId: workspace.id,
        summary: `Updated clinical workspace name to "${wsName.trim()}".`,
      });
      onToast('success', 'Workspace name updated.');
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update workspace.');
    } finally {
      setSavingWs(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSubmitting(true);
    try {
      const targetUid = newUid.trim() || generateRecordId('staff');
      await upsertTeamMember(workspace.id, {
        uid: targetUid,
        displayName: newName,
        role: newRole,
        assignedSiteNumber: newSite || 'ALL',
        isNew: true,
      });
      await recordAuditLog(workspace.id, actor, {
        module: 'Team & Roles',
        action: 'CREATE',
        entityType: 'WorkspaceMember',
        entityId: targetUid,
        summary: `Added clinical staff ${newName} (${ROLE_LABELS[newRole]}, site scope ${newSite || 'ALL'}).`,
      });
      onToast('success', `${newName} added to study roster.`);
      setNewName('');
      setNewUid('');
      setNewSite('ALL');
      onCloseCreate();
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to add team member.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditDrawer = (m: WorkspaceMember) => {
    setEditingMember(m);
    setEditName(m.displayName);
    setEditRole(m.role);
    setEditSite(m.assignedSiteNumber);
  };

  const handleEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSubmitting(true);
    try {
      await upsertTeamMember(workspace.id, {
        uid: editingMember.uid,
        displayName: editName,
        role: editRole,
        assignedSiteNumber: editSite || 'ALL',
        isNew: false,
      });
      await recordAuditLog(workspace.id, actor, {
        module: 'Team & Roles',
        action: 'UPDATE',
        entityType: 'WorkspaceMember',
        entityId: editingMember.uid,
        summary: `Updated access scope for ${editName} to ${ROLE_LABELS[editRole]} (site ${editSite || 'ALL'}).`,
      });
      onToast('success', 'Team role updated.');
      setEditingMember(null);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to update team role.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveMember = async (m: WorkspaceMember) => {
    try {
      await removeTeamMember(workspace.id, m.uid);
      await recordAuditLog(workspace.id, actor, {
        module: 'Team & Roles',
        action: 'CLOSE',
        entityType: 'WorkspaceMember',
        entityId: m.uid,
        summary: `Revoked workspace access for ${m.displayName} (${ROLE_LABELS[m.role]}).`,
      });
      onToast('success', `${m.displayName} removed from roster.`);
    } catch (error) {
      onToast('error', error instanceof Error ? error.message : 'Unable to remove member.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
          Study Team &amp; Clinical Roles
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Workspace governance, Sponsor Lead permissions, CRA assignments, and Site Coordinator roster.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Workspace Settings</h2>
        <form onSubmit={handleSaveWorkspaceName} className="flex flex-col sm:flex-row gap-3 max-w-lg">
          <input
            type="text"
            required
            disabled={workspace.ownerId !== currentMember.uid}
            maxLength={120}
            value={wsName}
            onChange={(e) => setWsName(e.target.value)}
            className="flex-1 h-9 px-3 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={savingWs || workspace.ownerId !== currentMember.uid}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            {savingWs ? 'Saving...' : 'Save Name'}
          </button>
        </form>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Authorized Clinical Personnel ({members.length})
          </h2>
          <ExportMenu
            moduleName="Team & Roles"
            onExportCsv={() =>
              downloadCsv(
                'meridian-study-roster.csv',
                ['Personnel Name', 'Member ID', 'Clinical Role', 'Assigned Site'],
                members.map((m) => [
                  m.displayName,
                  m.uid,
                  ROLE_LABELS[m.role],
                  m.assignedSiteNumber || 'ALL',
                ])
              )
            }
            onExportJson={() =>
              downloadJson('meridian-study-roster.json', {
                exportedAt: new Date().toISOString(),
                workspaceName: workspace.name,
                members: members.map((m) => ({
                  displayName: m.displayName,
                  uid: m.uid,
                  role: m.role,
                  roleLabel: ROLE_LABELS[m.role],
                  assignedSiteNumber: m.assignedSiteNumber || 'ALL',
                })),
              })
            }
            disabled={members.length === 0}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                <th className="py-2.5 px-4">Personnel Name</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Member ID</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Clinical Role</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Assigned Site</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {members.map((m) => (
                <tr key={m.uid} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4 font-medium text-slate-900">
                    {m.displayName}
                    {m.uid === currentMember.uid && (
                      <span className="text-slate-400 font-normal"> · You</span>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-slate-500 whitespace-nowrap">
                    {m.uid.slice(0, 14)}
                  </td>
                  <td className="py-3 px-4 text-slate-800 whitespace-nowrap">
                    {ROLE_LABELS[m.role]}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                    {m.assignedSiteNumber || 'ALL'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {isLead ? (
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openEditDrawer(m)}
                          className="text-xs font-medium text-blue-700 hover:underline"
                        >
                          Edit Role
                        </button>
                        {m.uid !== currentMember.uid && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m)}
                            className="text-xs font-medium text-red-700 hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">Read-only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <SlideOverDrawer
        open={createOpen}
        onClose={onCloseCreate}
        title="Add Study Team Member"
        subtitle="Role-Based Access Roster"
      >
        <form onSubmit={handleAddMember} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Claire Bennett, CCRP"
              className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              User UID (optional — leave blank for roster entry)
            </label>
            <input
              type="text"
              maxLength={128}
              value={newUid}
              onChange={(e) => setNewUid(e.target.value)}
              placeholder="Firebase Auth UID for collaborator sign-in"
              className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as MemberRole)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Site #</label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.SITE_NUMBER_MAX}
                value={newSite}
                onChange={(e) => setNewSite(e.target.value.toUpperCase())}
                placeholder="ALL or SITE-101"
                className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
              />
            </div>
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
              disabled={submitting || !isLead}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'Adding...' : 'Add Personnel'}
            </button>
          </div>
        </form>
      </SlideOverDrawer>

      <SlideOverDrawer
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={editingMember ? `Edit ${editingMember.displayName}` : 'Edit Member'}
        subtitle="Update Role & Site Scope"
      >
        {editingMember && (
          <form onSubmit={handleEditMember} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                maxLength={SCHEMA_LIMITS.PERSON_NAME_MAX}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as MemberRole)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Site #</label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.SITE_NUMBER_MAX}
                  value={editSite}
                  onChange={(e) => setEditSite(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 text-sm font-mono-tabular border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Role'}
              </button>
            </div>
          </form>
        )}
      </SlideOverDrawer>
    </div>
  );
};
