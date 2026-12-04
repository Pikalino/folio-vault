import { createLoginHandler } from './login.mjs';

Deno.serve(createLoginHandler({
  url: Deno.env.get('SUPABASE_URL'),
  service: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  anon: Deno.env.get('SUPABASE_ANON_KEY'),
}));
