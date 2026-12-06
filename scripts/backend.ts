import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/database.ts';

export function createBackend() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('backend_not_configured');
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
