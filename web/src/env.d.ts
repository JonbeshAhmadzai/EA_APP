/// <reference types="vite/client" />

/** Injected by Vite from package.json. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_BASE_URL?: string;
  /** The Supabase project with the accounts, and its publishable key. Without them, the app is open to everyone. */
  readonly VITE_ACCOUNTS_URL?: string;
  readonly VITE_ACCOUNTS_KEY?: string;
}
