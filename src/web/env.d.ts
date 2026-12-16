// Build-time settings Vite bakes into the page (import.meta.env, `VITE_` variables only).
interface ImportMetaEnv {
  /** The hosted voice server's WebSocket URL (hosted-voice PLAN, Task 7); unset: a production build offers no voice. */
  readonly VITE_VOICE_SERVER_URL?: string;
}
