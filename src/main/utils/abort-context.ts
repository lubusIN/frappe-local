import { AsyncLocalStorage } from 'node:async_hooks';

export const taskSignalStorage = new AsyncLocalStorage<AbortSignal>();

export const getActiveTaskSignal = (): AbortSignal | undefined => taskSignalStorage.getStore();
