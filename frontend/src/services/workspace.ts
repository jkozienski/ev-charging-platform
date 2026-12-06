import { createMockServices } from '../mocks/services';
import { createRestServices } from './api/rest';
import type { WorkspaceServices } from './contracts';

export const demoMode = !import.meta.env.PROD && import.meta.env.VITE_DATA_MODE !== 'rest';
const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.PROD ? '/api' : '');
export const workspaceServices: WorkspaceServices = demoMode
  ? createMockServices()
  : createRestServices(apiBaseUrl);
