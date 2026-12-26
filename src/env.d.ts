/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    session: import('./lib/auth').SessionContext;
    branding: import('./lib/branding').BrandingConfig;
  }
}

interface ImportMetaEnv {
  readonly PUBLIC_SUPABASE_URL: string;
  readonly PUBLIC_SUPABASE_PUBLISHABLE_KEY: string;
  readonly SUPABASE_SERVICE_ROLE_KEY: string;
  readonly AUTH_INTERNAL_EMAIL_DOMAIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
