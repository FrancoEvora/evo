import {createClient} from '@supabase/supabase-js';
export const cloud = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ? createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:'manny-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}) : null;
