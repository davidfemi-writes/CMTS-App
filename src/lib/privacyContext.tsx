import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuditActor, recordAuditLog } from './ctmsService';
import { runWithSafeHarborScope } from './csvExport';
import { WorkspacePrivacyPolicy } from '../types/ctms';

interface PrivacyContextValue {
  safeHarborExport: boolean;
  setSafeHarborExport: (enabled: boolean) => void;
  requireStrictReAuthForESign: boolean;
  executeAuditedExport: (
    moduleLabel: string,
    formatLabel: string,
    fn: () => void
  ) => void;
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export const PrivacyProvider: React.FC<{
  workspaceId: string | null;
  actor: AuditActor | null;
  policy: WorkspacePrivacyPolicy | null;
  onExportLogged?: (message: string) => void;
  children: React.ReactNode;
}> = ({ workspaceId, actor, policy, onExportLogged, children }) => {
  const defaultMask = policy ? policy.defaultSafeHarborExport : true;
  const [safeHarborExport, setSafeHarborExport] = useState<boolean>(defaultMask);

  useEffect(() => {
    if (policy) {
      setSafeHarborExport(policy.defaultSafeHarborExport);
    }
  }, [policy]);

  const executeAuditedExport = useCallback(
    (moduleLabel: string, formatLabel: string, fn: () => void) => {
      const { recordCount } = runWithSafeHarborScope(safeHarborExport, fn);
      if (workspaceId && actor) {
        void recordAuditLog(workspaceId, actor, {
          module: moduleLabel,
          action: 'EXPORT',
          entityType: formatLabel,
          entityId: workspaceId,
          summary: `Exported ${recordCount} ${moduleLabel} record(s) as ${formatLabel} (${
            safeHarborExport ? 'HIPAA Safe Harbor redacted' : 'Full unmasked dataset'
          }).`,
          signatureMeaning: safeHarborExport ? 'Safe Harbor De-Identified Export' : 'Authorized Full Export',
        }).catch(() => {
          // Export audit failure should not crash UI download flow
        });
      }
      onExportLogged?.(
        safeHarborExport
          ? `${formatLabel} downloaded with HIPAA Safe Harbor redaction.`
          : `${formatLabel} downloaded and logged to audit trail.`
      );
    },
    [workspaceId, actor, safeHarborExport, onExportLogged]
  );

  return (
    <PrivacyContext.Provider
      value={{
        safeHarborExport,
        setSafeHarborExport,
        requireStrictReAuthForESign: Boolean(policy?.requireStrictReAuthForESign),
        executeAuditedExport,
      }}
    >
      {children}
    </PrivacyContext.Provider>
  );
};

export function usePrivacy(): PrivacyContextValue {
  const ctx = useContext(PrivacyContext);
  if (!ctx) {
    return {
      safeHarborExport: true,
      setSafeHarborExport: () => {},
      requireStrictReAuthForESign: false,
      executeAuditedExport: (_moduleLabel, _formatLabel, fn) => {
        runWithSafeHarborScope(true, fn);
      },
    };
  }
  return ctx;
}
