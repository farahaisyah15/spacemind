import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

export const isConfigured = () =>
  !!SUPABASE_PUBLISHABLE_KEY && !SUPABASE_PUBLISHABLE_KEY.startsWith('PASTE_');

// The SDK is loaded by a <script defer> tag in index.html (window.supabase).
export const supabase = isConfigured() && window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,      // restores the session when the app is reopened
        autoRefreshToken: true,
        detectSessionInUrl: true,  // handles email-confirmation / reset links
        storageKey: 'spacemind-auth',
      },
    })
  : null;
