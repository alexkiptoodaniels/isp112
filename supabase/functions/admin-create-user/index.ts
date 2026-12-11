import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, defaultKeySetValue, respond } from '../_shared/http.ts';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization) return respond({ error: 'Please log in as an admin.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = defaultKeySetValue('SUPABASE_PUBLISHABLE_KEYS');
  const serviceRoleKey = defaultKeySetValue('SUPABASE_SECRET_KEYS');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond({ error: 'Account creation is not configured on the server.' }, 500);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await callerClient.auth.getUser();
  if (authError || !authData.user) return respond({ error: 'Please log in as an admin.' }, 401);

  const { data: callerProfile, error: profileError } = await callerClient
    .from('profiles')
    .select('role, must_change_password')
    .eq('id', authData.user.id)
    .maybeSingle();
  if (profileError) return respond({ error: 'Could not verify admin permissions.' }, 500);
  if (callerProfile?.role !== 'admin' || callerProfile.must_change_password) {
    return respond({ error: 'Only admins who have completed password setup can create accounts.' }, 403);
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return respond({ error: 'Invalid account details.' }, 400);
  const input = body as Record<string, unknown>;

  const firstName = typeof input.firstName === 'string' ? input.firstName.trim() : '';
  const lastName = typeof input.lastName === 'string' ? input.lastName.trim() : '';
  const username = typeof input.username === 'string' ? input.username.trim() : '';
  const suppliedEmail = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const role = input.role;
  const specialty = typeof input.specialty === 'string' ? input.specialty.trim() : '';

  if (!firstName || firstName.length > 100 || !lastName || lastName.length > 100) {
    return respond({ error: 'Enter first and last names (up to 100 characters each).' }, 400);
  }
  if (!/^[A-Za-z0-9_.]{3,30}$/.test(username)) {
    return respond({ error: 'Username must be 3–30 characters: letters, numbers, dots or underscores.' }, 400);
  }
  if (suppliedEmail && (suppliedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suppliedEmail))) {
    return respond({ error: 'Enter a valid email address.' }, 400);
  }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/.test(password)) {
    return respond({ error: 'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special character.' }, 400);
  }
  if (role !== 'user' && role !== 'trainer') return respond({ error: 'Choose a user or trainer account.' }, 400);
  if (role === 'trainer' && (!specialty || specialty.length > 120)) {
    return respond({ error: 'Enter a trainer specialty (up to 120 characters).' }, 400);
  }

  const email = suppliedEmail || `${username.toLowerCase()}@noemail.fithaven.invalid`;
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      username,
      first_name: firstName,
      last_name: lastName,
      role,
      specialty: role === 'trainer' ? specialty : null,
      must_change_password: true,
    },
  });
  if (createError) {
    if (/already registered|already been registered|duplicate key|profiles_username_lower_idx|database error saving new user/i.test(createError.message)) {
      return respond({ error: 'That email or username is already in use.' }, 409);
    }
    return respond({ error: 'Could not create the account. Check the details and try again.' }, 400);
  }

  return respond({ account: { id: created.user.id, username, email: suppliedEmail || null, role } }, 201);
});
