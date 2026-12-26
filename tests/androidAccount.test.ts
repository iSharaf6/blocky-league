import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSave } from '../src/core/save';

/** The ACCOUNT screen inside the Android app: nothing of Apple's on it, and Google only once the server has it on. */
const on = vi.hoisted(() => ({ platform: 'android', user: null as { name: string; provider: string; auto?: boolean } | null, providers: null as { google?: boolean; apple?: boolean } | null }));
vi.mock('../src/platform/cloud', () => ({
  PROVIDER_LABEL: { google: 'Google', apple: 'Apple', github: 'GitHub' },
  cloudAvailable: () => true, cloudSession: () => null, cloudUser: () => on.user, authProviders: () => on.providers,
  cloudStatus: () => ({ busy: false, offline: false, paused: false, lastError: null, pending: false, lastSynced: null }),
  onCloudChange: () => () => {}, refreshAuthProviders: async () => null,
}));
vi.mock('../src/platform/signin', () => ({}));
vi.mock('../src/platform/invite', () => ({ shareInvite: () => {} }));
vi.mock('../src/platform/native', () => ({ inNativeApp: () => on.platform !== '', nativePlatform: () => on.platform }));
vi.mock('../src/audio/sfx', () => ({ sfx: { click: () => {} } }));
import { openAccountPanel } from '../src/ui/account';

class TestElement extends EventTarget {
  innerHTML = '';
  className = '';
  children: TestElement[] = [];
  private panel: TestElement | null = null;
  querySelector(selector: string): TestElement | null { return selector === 'input' ? null : (this.panel ??= new TestElement()); }
  appendChild(el: TestElement) { this.children.push(el); }
  remove() {}
}
let ui: TestElement;
const screen = (): string => {
  openAccountPanel({ save: defaultSave(), persist: () => {}, reload: () => {} }, () => {});
  return ui.children.at(-1)!.querySelector('.panel')!.innerHTML;
};

beforeEach(() => {
  Object.assign(on, { platform: 'android', user: null, providers: null });
  ui = new TestElement();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', { getElementById: () => ui, createElement: () => new TestElement() });
});
afterEach(() => vi.unstubAllGlobals());

describe('the ACCOUNT screen on Android', () => {
  it('has nothing of Apple on it, signed out or backed up', () => {
    for (const user of [null, { name: 'x', provider: 'device', auto: true }]) {
      for (const providers of [null, { google: false, apple: false }, { google: true, apple: false }]) {
        Object.assign(on, { user, providers });
        expect(screen()).not.toMatch(/apple|game center|not available/i);
      }
    }
  });

  it('offers Google only once the server has it on, and this device always', () => {
    on.providers = { google: false, apple: false };
    expect(screen()).not.toContain('GOOGLE');
    expect(screen()).toContain('BACK UP THIS DEVICE');
    on.providers = { google: true, apple: false };
    expect(screen()).toContain('SIGN IN WITH GOOGLE');
    expect(screen()).toContain('BACK UP THIS DEVICE');
  });

  it('leaves the iPhone screen as it was', () => {
    Object.assign(on, { platform: 'ios', providers: { google: false, apple: true } });
    expect(screen()).toContain('SIGN IN WITH APPLE');
    expect(screen()).toContain('USE GAME CENTER / THIS DEVICE');
  });
});
