import type { AppCatalogItem, CreateCustomAppInput, DiagnosticsReport, TaskProgressEvent, UpdateCustomAppInput } from '@frappe-local/shared/domain';

export const ipcChannels = {
  appHealthCheck: 'app:health:check',
  updateCheckNow: 'update:check-now',
  updateAvailable: 'update:available',
  updateDownload: 'update:download',
  updateInstall: 'update:install',
  updateDownloaded: 'update:downloaded',
  updateDownloading: 'update:downloading',
  updateError: 'update:error',
  catalogList: 'catalog:list',
  catalogSync: 'catalog:sync',
  diagnosticsRun: 'diagnostics:run',
  diagnosticsGetLast: 'diagnostics:get-last',
  diagnosticsUpdated: 'diagnostics:updated',
  diagnosticsResetDevState: 'diagnostics:reset-dev-state',
  runtimeFix: 'runtime:fix',
  catalogFindById: 'catalog:find-by-id',
  catalogSearch: 'catalog:search',
  catalogValidateBrewery: 'catalog:validate-brewery',
  catalogSyncBrewery: 'catalog:sync-brewery',
  customAppsList: 'custom-apps:list',
  customAppsCreate: 'custom-apps:create',
  customAppsUpdate: 'custom-apps:update',
  customAppsDelete: 'custom-apps:delete',
  customAppsExtract: 'custom-apps:extract',
  customAppsExport: 'custom-apps:export',
  customAppsOpenFolder: 'custom-apps:open-folder',
  appsCheckUsage: 'apps:check-usage',
  appsCheckExistingFolder: 'apps:check-existing-folder',
  benchesList: 'benches:list',
  benchesPickFolder: 'benches:pick-folder',
  benchesCreate: 'benches:create',
  benchesBuild: 'benches:build',
  benchesUpdateApps: 'benches:update-apps',
  benchesUpdate: 'benches:update',
  benchesDelete: 'benches:delete',
  benchesLogs: 'benches:logs',
  benchesOpenFolder: 'benches:open-folder',
  benchesOpenShell: 'benches:open-shell',
  benchesOpenInEditor: 'benches:open-in-editor',
  appsOpenInEditor: 'apps:open-in-editor',
  benchesCleanSites: 'benches:clean-sites',
  sitesList: 'sites:list',
  sitesCreate: 'sites:create',
  sitesUpdate: 'sites:update',
  sitesDelete: 'sites:delete',
  sitesCleanCache: 'sites:clean-cache',
  sitesMigrate: 'sites:migrate',
  sitesLogs: 'sites:logs',
  sitesOpenFolder: 'sites:open-folder',
  sitesOpenShell: 'sites:open-shell',
  sitesOpenExternal: 'sites:open-external',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  systemResourcesGet: 'system:resources:get',

  taskRunnerSubscribe: 'task-runner:subscribe',
  taskRunnerUnsubscribe: 'task-runner:unsubscribe',
  taskRunnerProgressEvent: 'task-runner:progress-event',
  taskRunnerReadLog: 'task-runner:read-log',
  taskRunnerCancelTask: 'task-runner:cancel-task',
  utilsPathExists: 'utils:path-exists',
  utilsOpenExternal: 'utils:open-external',
  utilsCheckGithubRepoVisibility: 'utils:check-github-repo-visibility',
  utilsGetAvailableTerminals: 'utils:get-available-terminals',
  utilsCheckEditorInstalled: 'utils:check-editor-installed',
  uiReady: 'app:ui-ready',
  frontDoorStatus: 'app:front-door-status',
  appLifecycleState: 'app:lifecycle-state',
} as const;

export type AppHealthResponse = {
  readonly appName: string;
  readonly platform: string;
  readonly nodeVersion: string;
  readonly electronVersion: string;
  readonly timestamp: string;
};

export type UpdateCheckResult = {
  readonly checkedAt: string;
  readonly source: 'manual';
  readonly status: 'not-configured' | 'update-available' | 'up-to-date' | 'error';
  readonly message: string;
};

export type DiagnosticsRunResponse = DiagnosticsReport;
export type DiagnosticsGetLastResponse = DiagnosticsReport | null;

export type CatalogAppItem = AppCatalogItem;

export type CustomAppListItem = {
  readonly id: string;
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly type: 'github' | 'local';
  readonly source: string;
  readonly branch?: string;
  readonly installBranches?: Record<string, string>;
  readonly requiredApps?: string[];
  readonly releases?: ExtractedCustomAppRelease[];
  readonly compatibility?: {
    readonly minimumFrappeVersion?: string;
    readonly maximumFrappeVersion?: string;
    readonly supportedBenchVersions?: string[];
    readonly frappeCoreByBranch?: Record<string, string>;
  };
  readonly icon?: string;
  readonly license?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
};

