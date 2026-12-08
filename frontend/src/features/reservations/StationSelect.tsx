import { Select } from '../../components/ui/Controls';
import { usePreferences } from '../../app/Preferences';
import type { Availability, Station } from './models';

export function StationSelect({
  stations,
  value,
  onChange,
  label,
  placeholder,
  includeAll = true,
  id,
  getAvailability,
}: {
  stations: readonly Station[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  includeAll?: boolean;
  id?: string;
  getAvailability?: (station: Station) => Availability | undefined;
}) {
  const { t } = usePreferences();
  return (
    <Select id={id} label={label ?? t('Charging station')} value={value} onChange={onChange}>
      <option value="" disabled={!includeAll}>
        {placeholder ?? t('Charging station')}
      </option>
      {stations.map((station) => {
        const status = getAvailability?.(station);
        const label = `${station.id} — ${station.location}`;
        const note =
          status === 'occupied'
            ? `🔴 ${t('Occupied')}`
            : status === 'unavailable'
              ? `🟡 ${t('Scheduled maintenance')}`
              : undefined;
        return (
          <option key={station.id} value={station.id}>
            {note ? `${label} (${note})` : label}
          </option>
        );
      })}
    </Select>
  );
}
