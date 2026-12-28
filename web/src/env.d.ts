/// <reference types="vite/client" />

/** Injected by Vite from package.json. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_BASE_URL?: string;
}
