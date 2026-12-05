import { createMockServices } from '../mocks/services';
import { createRestServices } from './api/rest';
import type { WorkspaceServices } from './contracts';

export const demoMode = import.meta.env.VITE_DATA_MODE !== 'rest';
export const workspaceServices: WorkspaceServices = demoMode
  ? createMockServices()
  : createRestServices(import.meta.env.VITE_API_BASE_URL ?? '');
