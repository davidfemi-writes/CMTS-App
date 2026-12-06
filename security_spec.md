# Security Specification — Meridian CTMS

## 1. Data Invariants

1. **Tenant & Site-Scoped Isolation**: Every clinical record (`Trial`, `ClinicalSite`, `Subject`, `SubjectVisit`, `AdverseEvent`, `ProtocolDeviation`, `RegulatoryDoc`, `MonitoringReport`, `SiteAudit`, `StudyTask`, `StudyBudget`, `ParticipantStipend`, `ESourceRecord`, `EConsentRecord`, `VolunteerCandidate`, `VisitReminder`, `DelegationEntry`, `AuditLogEntry`, `WorkspacePrivacyPolicy`, `WorkspaceMember`) belongs to exactly one `workspaceId`. Only verified users (`request.auth.token.email_verified == true`) who are the workspace `ownerId` or an active document in `/workspaces/{workspaceId}/members/{request.auth.uid}` may read or write workspace subcollections. Furthermore, members whose `assignedSiteNumber` is scoped to a specific site (not `'ALL'`) are strictly prevented by `hasSiteAccess(workspaceId, siteNumber)` from reading, listing, creating, or modifying clinical records belonging to other sites.
2. **PII Isolation & HIPAA Safe Harbor**: User email addresses and personal confidentiality attestation timestamps (`privacyAttestedAt`, `privacyPolicyVersion`) are stored exclusively in `/users/{userId}/private/info`, readable and writable only when `request.auth.uid == userId`. Shared clinical collections never store user emails or patient full names/DOBs; subjects use coded IDs (`SUBJ-101-004`). Exports support HIPAA Safe Harbor de-identification and spreadsheet formula sanitization.
3. **Referential Integrity**: Every trial-scoped record must reference an existing parent `Trial` (`existsAfter(.../trials/$(incoming().trialId))`). Budgets and volunteers reference an existing `ClinicalSite`; stipends, eSource, eConsent, visits, adverse events, and reminders reference an existing `Subject`.
4. **Immutable Ownership & Temporal Integrity**: `id`, `workspaceId`, `createdBy`, and `createdAt` are immutable after creation. Both `createdAt` (on create) and `updatedAt` (on create and update) must equal `request.time`.
5. **Terminal State, Financial & Electronic Signature Locking**:
   - `Trial.status == 'Closed'`, `AdverseEvent.reviewStatus == 'Resolved'`, `ProtocolDeviation.status == 'Closed'`, `MonitoringReport.status == 'Signed Off'`, `SiteAudit.status == 'Closed'`, `StudyBudget.status == 'Paid'`, and `ParticipantStipend.status in ['Disbursed', 'Voided']` require `sponsor_lead` authority to finalize or amend.
   - `ESourceRecord.status == 'Signed'` and `DelegationEntry.status in ['Active', 'Revoked']` require `sponsor_lead` or `pi` authority to sign off or modify.
   - `AuditLogEntry` (`/auditLogs/{logId}`) is strictly **append-only** (`allow update, delete: if false;`) and captures 21 CFR Part 11 `signatureMeaning`, `reasonForChange`, `EXPORT`, `REDACT`, `ATTEST`, and `LOCK` events.
   - `WorkspacePrivacyPolicy` (`/privacyPolicies/config`) may only be created or updated by `sponsor_lead` and cannot be deleted.
6. **Privilege Escalation Prevention**: Non-lead members cannot modify `/workspaces/{workspaceId}/members/{uid}` to elevate their own `role` or `assignedSiteNumber`. Only the workspace owner or an existing `sponsor_lead` may assign or change roles.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unverified Email Bypass**: Authenticated user with `email_verified: false` attempts `create` on `/workspaces/ws1/trials/t1`. Expect `PERMISSION_DENIED`.
2. **Cross-Tenant Read**: Verified user `userB` (not a member of `ws1`) attempts `get` or `list` on `/workspaces/ws1/subjects`. Expect `PERMISSION_DENIED`.
3. **Cross-Site Lateral Access**: `site_coordinator` assigned `SITE-101` attempts `get`, `list`, `create`, or `update` on `/workspaces/ws1/subjects` for `SITE-102`. Expect `PERMISSION_DENIED`.
4. **Blanket List Scraping**: Verified user queries `/workspaces` without `where('ownerId', '==', uid)` or queries `/workspaces/ws1/subjects` without matching `siteNumber` when site-scoped. Expect `PERMISSION_DENIED`.
5. **PII Snooping**: Verified member of `ws1` attempts `get` on `/users/otherUid/private/info`. Expect `PERMISSION_DENIED`.
6. **Self-Assigned Admin Escalation**: `site_coordinator` in `ws1` attempts `update` on `/workspaces/ws1/members/{ownUid}` setting `role: 'sponsor_lead'` or `assignedSiteNumber: 'ALL'`. Expect `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection**: Member attempts `create` on `/workspaces/ws1/studyBudgets/b1` with an extra unlisted key `{ ..., overrideApproved: true }`. Expect `PERMISSION_DENIED`.
8. **ID Poisoning (Resource Exhaustion)**: Member attempts `create` on `/workspaces/ws1/sites/` with a 300-character or special-character document ID (`../admin`). Expect `PERMISSION_DENIED`.
9. **Orphaned Record Creation**: Member attempts `create` on `/workspaces/ws1/participantStipends/st1` referencing a non-existent `subjectId: 'missing-subject'` or `trialId: 'missing-trial'`. Expect `PERMISSION_DENIED`.
10. **Identity Spoofing on Create**: Member attempts `create` on `/workspaces/ws1/auditLogs/log1` with `actorUid: 'other-uid'`. Expect `PERMISSION_DENIED`.
11. **Audit Trail & Policy Tampering**: Even a `sponsor_lead` attempts `update` or `delete` on `/workspaces/ws1/auditLogs/log1`, or a non-lead attempts `update` on `/workspaces/ws1/privacyPolicies/config`. Expect `PERMISSION_DENIED`.
12. **Terminal State / Financial Bypass**: `cra_monitor` or `site_coordinator` attempts to set `SiteAudit.status: 'Closed'`, `ParticipantStipend.status: 'Disbursed'`, or `ESourceRecord.status: 'Signed'`. Expect `PERMISSION_DENIED`.
