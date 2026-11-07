// Server configuration. Every value comes from the environment (.env.local on the laptop, or Vercel project settings).
export const env = {
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseKey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '',
  serverKey: process.env.SERVER_RPC_KEY || '',
  moderatorPin: process.env.MODERATOR_PIN || '',
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  // supabase = the cloud database; pglite = an in-process Postgres in ./.data (local development and tests)
  dbMode: (process.env.DB_MODE || (process.env.SUPABASE_URL ? 'supabase' : 'pglite')) as 'supabase' | 'pglite',
  // live = Claude API; mock = deterministic stand-in (used automatically when no key is set)
  aiMode: (process.env.AI_MODE || (process.env.ANTHROPIC_API_KEY ? 'live' : 'mock')) as 'live' | 'mock',
  modelIntent: process.env.MODEL_INTENT || 'claude-haiku-5-5',
  modelCard: process.env.MODEL_CARD || 'claude-sonnet-5-5',
  modelQuick: process.env.MODEL_QUICK || 'claude-haiku-5-5',
  defaultTier: (process.env.DEFAULT_TIER || 'default') as 'default' | 'quick',
  aiPerHour: Number(process.env.AI_CALLS_PER_HOUR || 150),
  appVersion: process.env.APP_VERSION || process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'v4-dev',
};

export const aiIsLive = () => env.aiMode === 'live' && Boolean(env.anthropicKey);
export const LOCAL_DEV_KEY = 'local-dev-server-key-0123456789abcdef';
