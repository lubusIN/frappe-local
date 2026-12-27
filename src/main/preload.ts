import { contextBridge, ipcRenderer } from 'electron';
import type { CreateCustomAppInput, DiagnosticsReport, UpdateCustomAppInput } from '@frappe-local/shared/domain';
import type { RendererBridge } from '@frappe-local/shared/core';
import { ipcChannels } from '@frappe-local/shared/core';

const rendererBridge: RendererBridge = {
	checkAppHealth: async () => ipcRenderer.invoke(ipcChannels.appHealthCheck),

	checkForUpdates: async () => ipcRenderer.invoke(ipcChannels.updateCheckNow),
	downloadUpdate: async () => ipcRenderer.invoke(ipcChannels.updateDownload),
	installUpdate: async () => ipcRenderer.invoke(ipcChannels.updateInstall),
	onUpdateAvailable: (listener) => {
		const internalListener = (_event: unknown, version: string) => listener(version);
		ipcRenderer.on(ipcChannels.updateAvailable, internalListener);
		return () => ipcRenderer.removeListener(ipcChannels.updateAvailable, internalListener);
	},
	onUpdateDownloading: (listener) => {
		const internalListener = () => listener();
		ipcRenderer.on(ipcChannels.updateDownloading, internalListener);
		return () => ipcRenderer.removeListener(ipcChannels.updateDownloading, internalListener);
	},
	onUpdateDownloaded: (listener) => {
		const internalListener = (_event: unknown, version: string) => listener(version);
		ipcRenderer.on(ipcChannels.updateDownloaded, internalListener);
		return () => ipcRenderer.removeListener(ipcChannels.updateDownloaded, internalListener);
	},
	onUpdateError: (listener) => {
		const internalListener = (_event: unknown, error: string) => listener(error);
		ipcRenderer.on(ipcChannels.updateError, internalListener);
		return () => ipcRenderer.removeListener(ipcChannels.updateError, internalListener);
	},
	runDiagnostics: async () => ipcRenderer.invoke(ipcChannels.diagnosticsRun),
	getLastDiagnosticsReport: async () => ipcRenderer.invoke(ipcChannels.diagnosticsGetLast),
	onDiagnosticsUpdated: (listener) => {
		const internalListener = (_event: unknown, report: DiagnosticsReport) => listener(report);
		ipcRenderer.on(ipcChannels.diagnosticsUpdated, internalListener);
		return () => ipcRenderer.removeListener(ipcChannels.diagnosticsUpdated, internalListener);
	},
	resetDevState: async () => ipcRenderer.invoke(ipcChannels.diagnosticsResetDevState),
	fixRuntime: async (checkType) => ipcRenderer.invoke(ipcChannels.runtimeFix, checkType),
	listCatalog: async () => ipcRenderer.invoke(ipcChannels.catalogList),
	findCatalogItem: async (id: string) => ipcRenderer.invoke(ipcChannels.catalogFindById, id),
	searchCatalog: async (query: string) => ipcRenderer.invoke(ipcChannels.catalogSearch, query),
	listCustomApps: async () => ipcRenderer.invoke(ipcChannels.customAppsList),
	createCustomApp: async (input: CreateCustomAppInput) => ipcRenderer.invoke(ipcChannels.customAppsCreate, input),
	updateCustomApp: async (id: string, input: UpdateCustomAppInput) => ipcRenderer.invoke(ipcChannels.customAppsUpdate, id, input),
	deleteCustomApp: async (id: string) => ipcRenderer.invoke(ipcChannels.customAppsDelete, id),
	extractCustomApp: async (type: 'github' | 'local', source: string) => ipcRenderer.invoke(ipcChannels.customAppsExtract, type, source),
	exportCustomApps: async (jsonContent: string) => ipcRenderer.invoke(ipcChannels.customAppsExport, jsonContent),
	openCustomAppFolder: async (id: string) => ipcRenderer.invoke(ipcChannels.customAppsOpenFolder, id),
	checkAppUsage: async (identifiers: string[], benchId?: string) => ipcRenderer.invoke(ipcChannels.appsCheckUsage, identifiers, benchId),
	checkExistingAppFolder: async (benchId: string, appId: string) => ipcRenderer.invoke(ipcChannels.appsCheckExistingFolder, benchId, appId),
	listBenches: async () => ipcRenderer.invoke(ipcChannels.benchesList),
	pickBenchFolder: async () => ipcRenderer.invoke(ipcChannels.benchesPickFolder),
	createBench: async (input) => ipcRenderer.invoke(ipcChannels.benchesCreate, input),
	updateBench: async (id, input) => ipcRenderer.invoke(ipcChannels.benchesUpdate, id, input),
	deleteBench: async (id) => ipcRenderer.invoke(ipcChannels.benchesDelete, id),
	listBenchLogs: async (id) => ipcRenderer.invoke(ipcChannels.benchesLogs, id),
	openBenchFolder: async (id) => ipcRenderer.invoke(ipcChannels.benchesOpenFolder, id),
	openBenchShell: async (id) => ipcRenderer.invoke(ipcChannels.benchesOpenShell, id),
	openBenchInEditor: async (id, inContainer) => ipcRenderer.invoke(ipcChannels.benchesOpenInEditor, id, inContainer),
	openAppInEditor: async (benchId, appName, inContainer) => ipcRenderer.invoke(ipcChannels.appsOpenInEditor, benchId, appName, inContainer),
	buildBench: async (id) => ipcRenderer.invoke(ipcChannels.benchesBuild, id),
	updateBenchApps: async (id, apps) => ipcRenderer.invoke(ipcChannels.benchesUpdateApps, id, apps),
	cleanBenchSites: async (id) => ipcRenderer.invoke(ipcChannels.benchesCleanSites, id),
	listSites: async () => ipcRenderer.invoke(ipcChannels.sitesList),
	createSite: async (input) => ipcRenderer.invoke(ipcChannels.sitesCreate, input),
	updateSite: async (id, input) => ipcRenderer.invoke(ipcChannels.sitesUpdate, id, input),
	deleteSite: async (id) => ipcRenderer.invoke(ipcChannels.sitesDelete, id),
	cleanSiteCache: async (id) => ipcRenderer.invoke(ipcChannels.sitesCleanCache, id),
	migrateSite: async (id) => ipcRenderer.invoke(ipcChannels.sitesMigrate, id),
	listSiteLogs: async (id) => ipcRenderer.invoke(ipcChannels.sitesLogs, id),
	openSiteFolder: async (id) => ipcRenderer.invoke(ipcChannels.sitesOpenFolder, id),
	openSiteShell: async (id) => ipcRenderer.invoke(ipcChannels.sitesOpenShell, id),
	getSettings: async () => ipcRenderer.invoke(ipcChannels.settingsGet),
	setSettings: async (settings) => ipcRenderer.invoke(ipcChannels.settingsSet, settings),
	getSystemResources: async () => ipcRenderer.invoke(ipcChannels.systemResourcesGet),
	syncCatalog: async (apps) => ipcRenderer.invoke(ipcChannels.catalogSync, apps),
	validateBreweryUrl: async (url) => ipcRenderer.invoke(ipcChannels.catalogValidateBrewery, url),
	syncBreweryCatalog: async (url) => ipcRenderer.invoke(ipcChannels.catalogSyncBrewery, url),
	openSiteExternal: async (id, pathname) => ipcRenderer.invoke(ipcChannels.sitesOpenExternal, id, pathname),

	subscribeTaskRunnerEvents: async () => ipcRenderer.invoke(ipcChannels.taskRunnerSubscribe),
	unsubscribeTaskRunnerEvents: async () => ipcRenderer.invoke(ipcChannels.taskRunnerUnsubscribe),
	readTaskLog: async (taskId: string) => ipcRenderer.invoke(ipcChannels.taskRunnerReadLog, taskId),
	cancelTask: async (taskId: string) => ipcRenderer.invoke(ipcChannels.taskRunnerCancelTask, taskId),
	onTaskRunnerProgress: (listener) => {
		const handler = (_event: unknown, payload: unknown) => listener(payload as never);
		ipcRenderer.on(ipcChannels.taskRunnerProgressEvent, handler);
		return () => {
			ipcRenderer.removeListener(ipcChannels.taskRunnerProgressEvent, handler);
		};
	},
	pathExists: async (path: string) => ipcRenderer.invoke(ipcChannels.utilsPathExists, path),
	openExternal: async (url: string) => ipcRenderer.invoke(ipcChannels.utilsOpenExternal, url),
	checkGithubRepoVisibility: async (url: string) => ipcRenderer.invoke(ipcChannels.utilsCheckGithubRepoVisibility, url),
	getAvailableTerminals: async () => ipcRenderer.invoke(ipcChannels.utilsGetAvailableTerminals),
	checkEditorInstalled: async (commandName?: string) => ipcRenderer.invoke(ipcChannels.utilsCheckEditorInstalled, commandName),
	uiReady: async () => ipcRenderer.invoke(ipcChannels.uiReady),
	getFrontDoorStatus: async () => ipcRenderer.invoke(ipcChannels.frontDoorStatus),
	onAppLifecycleStateChange: (listener) => {
		const callback = (_: unknown, event: unknown) => listener(event as Parameters<typeof listener>[0]);
		ipcRenderer.on(ipcChannels.appLifecycleState, callback);
		return () => ipcRenderer.removeListener(ipcChannels.appLifecycleState, callback);
	},
};

contextBridge.exposeInMainWorld('frappeLocal', rendererBridge);
