/**
 * The phone apps are played online (src/platform/reach.ts, online.ts canStart, ui/connect.ts withNet): no match kicks off
 * without a connection, a browser and the portals are never asked, and nothing is spent before the check.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REACH_AGAIN_MS, REACH_FRESH_MS, REACH_LOOK_MS, REACH_WAIT_MS, _resetReachForTests, checkNet, netRule, netUp, onNet } from '../src/platform/reach';
import { _resetOnlineForTests, canStart, gateNow, gateOf, gateWhy, onGateChange, type Gate } from '../src/platform/online';
import { _resetForTests, _setEnvForTests } from '../src/platform/cloud';

const KINDS = ['quick', 'playnow', 'basics', 'career', 'cup', 'run', 'moment', undefined];
let nav: { onLine: boolean };
let win: EventTarget & { Capacitor?: unknown };
let net: 'up' | 'down' | 'hangs';
let get: ReturnType<typeof vi.fn>;

const flip = (onLine: boolean): void => {
  nav.onLine = onLine;
  win.dispatchEvent(new Event(onLine ? 'online' : 'offline'));
};
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('VITE_PORTAL', 'none');
  _resetForTests();
  _resetOnlineForTests();
  _resetReachForTests();
  _setEnvForTests({});
  nav = { onLine: true };
  win = Object.assign(new EventTarget(), { Capacitor: { isNativePlatform: () => true } });
  net = 'up';
  get = vi.fn((_url: string, o: { signal: AbortSignal }) => (net === 'up' ? Promise.resolve({})
    : net === 'down' ? Promise.reject(new TypeError('Load failed'))
      : new Promise((_r, no) => o.signal.addEventListener('abort', () => no(new Error('aborted'))))));
  vi.stubGlobal('window', win);
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('fetch', get);
});
afterEach(() => {
  _resetReachForTests();
  _resetOnlineForTests();
  _resetForTests();
  _setEnvForTests(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('where it applies', () => {
  it('a browser and the portals are never asked, never gated and send nothing', async () => {
    win.Capacitor = undefined;
    nav.onLine = false;
    net = 'down';
    expect(netRule()).toBe(false);
    expect(netUp()).toBe(true);
    expect(await checkNet(true)).toBe(true);
    for (const k of KINDS) expect(canStart(k)).toBe(true);
    vi.stubEnv('VITE_PORTAL', 'crazygames');
    win.Capacitor = { isNativePlatform: () => true };
    expect(netRule()).toBe(false);
    expect(canStart('quick')).toBe(true);
    expect(get).not.toHaveBeenCalled();
  });
});

describe('in the phone apps', () => {
  it('connected: everything plays, with no account', async () => {
    expect(await checkNet(true)).toBe(true);
    for (const k of KINDS) expect(canStart(k)).toBe(true);
    expect(gateNow()).toBe('open');
  });

  it('airplane mode: nothing kicks off, at once, not even a quick match or the basics', () => {
    nav.onLine = false;
    for (const k of KINDS) expect(canStart(k)).toBe(false);
    expect(gateNow()).toBe('connect');
    expect(gateWhy()).toBe('offline');
  });

  it('dropped while playing: the next kick-off waits with no grace, and opens by itself when it is back', async () => {
    const seen: Gate[] = [];
    onGateChange((g) => seen.push(g));
    expect(canStart('career')).toBe(true);
    net = 'down';
    flip(false);
    expect(canStart('career')).toBe(false);
    net = 'up';
    flip(true);
    await settle();
    expect(canStart('career')).toBe(true);
    expect(seen).toEqual(['connect', 'open']);
  });

  it('mobile data switched off for this game alone (the phone still says online): found out, after asking twice', async () => {
    net = 'down';
    const asked = checkNet(true);
    await settle(REACH_AGAIN_MS - 1);
    expect(canStart('quick')).toBe(true);
    await settle(1);
    expect(await asked).toBe(false);
    expect(canStart('quick')).toBe(false);
    // Google's page, then Apple's, twice.
    expect(get).toHaveBeenCalledTimes(4);
  });

  it('a WiFi that leads nowhere counts as none once the wait is over', async () => {
    net = 'hangs';
    const asked = checkNet(true);
    await settle(REACH_WAIT_MS * 4 + REACH_AGAIN_MS);
    expect(await asked).toBe(false);
    expect(netUp()).toBe(false);
  });

  it('one blip stops nobody', async () => {
    get.mockImplementationOnce(() => Promise.reject(new Error('x'))).mockImplementationOnce(() => Promise.reject(new Error('x')));
    const seen: boolean[] = [];
    onNet((up) => seen.push(up));
    const asked = checkNet(true);
    await settle(REACH_AGAIN_MS);
    expect(await asked).toBe(true);
    expect(seen).toEqual([]);
  });

  it('Google blocked on this network: Apple answers, and that is a connection', async () => {
    get.mockImplementation((url: string) => (url.includes('gstatic') ? Promise.reject(new Error('blocked')) : Promise.resolve({})));
    expect(await checkNet(true)).toBe(true);
  });

  it('never stuck: a phone that goes on saying offline is found to be back within seconds', async () => {
    net = 'down';
    flip(false);
    expect(netUp()).toBe(false);
    await settle(REACH_LOOK_MS);
    expect(netUp()).toBe(false);
    net = 'up';
    await settle(REACH_LOOK_MS + 10);
    expect(nav.onLine).toBe(false);
    expect(netUp()).toBe(true);
    // And then it stops asking.
    const n = get.mock.calls.length;
    await settle(REACH_LOOK_MS * 5);
    expect(get).toHaveBeenCalledTimes(n);
  });

  it('asks at most once a minute while all is well, and sends nothing about the player', async () => {
    await checkNet();
    await checkNet();
    expect(get).toHaveBeenCalledTimes(1);
    await settle(REACH_FRESH_MS);
    await checkNet();
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[0][1]).toMatchObject({ mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
  });
});

describe('gateOf', () => {
  it('cut off shuts it whatever the rest says', () => {
    const f = { required: false, online: true, signedIn: true, connecting: false, droppedAt: null, now: 0 };
    expect(gateOf(f)).toBe('open');
    expect(gateOf({ ...f, cutOff: true })).toBe('connect');
    expect(gateOf({ ...f, required: true, cutOff: true })).toBe('connect');
  });
});