export type ExtractedCustomAppRelease = {
  readonly version: string;
  readonly branch: string;
  readonly commit: string;
  readonly frappe_core: string;
  readonly dependencies?: Record<string, string>;
  readonly channel: 'stable' | 'beta' | 'nightly';
};

export type ExtractedCustomAppMetadata = {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly icon?: string;
  readonly branch?: string;
  readonly license?: string;
  readonly requiredApps?: string[];
  readonly installBranches?: Record<string, string>;
  readonly releases?: ExtractedCustomAppRelease[];
  readonly compatibility?: {
    readonly minimumFrappeVersion?: string;
    readonly maximumFrappeVersion?: string;
    readonly supportedBenchVersions?: string[];
    readonly frappeCoreByBranch?: Record<string, string>;
  };
};

export type AppUsageResult = {
  readonly inUse: boolean;
  readonly benches: string[];
  readonly sites: string[];
};

export type InstalledAppMeta = {
  readonly version?: string;
  readonly branch?: string;
  readonly commit?: string;
};

export type BenchListItem = {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly frappeVersion: string;
  readonly httpPort?: number;
  readonly status: 'queued' | 'running' | 'stopped' | 'success' | 'failure';
  readonly appCount: number;
  readonly apps: string[];
  readonly installedAppMeta?: Record<string, InstalledAppMeta>;
  readonly frappeLatestByBranch?: Record<string, { version: string; commit: string }>;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type LifecycleLogItem = {
  readonly id: string;
  readonly entityId: string;
  readonly level: 'info' | 'error';
  readonly message: string;
  readonly timestamp: string;
};

export type BenchCreateInput = {
  readonly name: string;
  readonly path: string;
  readonly frappeVersion: string;
  readonly httpPort?: number;
  readonly siteName: string;

  readonly apps: string[];
};

export type BenchUpdateInput = {
  readonly name?: string;
  readonly path?: string;
  readonly frappeVersion?: string;
  readonly httpPort?: number;

  readonly status?: 'queued' | 'running' | 'stopped' | 'success' | 'failure';
  readonly apps?: string[];
  readonly overwriteApps?: string[];
};

export type SiteListItem = {
  readonly id: string;
  readonly name: string;
  readonly benchId: string;
  readonly status: 'queued' | 'ready' | 'failure';
  readonly path: string;
  readonly appCount: number;
  readonly apps?: string[];
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type SiteCreateInput = {
  readonly name: string;
  readonly benchId: string;
  readonly path: string;
  readonly apps: string[];
};

export type SiteUpdateInput = {
  readonly name?: string;
  readonly benchId?: string;
  readonly path?: string;
  readonly status?: 'queued' | 'ready' | 'failure';
  readonly apps?: string[];
  readonly overwriteApps?: string[];
};

export type SettingsItem = {
  readonly defaultFrappeVersion: string;
  readonly storagePath: string;
  readonly editorPreference: string;
  readonly terminalPreference: string;
  readonly updateChannel: 'stable' | 'dev';
  readonly autoUpdateEnabled: boolean;
  readonly sidebarCompact: boolean;
  readonly podmanMemoryMb: number;
  readonly shareSshKeys: boolean;
  readonly theme: 'system' | 'light' | 'dark';
  readonly breweryUrl: string;
};

export type SystemResources = {
  readonly totalMemoryMb: number;
  readonly recommendedPodmanMemoryMb: number;
  readonly podmanMachineRequired: boolean;
};

export type AvailableTerminal = {
  readonly id: string;
  readonly name: string;
};

export type AppLifecycleStateEvent = {
  readonly state: 'starting' | 'ready' | 'stopping' | 'resetting';
  readonly message?: string;
};

export type RendererBridge = {
  readonly checkAppHealth: () => Promise<AppHealthResponse>;

  readonly checkForUpdates: () => Promise<UpdateCheckResult>;
  readonly downloadUpdate: () => Promise<void>;
  readonly installUpdate: () => Promise<void>;
  readonly onUpdateAvailable: (listener: (version: string) => void) => () => void;
  readonly onUpdateDownloading: (listener: () => void) => () => void;
  readonly onUpdateDownloaded: (listener: (version: string) => void) => () => void;
  readonly onUpdateError: (listener: (error: string) => void) => () => void;
  readonly runDiagnostics: () => Promise<DiagnosticsReport>;
  readonly getLastDiagnosticsReport: () => Promise<DiagnosticsReport | null>;
  readonly onDiagnosticsUpdated: (listener: (report: DiagnosticsReport) => void) => () => void;
  readonly resetDevState: () => Promise<boolean>;
  readonly fixRuntime: (checkType: string) => Promise<boolean | string>;
  readonly listCatalog: () => Promise<CatalogAppItem[]>;
  readonly syncCatalog: (apps: CatalogAppItem[]) => Promise<boolean>;
  readonly findCatalogItem: (id: string) => Promise<CatalogAppItem | null>;
  readonly searchCatalog: (query: string) => Promise<CatalogAppItem[]>;
  readonly validateBreweryUrl: (url: string) => Promise<{ valid: boolean; error?: string; appCount?: number }>;
  readonly syncBreweryCatalog: (url?: string) => Promise<{ success: boolean; error?: string; appCount?: number }>;
  readonly listCustomApps: () => Promise<CustomAppListItem[]>;
  readonly createCustomApp: (input: CreateCustomAppInput) => Promise<CustomAppListItem>;
  readonly updateCustomApp: (id: string, input: UpdateCustomAppInput) => Promise<CustomAppListItem | null>;
  readonly deleteCustomApp: (id: string) => Promise<boolean>;
  readonly extractCustomApp: (type: 'github' | 'local', source: string) => Promise<ExtractedCustomAppMetadata>;
  readonly exportCustomApps: (jsonContent: string) => Promise<{ canceled: boolean; filePath?: string }>;
  readonly openCustomAppFolder: (id: string) => Promise<boolean>;
  readonly checkAppUsage: (identifiers: string[], benchId?: string) => Promise<AppUsageResult>;
  readonly checkExistingAppFolder: (benchId: string, appId: string) => Promise<string | null>;
  readonly listBenches: () => Promise<BenchListItem[]>;
  readonly pickBenchFolder: () => Promise<string | null>;
  readonly createBench: (input: BenchCreateInput) => Promise<BenchListItem>;
  readonly updateBench: (id: string, input: BenchUpdateInput) => Promise<BenchListItem | null>;
  readonly deleteBench: (id: string) => Promise<boolean>;
  readonly listBenchLogs: (id: string) => Promise<LifecycleLogItem[]>;
  readonly openBenchFolder: (id: string) => Promise<boolean>;
  readonly openBenchShell: (id: string) => Promise<boolean>;
  readonly openBenchInEditor: (id: string, inContainer: boolean) => Promise<boolean>;
  readonly openAppInEditor: (benchId: string | null, appName: string, inContainer: boolean) => Promise<boolean>;

  readonly buildBench: (id: string) => Promise<boolean>;
  readonly updateBenchApps: (id: string, apps?: string[]) => Promise<boolean>;
  readonly cleanBenchSites: (id: string) => Promise<boolean>;
  readonly listSites: () => Promise<SiteListItem[]>;
  readonly createSite: (input: SiteCreateInput) => Promise<SiteListItem>;
  readonly updateSite: (id: string, input: SiteUpdateInput) => Promise<SiteListItem | null>;
  readonly deleteSite: (id: string) => Promise<boolean>;
  readonly cleanSiteCache: (id: string) => Promise<boolean>;
  readonly migrateSite: (id: string) => Promise<boolean>;
  readonly listSiteLogs: (id: string) => Promise<LifecycleLogItem[]>;
  readonly openSiteFolder: (id: string) => Promise<boolean>;
  readonly openSiteShell: (id: string) => Promise<boolean>;
  readonly openSiteExternal: (id: string, pathname?: string) => Promise<boolean>;
  readonly getSettings: () => Promise<SettingsItem | null>;
  readonly setSettings: (settings: Partial<SettingsItem>) => Promise<SettingsItem>;
  readonly getSystemResources: () => Promise<SystemResources>;

  readonly subscribeTaskRunnerEvents: () => Promise<boolean>;
  readonly unsubscribeTaskRunnerEvents: () => Promise<boolean>;
  readonly readTaskLog: (taskId: string) => Promise<string>;
  readonly cancelTask: (taskId: string) => Promise<boolean>;
  readonly onTaskRunnerProgress: (listener: (event: TaskProgressEvent) => void) => () => void;
  readonly pathExists: (path: string) => Promise<boolean>;
  readonly openExternal: (url: string) => Promise<boolean>;
  readonly checkGithubRepoVisibility: (url: string) => Promise<boolean>;
  readonly getAvailableTerminals: () => Promise<AvailableTerminal[]>;
  readonly checkEditorInstalled: (commandName?: string) => Promise<boolean>;
  readonly uiReady: () => Promise<void>;
  readonly getFrontDoorStatus: () => Promise<{ available: boolean; secure: boolean }>;
  readonly onAppLifecycleStateChange: (listener: (event: AppLifecycleStateEvent) => void) => () => void;
};

export const isAppHealthResponse = (value: unknown): value is AppHealthResponse => {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Record<string, unknown>;

  return (
    typeof candidate.appName === 'string' &&
    typeof candidate.platform === 'string' &&
    typeof candidate.nodeVersion === 'string' &&
    typeof candidate.electronVersion === 'string' &&
    typeof candidate.timestamp === 'string'
  );
};
