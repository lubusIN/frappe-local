import { app, Menu, Tray, BrowserWindow, nativeImage } from 'electron';

let tray: Tray | null = null;
let currentMainWindow: BrowserWindow | null = null;

const getActiveWindow = (): BrowserWindow | null => {
  if (currentMainWindow && !currentMainWindow.isDestroyed()) {
    return currentMainWindow;
  }
  const fallback = BrowserWindow.getAllWindows().find((win) => !win.isDestroyed()) ?? null;
  currentMainWindow = fallback;
  return fallback;
};

export function setupTray(appIconPath: string, mainWindow: BrowserWindow) {
  currentMainWindow = mainWindow;
  if (tray) {
    return tray;
  }

  // Use the same icon that the app uses, but resize it appropriately for a tray icon
  const icon = nativeImage.createFromPath(appIconPath).resize({ width: 32, height: 32 });
  tray = new Tray(icon);
  
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open Frappe Local',
      click: () => {
        const win = getActiveWindow();
        if (win) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Frappe Local',
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setToolTip('Frappe Local');

  tray.on('right-click', () => {
    tray?.popUpContextMenu(contextMenu);
  });

  tray.on('click', () => {
    const win = getActiveWindow();
    if (win) {
      if (win.isVisible()) {
        win.hide();
      } else {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      }
    }
  });

  return tray;
}
