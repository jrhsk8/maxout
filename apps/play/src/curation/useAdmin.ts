/** Checks if you're an admin. If the check fails, you aren't. */

import { useEffect, useState } from 'react';

export interface AdminStatus {
  isAdmin: boolean;
  resolved: boolean;
}

export function useAdminStatus(
  db: { isAdmin(): Promise<boolean> },
  adminProp?: boolean,
): AdminStatus {
  const [status, setStatus] = useState<AdminStatus>({
    isAdmin: adminProp ?? false,
    resolved: adminProp !== undefined,
  });
  useEffect(() => {
    if (adminProp !== undefined) {
      setStatus({ isAdmin: adminProp, resolved: true });
      return;
    }
    let active = true;
    void (async () => {
      try {
        const ok = await db.isAdmin();
        if (active) setStatus({ isAdmin: ok, resolved: true });
      } catch {
        if (active) setStatus({ isAdmin: false, resolved: true });
      }
    })();
    return () => {
      active = false;
    };
  }, [db, adminProp]);
  return status;
}

export function useAdmin(db: { isAdmin(): Promise<boolean> }, adminProp?: boolean): boolean {
  return useAdminStatus(db, adminProp).isAdmin;
}
