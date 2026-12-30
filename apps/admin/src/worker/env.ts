export interface AppEnv {
  DB: D1Database;
  MEDIA_PUBLIC: R2Bucket;
  MEDIA_PRIVATE: R2Bucket;
  ENVIRONMENT?: string;
  ADMIN_EMAILS?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  COMMISSION_NOTIFICATION_EMAIL?: string;
  TURNSTILE_SECRET_KEY?: string;
  DEPLOY_HOOK_URL?: string;
  PUBLIC_BUILD_MANIFEST_URL?: string;
}

export interface AdminIdentity {
  email: string;
  isLocalDev: boolean;
}

export interface AppBindings {
  Bindings: AppEnv;
  Variables: {
    identity: AdminIdentity;
  };
}
