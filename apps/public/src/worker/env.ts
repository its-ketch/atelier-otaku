export interface PublicEnv {
  DB: D1Database;
  MEDIA_PRIVATE: R2Bucket;
  MEDIA_PUBLIC?: R2Bucket;
  ENVIRONMENT?: string;
  TURNSTILE_SECRET_KEY?: string;
  RATE_LIMIT_SALT?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  COMMISSION_NOTIFICATION_EMAIL?: string;
}

export type PublicAppBindings = {
  Bindings: PublicEnv;
};
