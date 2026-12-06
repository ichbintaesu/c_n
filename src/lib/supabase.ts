import { createClient } from '@supabase/supabase-js';
import type { Database } from './database';

const url: string = import.meta.env.PUBLIC_SUPABASE_URL ?? '';
const publicKey: string = import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '';

export const supabase = url && publicKey
  ? createClient<Database>(url, publicKey, { auth: { detectSessionInUrl: true, persistSession: true } })
  : null;
