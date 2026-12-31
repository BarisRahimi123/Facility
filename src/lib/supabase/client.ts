import { createBrowserClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';

let supabaseInstance: ReturnType<typeof createBrowserClient> | null = null;

export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('Supabase environment variables are not set!');
    console.error('NEXT_PUBLIC_SUPABASE_URL:', supabaseUrl ? 'Set' : 'Missing');
    console.error('NEXT_PUBLIC_SUPABASE_ANON_KEY:', supabaseAnonKey ? 'Set' : 'Missing');
    throw new Error('Supabase environment variables are required. Please check your .env.local file.');
  }

  if (supabaseInstance) {
    return supabaseInstance;
  }

  // Use the SSR cookie session. A localStorage adapter hides the cookie session and hangs getSession().
  supabaseInstance = createBrowserClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: true,
    }
  });

  return supabaseInstance;
}

// Export a singleton instance for convenience - but only create it when accessed
export const supabase = new Proxy({} as ReturnType<typeof createClient>, {
  get(target, prop, receiver) {
    if (!supabaseInstance) {
      supabaseInstance = createClient();
    }
    return Reflect.get(supabaseInstance, prop, receiver);
  }
});

// Create a Supabase client with the service role key for server-side operations
export const getServiceRoleClient = () => {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    console.warn('Missing Supabase environment variables');
    return null;
  }

  return createSupabaseClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
};

// Helper function to handle database operations with fallback to mock data
export async function withSupabase<T>(
  operation: (client: ReturnType<typeof createClient>) => Promise<T>,
  mockData: T
): Promise<T> {
  const client = getServiceRoleClient();
  if (!client) {
    console.warn('Using mock data due to missing Supabase configuration');
    return mockData;
  }

  try {
    return await operation(client);
  } catch (error) {
    console.error('Database operation failed:', error);
    console.warn('Falling back to mock data');
    return mockData;
  }
}
