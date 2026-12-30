import { computed, onMounted, watch } from 'vue';
import { useSettings } from '@frappe-local/renderer/composables/data/useSettings';
import { useIpc } from '@frappe-local/renderer/composables/system/useIpc';
import { useColorScheme } from 'frappe-ui';

export type ThemeMode = 'light' | 'dark' | 'system';

let latestThemeRequestId = 0;

export const useTheme = () => {
  const { form, configured, originalSettings, refresh } = useSettings();
  const { setColorScheme } = useColorScheme();
  const ipc = useIpc();

  const theme = computed<ThemeMode>(() => (form.value?.theme as ThemeMode) ?? 'system');

  const setTheme = async (nextTheme: ThemeMode) => {
    const requestId = ++latestThemeRequestId;
    const previousTheme = theme.value;
    setColorScheme(nextTheme);
    try {
      const saved = await ipc.setSettings({ theme: nextTheme });
      if (requestId !== latestThemeRequestId) return;
      if (originalSettings.value) {
        originalSettings.value = { ...originalSettings.value, theme: saved.theme };
      }
      form.value = { ...form.value, theme: saved.theme };
      configured.value = true;
    } catch {
      if (requestId !== latestThemeRequestId) return;
      // Revert visual scheme if persisting fails
      setColorScheme(previousTheme);
    }
  };

  onMounted(() => {
    // Initial fetch to get the current settings
    if (!configured.value) {
      void refresh();
    }

    // Apply initial theme from Electron settings instead of localStorage
    setColorScheme(theme.value);
  });

  // Keep frappe-ui theme in sync if settings change externally
  watch(
    () => form.value?.theme,
    (newTheme) => {
      setColorScheme((newTheme as ThemeMode) ?? 'system');
    }
  );

  return {
    theme,
    setTheme,
  };
};
