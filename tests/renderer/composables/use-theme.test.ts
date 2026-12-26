/// <reference lib="dom" />

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { DEFAULT_SETTINGS, type Settings } from '../../../src/shared/domain';
import type { RendererBridge } from '../../../src/shared/core/ipc';

const setColorSchemeMock = vi.fn();

vi.mock('frappe-ui', () => ({
  useColorScheme: () => ({
    setColorScheme: setColorSchemeMock,
  }),
}));

vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>();
  return {
    ...actual,
    onMounted: vi.fn(),
  };
});

const installBridge = (bridge: Partial<RendererBridge>): void => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      frappeLocal: bridge,
    },
  });
};

const makeSettings = (overrides: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  ...overrides,
});

describe('useTheme', () => {
  beforeEach(() => {
    setColorSchemeMock.mockReset();
    vi.resetModules();
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'window');
  });

  it('applies the color scheme immediately and persists theme while keeping shared settings in sync', async () => {
    let resolveSave: (settings: Settings) => void = () => undefined;
    const setSettings = vi.fn(
      () =>
        new Promise<Settings>((resolve) => {
          resolveSave = resolve;
        })
    );
    installBridge({ setSettings });

    const { useSettings } = await import('../../../src/renderer/composables/data/useSettings');
    const { useTheme } = await import('../../../src/renderer/composables/system/useTheme');

    const scope = effectScope();
    const settings = useSettings();
    settings.form.value = makeSettings({ theme: 'light' });
    settings.originalSettings.value = makeSettings({ theme: 'light' });

    const { theme, setTheme } = scope.run(() => useTheme())!;

    const promise = setTheme('dark');

    // Visual update happens immediately before IPC resolves.
    expect(setColorSchemeMock).toHaveBeenCalledWith('dark');
    expect(setSettings).toHaveBeenCalledWith(expect.objectContaining({ theme: 'dark' }));

    // Resolve IPC save and confirm shared form + originalSettings are kept in sync.
    const saved = makeSettings({ theme: 'dark' });
    resolveSave(saved);
    await promise;

    expect(theme.value).toBe('dark');
    expect(settings.form.value.theme).toBe('dark');
    expect(settings.originalSettings.value?.theme).toBe('dark');
    expect(settings.configured.value).toBe(true);

    scope.stop();
  });

  it('reverts the color scheme if persisting the theme fails', async () => {
    const setSettings = vi.fn(async () => {
      throw new Error('IPC failure');
    });
    installBridge({ setSettings });

    const { useSettings } = await import('../../../src/renderer/composables/data/useSettings');
    const { useTheme } = await import('../../../src/renderer/composables/system/useTheme');

    const scope = effectScope();
    const settings = useSettings();
    settings.form.value = makeSettings({ theme: 'light' });
    settings.originalSettings.value = makeSettings({ theme: 'light' });

    const { theme, setTheme } = scope.run(() => useTheme())!;

    await setTheme('dark');

    expect(setColorSchemeMock).toHaveBeenNthCalledWith(1, 'dark');
    expect(setColorSchemeMock).toHaveBeenNthCalledWith(2, 'light');
    expect(theme.value).toBe('light');
    expect(settings.form.value.theme).toBe('light');
    expect(settings.originalSettings.value?.theme).toBe('light');

    scope.stop();
  });

  it('syncs the color scheme when shared settings theme changes externally', async () => {
    installBridge({});

    const { useSettings } = await import('../../../src/renderer/composables/data/useSettings');
    const { useTheme } = await import('../../../src/renderer/composables/system/useTheme');

    const scope = effectScope();
    const settings = useSettings();
    settings.form.value = makeSettings({ theme: 'system' });

    scope.run(() => useTheme());
    settings.form.value.theme = 'dark';
    await nextTick();

    expect(setColorSchemeMock).toHaveBeenCalledWith('dark');

    scope.stop();
  });
});
