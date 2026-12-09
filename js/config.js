// SpaceMind configuration
// The publishable (anon) key is safe to ship in client code — your data is
// protected by Row Level Security on public.spacemind_state.

export const SUPABASE_URL = 'https://qpmykpoosopjtycpobis.supabase.co';

// Paste your existing Supabase publishable key here (Project Settings → API).
export const SUPABASE_PUBLISHABLE_KEY = 'PASTE_YOUR_PUBLISHABLE_KEY_HERE';

export const TABLE = 'spacemind_state';

// Delay before changes are pushed to the cloud (ms).
export const SAVE_DEBOUNCE_MS = 1200;
