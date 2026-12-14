// =============================================================================
// Environment Configuration
// =============================================================================

import { z } from 'zod';
import 'dotenv/config';

const envSchema = z.object({
  // Server
  PORT: z.string().default('3001'),
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // URLs
  WEB_URL: z.string().url().default('http://localhost:3000'),

  // Supabase
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  // Facebook
  FB_APP_ID: z.string().min(1),
  FB_APP_SECRET: z.string().min(1),
  FB_VERIFY_TOKEN: z.string().min(1),

  // Paymove (optional online payments; API key, product id and webhook secret are all needed)
  PAYMOVE_API_KEY: z.string().min(1).optional(),
  PAYMOVE_PRODUCT_ID: z.string().uuid().optional(),
  PAYMOVE_WEBHOOK_SECRET: z.string().min(1).optional(),
  PAYMOVE_ENV: z.enum(['sandbox', 'production']).default('sandbox'),

  // Cron (required in production; used by Supabase pg_cron to call /cron/run)
  CRON_SECRET: z.string().min(16).optional(),

  // Encryption
  ENCRYPTION_KEY: z.string().length(32),
});

const parsed = envSchema
  .refine((e) => e.NODE_ENV !== 'production' || !!e.CRON_SECRET, {
    message: 'CRON_SECRET is required in production',
    path: ['CRON_SECRET'],
  })
  .safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export const isDev = env.NODE_ENV === 'development';
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
