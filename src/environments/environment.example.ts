// Copy to environment.ts and replace placeholders with development values.
// Never use the Supabase service_role key in frontend code.
export const environment = {
  production: false,
  supabaseUrl: 'https://YOUR_PROJECT.supabase.co',
  supabaseKey: 'YOUR_SUPABASE_ANON_KEY',
};
