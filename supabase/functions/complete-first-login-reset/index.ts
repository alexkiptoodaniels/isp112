import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, defaultKeySetValue, respond } from '../_shared/http.ts';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization) return respond({ error: 'Please log in to continue.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = defaultKeySetValue('SUPABASE_PUBLISHABLE_KEYS');
  const secretKey = defaultKeySetValue('SUPABASE_SECRET_KEYS');
  if (!supabaseUrl || !anonKey || !secretKey) {
    return respond({ error: 'Password setup is not configured on the server.' }, 500);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await callerClient.auth.getUser();
  if (authError || !authData.user) return respond({ error: 'Please log in to continue.' }, 401);

  const { data: profile, error: profileError } = await callerClient
    .from('profiles')
    .select('role, must_change_password')
    .eq('id', authData.user.id)
    .maybeSingle();
  if (profileError) return respond({ error: 'Could not verify account setup.' }, 500);
  if (!profile || !profile.must_change_password) {
    return respond({ error: 'Your required password change is already complete.' }, 409);
  }

  const body: unknown = await request.json().catch(() => null);
  const input = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const currentPassword = input.currentPassword;
  const password = input.password;
  if (typeof currentPassword !== 'string' || !currentPassword) {
    return respond({ error: 'Enter your initial password.' }, 400);
  }
  if (typeof password !== 'string' || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/.test(password)) {
    return respond({ error: 'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special character.' }, 400);
  }
  if (password === currentPassword) {
    return respond({ error: 'Choose a new password that is different from your initial password.' }, 400);
  }

  if (!authData.user.email) return respond({ error: 'Could not verify your initial password.' }, 500);
  const verificationClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: verified, error: verificationError } = await verificationClient.auth.signInWithPassword({
    email: authData.user.email,
    password: currentPassword,
  });
  if (verificationError || !verified.user || !verified.session || verified.user.id !== authData.user.id) {
    return respond({ error: 'Your initial password is incorrect.' }, 401);
  }
  const revokeResponse = await fetch(`${supabaseUrl}/auth/v1/logout?scope=local`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${verified.session.access_token}`,
    },
  });
  if (!revokeResponse.ok) {
    return respond({ error: 'Could not complete password verification. Please try again.' }, 500);
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: passwordError } = await adminClient.auth.admin.updateUserById(authData.user.id, { password });
  if (passwordError) return respond({ error: 'Could not update your password. Please try again.' }, 400);

  const { data: updatedProfile, error: updateError } = await adminClient
    .from('profiles')
    .update({ must_change_password: false })
    .eq('id', authData.user.id)
    .eq('must_change_password', true)
    .select('role')
    .maybeSingle();
  if (updateError || !updatedProfile) {
    return respond({ error: 'Your password was changed, but account setup did not finish. Submit the same new password again to retry.' }, 500);
  }

  return respond({ role: updatedProfile.role });
});
