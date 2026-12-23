// Keep a usable loading screen even if the game bundle fails to download or WebGL cannot initialize.

/** (A literal check, as in platform/native.ts: a portal build folds it to false and carries no word of the apps.) */
const APP = !import.meta.env.VITE_PORTAL || import.meta.env.VITE_PORTAL === 'none';

/** 'ios' or 'android' in the app, '' in a browser. */
function shell(): string {
  const host = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } };
  return host.Capacitor?.isNativePlatform?.() ? (host.Capacitor.getPlatform?.() ?? '') : '';
}

/**
 * The oldest Android web view the game runs on: its layout needs container queries, dvh and color-mix. A phone gets a
 * newer one from Google Play, so an older one is told that instead of a broken game (Android 11 as it shipped has 83).
 */
const OLDEST_WEB_VIEW = 111;

function webViewTooOld(): boolean {
  const version = Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0);
  return shell() === 'android' && version > 0 && version < OLDEST_WEB_VIEW;
}

function stop(why: string, label: string, go: () => void): void {
  const boot = document.getElementById('boot');
  const status = document.getElementById('boot-status');
  if (!boot || !status) return;
  boot.classList.remove('gone');
  boot.classList.add('failed');
  boot.setAttribute('aria-busy', 'false');
  status.textContent = why;
  const button = document.createElement('button');
  button.className = 'boot-retry';
  button.textContent = label;
  button.addEventListener('click', go);
  status.append(button);
}

if (APP && webViewTooOld()) {
  stop('Your phone needs a quick update first. In Google Play, update Android System WebView and Google Chrome, then open Blocky League again.',
    'OPEN GOOGLE PLAY', () => { location.href = 'https://play.google.com/store/apps/details?id=com.google.android.webview'; });
} else {
  void import('./main').then(({ ready }) => ready).catch((error: unknown) => {
    console.error('Blocky League could not start:', error);
    stop(APP && shell()
      ? 'The game could not start. Check your connection and try again. If it keeps happening, restart your phone.'
      : 'The game could not start. Check your connection and try reloading. If it keeps happening, use a browser with WebGL enabled.',
    'RELOAD GAME', () => location.reload());
  });
}
