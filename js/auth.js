// =====================================================================
// auth.js — Supabase client + authentication helpers for Fithaven.
// Every page imports `supabase` and the helpers it needs from here.
// =====================================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

const SUPABASE_URL = 'https://xmkdjiprjyaospqvldby.supabase.co/rest/v1/';
const SUPABASE_ANON_KEY = 'sb_publishable_h3ylAIYSHxtjaI2MRUWW9Q_R5EtQZmF';
const TRAINER_DOCS_BUCKET = 'trainer-docs';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Where each role lands after login.
export const ROLE_HOME = {
  user: '/user-dashboard',
  trainer: '/trainer-dashboard',
  admin: '/admin-dashboard',
};

export function homeFor(profile) {
  return (profile && ROLE_HOME[profile.role]) || '/';
}

// ---------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------

// At least 8 chars with upper, lower, number and special character.  
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;
const USERNAME_RE = /^[A-Za-z0-9_.]{3,30}$/;

export function validatePassword(password) {
  return PASSWORD_RE.test(password || '');
}

export function validateUsername(username) {
  return USERNAME_RE.test(username || '');
}

export const PASSWORD_RULES =
  'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special character.';

// Turn Supabase / Postgres errors into readable messages.
export function friendlyError(error) {
  if (!error) return '';
  const msg = error.message || String(error);
  if (/Invalid login credentials/i.test(msg)) return 'Invalid username/email or password.';
  if (/Email not confirmed/i.test(msg)) return 'Please confirm your email address first — check your inbox.';
  if (/User already registered/i.test(msg)) return 'An account with this email already exists.';
  if (/duplicate key|profiles_username_lower_idx/i.test(msg)) return 'That username is already taken.';
  if (/Database error saving new user/i.test(msg)) return 'Could not create the account. The username may already be taken.';
  if (/rate limit/i.test(msg)) return 'Too many attempts. Please wait a moment and try again.';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Network error — check your connection and Supabase settings.';
  return msg;
}

// ---------------------------------------------------------------------
// Session & profile
// ---------------------------------------------------------------------

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function getProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Returns { session, user, profile } or null when signed out.
export async function getCurrentUser() {
  const session = await getSession();
  if (!session) return null;
  const profile = await getProfile(session.user.id);
  return { session, user: session.user, profile };
}

export function onAuthChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((event, session) => callback(event, session));
  return () => data.subscription.unsubscribe();
}

// ---------------------------------------------------------------------
// Sign up / sign in / sign out
// ---------------------------------------------------------------------

export async function isUsernameAvailable(username) {
  const { data, error } = await supabase.rpc('username_available', { p_username: username });
  if (error) throw error;
  return data === true;
}

/**
 * Create an account. Profile row is created by the database trigger
 * from the metadata passed here. Only 'user' or 'trainer' roles allowed.
 * Returns { session, user } — session is null when email confirmation is on.
 */
