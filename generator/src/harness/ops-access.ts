/** Connects scripts to the database. */

import {
  createDataAccess,
  createSupabaseClient,
  type DataAccess,
  resolveSupabaseCreds,
  type SupabaseRole,
} from '@trainer/data';

export function createOpsDataAccess(role: SupabaseRole = 'prefer-service'): { db: DataAccess } {
  const creds = resolveSupabaseCreds(role);
  return { db: createDataAccess(createSupabaseClient(creds.url, creds.key)) };
}
