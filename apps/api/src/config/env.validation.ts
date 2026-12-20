import Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().port().default(3000),
  APP_NAME: Joi.string().trim().min(1).default('restro-api'),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent')
    .optional(),

  THROTTLE_TTL_MS: Joi.number().integer().min(1000).default(60_000),
  THROTTLE_LIMIT: Joi.number().integer().min(1).default(300),
  ENABLE_SWAGGER: Joi.boolean().optional(),

  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required(),

  REDIS_URL: Joi.string()
    .uri({ scheme: ['redis', 'rediss'] })
    .default('redis://localhost:6379'),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),

  FRONTEND_URL: Joi.string().default('http://localhost:5173,http://localhost:5174'),
  CUSTOMER_WEB_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .default('http://localhost:5173'),

  PAYMENT_DEFAULT_PROVIDER: Joi.string()
    .valid('RAZORPAY', 'CASHFREE', 'DEV_SANDBOX')
    .default('DEV_SANDBOX'),
  PAYMENT_WEBHOOK_SECRET: Joi.string().min(16).optional(),

  RAZORPAY_KEY_ID: Joi.string().optional().allow(''),
  RAZORPAY_KEY_SECRET: Joi.string().optional().allow(''),
  RAZORPAY_WEBHOOK_SECRET: Joi.string().optional().allow(''),

  CASHFREE_CLIENT_ID: Joi.string().optional().allow(''),
  CASHFREE_CLIENT_SECRET: Joi.string().optional().allow(''),
  CASHFREE_WEBHOOK_SECRET: Joi.string().optional().allow(''),
  CASHFREE_ENV: Joi.string().valid('SANDBOX', 'PRODUCTION').default('SANDBOX'),

  WHATSAPP_PROVIDER: Joi.string()
    .valid('META_CLOUD_API', 'DEV_SANDBOX')
    .default('DEV_SANDBOX'),
  WHATSAPP_ACCESS_TOKEN: Joi.string().optional().allow(''),
  WHATSAPP_PHONE_NUMBER_ID: Joi.string().optional().allow(''),
  WHATSAPP_APP_SECRET: Joi.string().optional().allow(''),
  WHATSAPP_VERIFY_TOKEN: Joi.string().optional().allow(''),
  WHATSAPP_GRAPH_API_VERSION: Joi.string().default('v21.0'),
});

export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const { error, value } = envValidationSchema.validate(config, {
    abortEarly: false,
    allowUnknown: true,
    convert: true,
  });

  if (error) {
    throw new Error(`Environment validation failed: ${error.message}`);
  }

  const validated = value as Record<string, unknown>;

  if (validated.NODE_ENV === 'production') {
    const accessSecret =
      typeof validated.JWT_ACCESS_SECRET === 'string'
        ? validated.JWT_ACCESS_SECRET
        : '';
    const refreshSecret =
      typeof validated.JWT_REFRESH_SECRET === 'string'
        ? validated.JWT_REFRESH_SECRET
        : '';
    const dbUrl =
      typeof validated.DATABASE_URL === 'string' ? validated.DATABASE_URL : '';
    const frontendUrl =
      typeof validated.FRONTEND_URL === 'string'
        ? validated.FRONTEND_URL.trim()
        : '';

    if (accessSecret === refreshSecret) {
      throw new Error(
        'Environment validation failed: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ in production',
      );
    }
    if (
      accessSecret.includes('replace_with') ||
      refreshSecret.includes('replace_with') ||
      dbUrl.includes('YOUR_PASSWORD')
    ) {
      throw new Error(
        'Environment validation failed: placeholder credentials are not allowed in production',
      );
    }
    if (!frontendUrl) {
      throw new Error(
        'Environment validation failed: FRONTEND_URL must list explicit allowed origins in production',
      );
    }
  }

  return validated;
}
