/** Metadatos de auditoría obligatorios en todos los registros del dominio. */
export interface AuditMetadata {
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
}

/** Construye los metadatos de auditoría iniciales para un registro nuevo. */
export function buildInitialAudit(actor: string, timestamp: Date): AuditMetadata {
  const isoTimestamp = timestamp.toISOString();
  return {
    createdBy: actor,
    createdAt: isoTimestamp,
    updatedBy: actor,
    updatedAt: isoTimestamp,
  };
}
