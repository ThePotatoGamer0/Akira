export type AdminAuditEntry = {
  id: number;
  at: string;
  action: string;
  target: string;
  detail: string;
};

const MAX_ENTRIES = 100;
let nextId = 1;
const entries: AdminAuditEntry[] = [];

/** Small in-memory journal of admin actions for the session; not game state. */
export function logAdminAction(action: string, target: string, detail = ""): void {
  entries.unshift({ id: nextId++, at: new Date().toISOString(), action, target, detail });
  if (entries.length > MAX_ENTRIES) entries.length = MAX_ENTRIES;
}

export function recentAdminActions(limit = 50): AdminAuditEntry[] {
  return entries.slice(0, Math.max(0, Math.min(limit, MAX_ENTRIES)));
}
