import { supabase } from './supabase-client.js';
import { esc } from './utils.js';
import { modal, toast } from './ui.js';

export const getSession = async () => (await supabase.auth.getSession()).data.session;
export const onAuthChange = (fn) => supabase.auth.onAuthStateChange((event, session) => fn(event, session));
export const signOut = () => supabase.auth.signOut();

const redirectUrl = () => location.origin + location.pathname;

const authErr = (e) => {
  const m = e?.message || 'Something went wrong.';
  if (/Invalid login/i.test(m)) return 'Incorrect email or password.';
  if (/Email not confirmed/i.test(m)) return 'Please confirm your email first — check your inbox.';
  if (/already registered/i.test(m)) return 'An account with this email already exists. Try signing in.';
  if (/Failed to fetch|network/i.test(m)) return 'Network problem — check your connection and try again.';
  return m;
};

/** Render the sign-in / sign-up screen into #auth. */
export function renderAuth(root) {
  let mode = 'signin'; // signin | signup | reset
  const draw = (msg = '', msgType = 'error') => {
    const title = { signin: 'Welcome back', signup: 'Create your account', reset: 'Reset your password' }[mode];
    root.innerHTML = `
      <div class="auth-card">
        <img src="assets/icons/logo-symbol.png" alt="SpaceMind logo" class="auth-logo">
        <h1 class="auth-name">SpaceMind</h1>
        <p class="auth-tag">Your Mind, Organised.</p>
        <h2 class="auth-title">${title}</h2>
        ${msg ? `<div class="notice notice-${msgType}">${esc(msg)}</div>` : ''}
        <form id="auth-form" novalidate>
          <label class="field"><span>Email</span>
            <input type="email" name="email" autocomplete="email" required placeholder="you@example.com"></label>
          ${mode !== 'reset' ? `<label class="field"><span>Password</span>
            <input type="password" name="password" minlength="6" required autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="${mode === 'signup' ? 'At least 6 characters' : '••••••••'}"></label>` : ''}
          <button class="btn btn-primary btn-block" type="submit">
            ${{ signin: 'Sign in', signup: 'Create account', reset: 'Send reset link' }[mode]}</button>
        </form>
        <div class="auth-links">
          ${mode === 'signin' ? `<button class="link" data-m="reset">Forgot password?</button><span>New here? <button class="link" data-m="signup">Create an account</button></span>` : ''}
          ${mode !== 'signin' ? `<button class="link" data-m="signin">← Back to sign in</button>` : ''}
        </div>
      </div>`;
    root.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { mode = b.dataset.m; draw(); }));
    const form = root.querySelector('#auth-form');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const email = form.email.value.trim();
      const password = form.password?.value || '';
      if (!/^\S+@\S+\.\S+$/.test(email)) return draw('Please enter a valid email address.');
      if (mode !== 'reset' && password.length < 6) return draw('Password must be at least 6 characters.');
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true; btn.innerHTML = '<span class="spinner spinner-sm"></span>';
      try {
        if (mode === 'signin') {
          const { error } = await supabase.auth.signInWithPassword({ email, password });
          if (error) throw error;
        } else if (mode === 'signup') {
          const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectUrl() } });
          if (error) throw error;
          if (!data.session) { mode = 'signin'; draw('Account created. Check your email to confirm, then sign in.', 'success'); }
        } else {
          const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
          if (error) throw error;
          mode = 'signin'; draw('If that email has an account, a reset link is on its way.', 'success');
        }
      } catch (err) {
        draw(authErr(err));
        const f = root.querySelector('#auth-form'); if (f) f.email.value = email;
      }
    };
  };
  draw();
}

/** Change-password dialog (Settings, and after following a reset link). */
export function changePasswordDialog(title = 'Change password') {
  const { el, close } = modal({
    title,
    body: `<form data-f>
      <label class="field"><span>New password</span><input type="password" name="p1" minlength="6" required autocomplete="new-password"></label>
      <label class="field"><span>Confirm new password</span><input type="password" name="p2" minlength="6" required autocomplete="new-password"></label>
      <div class="form-err" hidden></div></form>`,
    footer: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" data-ok>Update password</button>`,
  });
  const f = el.querySelector('[data-f]');
  const errEl = el.querySelector('.form-err');
  const submit = async (e) => {
    e?.preventDefault();
    const showErr = (m) => { errEl.textContent = m; errEl.hidden = false; };
    if (f.p1.value.length < 6) return showErr('Password must be at least 6 characters.');
    if (f.p1.value !== f.p2.value) return showErr('Passwords do not match.');
    const { error } = await supabase.auth.updateUser({ password: f.p1.value });
    if (error) return showErr(authErr(error));
    toast('Password updated', { type: 'success' });
    close();
  };
  f.onsubmit = submit;
  el.querySelector('[data-ok]').onclick = submit;
}
