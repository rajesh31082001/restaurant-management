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

  return value as Record<string, unknown>;
}
