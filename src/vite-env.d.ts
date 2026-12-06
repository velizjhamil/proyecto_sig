/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Gemini API key for the optional assistant. Bundled into the client: restrict it by HTTP referrer. */
  readonly VITE_GEMINI_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