export async function signUp({ email, password, username, firstName, lastName, role = 'user', specialty = null }) {
  if (!['user', 'trainer'].includes(role)) throw new Error('Invalid role.');
  if (!validateUsername(username)) {
    throw new Error('Username must be 3–30 characters: letters, numbers, dots or underscores.');
  }
  if (!validatePassword(password)) throw new Error(PASSWORD_RULES);
  if (!(await isUsernameAvailable(username))) throw new Error('That username is already taken.');

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/login?confirmed=1`,
      data: {
        username: username.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        role,
        specialty: specialty ? specialty.trim() : null,
      },
    },
  });
  if (error) throw new Error(friendlyError(error));

  // Supabase returns a user with no identities when the email already exists.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('An account with this email already exists.');
  }
  return { session: data.session, user: data.user };
}

export async function createAccountByAdmin(account) {
  const { data, error } = await supabase.functions.invoke('admin-create-user', { body: account });
  if (error) {
    if (error.context instanceof Response) {
      const result = await error.context.json().catch(() => null);
      if (result && typeof result.error === 'string') throw new Error(result.error);
    }
    throw new Error(friendlyError(error));
  }
  return data;
}

export async function completeFirstLoginReset(password) {
  const { data, error } = await supabase.functions.invoke('complete-first-login-reset', {
    body: { password },
  });
  if (error) {
    if (error.context instanceof Response) {
      const result = await error.context.json().catch(() => null);
      if (result && typeof result.error === 'string') throw new Error(result.error);
    }
    throw new Error(friendlyError(error));
  }
  return data;
}

/**
 * Sign in with a username OR email.
 * Declined trainers are signed straight back out.
 * Returns the profile.
 */
export async function signIn(identifier, password) {
  let email = (identifier || '').trim();
  if (!email || !password) throw new Error('Please enter both username/email and password.');

  if (!email.includes('@')) {
    const { data, error } = await supabase.rpc('get_email_for_username', { p_username: email });
    if (error) throw new Error(friendlyError(error));
    if (!data) throw new Error('Invalid username/email or password.');
    email = data;
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(friendlyError(error));

  const profile = await getProfile(data.user.id);
  if (!profile) {
    await supabase.auth.signOut();
    throw new Error('Your profile could not be found. Contact support.');
  }
  if (profile.role === 'trainer' && profile.status === 'declined') {
    await supabase.auth.signOut();
    throw new Error('Your trainer qualifications were not approved.');
  }
  return profile;
}

export async function signOut(redirectTo = '/') {
  await supabase.auth.signOut();
  window.location.replace(redirectTo);
}

// ---------------------------------------------------------------------
// Password reset
// ---------------------------------------------------------------------

export async function sendPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw new Error(friendlyError(error));
}

export async function updatePassword(newPassword) {
  if (!validatePassword(newPassword)) throw new Error(PASSWORD_RULES);
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(friendlyError(error));
}

// ---------------------------------------------------------------------
// Page guards
// ---------------------------------------------------------------------

/**
 * Protect a page. Redirects to /login when signed out, or to the user's own
 * dashboard when their role isn't allowed here.
 * Resolves to { session, user, profile }.
 */
export async function requireRole(allowedRoles) {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  const current = await getCurrentUser().catch(() => null);

  if (!current || !current.profile) {
    const next = encodeURIComponent(window.location.pathname);
    window.location.replace(`/login?next=${next}`);
    return new Promise(() => {}); // stop page code while redirecting
  }
  if (current.profile.must_change_password) {
    window.location.replace('/first-login-reset');
    return new Promise(() => {});
  }
  if (!roles.includes(current.profile.role)) {
    window.location.replace(homeFor(current.profile));
    return new Promise(() => {});
  }
  if (current.profile.role === 'trainer' && current.profile.status === 'declined') {
    await signOut('/login?declined=1');
    return new Promise(() => {});
  }
  return current;
}

// Redirect away from login/signup pages when already signed in.
export async function redirectIfSignedIn() {
  const current = await getCurrentUser().catch(() => null);
  if (current && current.profile) {
    window.location.replace(current.profile.must_change_password
      ? '/first-login-reset'
      : homeFor(current.profile));
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------
// Trainer documents (Supabase Storage)
// ---------------------------------------------------------------------

const ALLOWED_DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_DOC_BYTES = 5 * 1024 * 1024;

export function validateTrainerDocument(file) {
  if (!file) return '';
  if (!ALLOWED_DOC_TYPES.includes(file.type)) return 'Only PDF, JPG and PNG files are allowed.';
  if (file.size > MAX_DOC_BYTES) return 'The document must be 5 MB or smaller.';
  return '';
}

export async function uploadTrainerDocument(userId, file) {
  const problem = validateTrainerDocument(file);
  if (problem) throw new Error(problem);

  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
  const path = `${userId}/${Date.now()}_${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(TRAINER_DOCS_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) throw new Error(friendlyError(uploadError));

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ document_path: path })
    .eq('id', userId);
  if (updateError) throw new Error(friendlyError(updateError));

  return path;
}

export async function getTrainerDocumentUrl(path, expiresInSeconds = 300) {
  const { data, error } = await supabase.storage
    .from(TRAINER_DOCS_BUCKET)
    .createSignedUrl(path, expiresInSeconds);
  if (error) throw new Error(friendlyError(error));
  return data.signedUrl;
}
