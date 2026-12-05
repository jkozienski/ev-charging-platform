import { useCallback } from 'react';
import { useRequest } from '../../hooks/useRequest';
import type { Duration } from '../../lib/time';
import { workspaceServices } from '../../services/workspace';

export function useChargingWindows(
  startDay: string,
  endDay: string,
  duration: Duration,
  revision = 0,
) {
  const load = useCallback(
    (signal: AbortSignal) =>
      workspaceServices.forecasts.findWindows({ startDay, endDay }, duration, signal),
    [startDay, endDay, duration],
  );
  return useRequest(load, revision);
}
