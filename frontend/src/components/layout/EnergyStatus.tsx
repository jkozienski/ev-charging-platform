import { usePreferences } from '../../app/Preferences';
import { useEnergy } from '../../features/energy/EnergyProvider';
import { isoInstant } from '../../lib/time';
import { demoMode } from '../../services/workspace';

export function EnergyStatus({ mobile = false }: { mobile?: boolean }) {
  const { t, format } = usePreferences();
  const { report, error, lastSuccessAt } = useEnergy();
  const stale = report?.forecast?.status === 'stale';
  const state = demoMode
    ? 'Demo data'
    : error
      ? 'Offline'
      : stale
        ? 'Stale forecast'
        : report
          ? 'Online'
          : 'Checking connection…';
  const tone = demoMode ? 'demo' : error || stale ? 'offline' : report ? 'online' : 'pending';
  return (
    <div
      className={`energy-api energy-api--${tone}${mobile ? ' energy-api--mobile' : ''}`}
      role="status"
      title={demoMode ? t('Forecasts and reservations use demo data') : undefined}
    >
      <span className="energy-api__dot" aria-hidden="true" />
      <span>{t('Energy API')}</span>
      <span className="energy-api__state">{t(state)}</span>
      {!demoMode && lastSuccessAt !== undefined && (
        <time
          className="energy-api__state"
          dateTime={isoInstant(lastSuccessAt)}
          title={format.formatTimestamp(isoInstant(lastSuccessAt))}
        >
          {t('Last updated: {time}', { time: format.formatTime(isoInstant(lastSuccessAt)) })}
        </time>
      )}
    </div>
  );
}
