import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { useRequest } from '../../hooks/useRequest';
import { instantMs, localFields } from '../../lib/time';
import { workspaceServices } from '../../services/workspace';
import { useReservations } from '../reservations/useReservations';
import type { EnergyMixReport } from './models';

interface EnergyState {
  firstDay: string;
  report?: EnergyMixReport;
  error?: Error;
  lastSuccessAt?: number;
  retry: () => void;
}

const EnergyContext = createContext<EnergyState | null>(null);

function retrievalTime(report: EnergyMixReport) {
  return report.forecast ? instantMs(report.forecast.fetchedAt) : Date.now();
}

export function EnergyProvider({ children }: { children: ReactNode }) {
  const { now } = useReservations();
  const firstDay = localFields(now).date;
  const [revision, setRevision] = useState(0);
  const load = useCallback(
    (signal: AbortSignal) => workspaceServices.forecasts.getMix(firstDay, signal),
    [firstDay],
  );
  const { data: report, error, lastSuccessAt } = useRequest(load, revision, retrievalTime);
  return (
    <EnergyContext.Provider
      value={{
        firstDay,
        report,
        error,
        lastSuccessAt,
        retry: () => setRevision((value) => value + 1),
      }}
    >
      {children}
    </EnergyContext.Provider>
  );
}

export function useEnergy() {
  const state = useContext(EnergyContext);
  if (!state) throw new Error('Energy provider is missing.');
  return state;
}
