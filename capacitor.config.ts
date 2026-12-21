import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The iPhone / iPad and Android apps use the iOS web bundle (no portal SDK or install prompt), wrapped by
 * Capacitor. Native ads and purchases load only inside the app. `npm run ios` and `npm run android` rebuild and copy it into ios/ and
 * android/ (docs/PHONES.md).
 *
 * The iOS bundle carries the optional account/cloud backend; guest play remains available.
 */
const config: CapacitorConfig = {
  appId: 'com.calynx.blockyleague',
  appName: 'Blocky League',
  // (BL_WEBDIR: scripts/phone-lab.mjs puts its own build into a copy of the app.)
  webDir: (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BL_WEBDIR || 'dist-ios',
  // The splash's grey, so nothing flashes white between the launch screen and the game's own loading screen.
  backgroundColor: '#35373b',
  // The game is full screen and handles the notch itself on Android too.
  plugins: { SystemBars: { hidden: true, initialViewportFitValueHint: 'cover' } },
  ios: {
    // The page handles the notch itself (viewport-fit=cover and safe-area insets), and never scrolls or bounces.
    contentInset: 'never',
    scrollEnabled: false,
    allowsLinkPreview: false,
  },
};

export default config;
