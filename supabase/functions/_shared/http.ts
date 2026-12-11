export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function defaultKeySetValue(name: string) {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  try {
    const keys: unknown = JSON.parse(raw);
    if (!keys || typeof keys !== 'object') return null;
    const value = (keys as Record<string, unknown>).default;
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}
