/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_TEST_HOOKS?: string;
  readonly VITE_PUBLIC_TEST?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

declare const __BUILD_ID__: string;
