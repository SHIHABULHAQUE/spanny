import { z } from 'zod';

/** Every env var the api/worker read. Validated once at boot; the process exits on bad config. */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    CORS_ORIGINS: z.string().default(''),

    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),

    JWT_ACCESS_PRIVATE_KEY: z.string().optional(),
    JWT_ACCESS_PUBLIC_KEY: z.string().optional(),
    JWT_ACCESS_TTL: z.string().default('15m'),
    OTP_PEPPER: z.string().min(8),
    /** Dev/testing only: every OTP is this code and no SMS is sent. Must be unset in production. */
    OTP_FIXED_CODE: z
      .string()
      .regex(/^\d{4}$/, 'must be 4 digits')
      .optional()
      .or(z.literal('').transform(() => undefined)),

    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),

    AWS_REGION: z.string().default('ap-south-1'),
    S3_BUCKET_MEDIA: z.string().default('spanny-media'),
    S3_BUCKET_PRIVATE: z.string().default('spanny-private'),
    S3_BUCKET_INVOICES: z.string().default('spanny-invoices'),

    FCM_SERVICE_ACCOUNT_JSON: z.string().optional(),
    GOOGLE_MAPS_API_KEY: z.string().optional(),
    SMS_PROVIDER_API_KEY: z.string().optional(),
  })
  .refine((env) => !(env.NODE_ENV === 'production' && env.OTP_FIXED_CODE), {
    message: 'OTP_FIXED_CODE must not be set in production',
    path: ['OTP_FIXED_CODE'],
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
