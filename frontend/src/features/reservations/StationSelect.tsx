import { Select } from '../../components/ui/Controls';
import { usePreferences } from '../../app/Preferences';
import type { Station } from './models';

export function StationSelect({
  stations,
  value,
  onChange,
  label,
  placeholder,
  includeAll = true,
  id,
}: {
  stations: readonly Station[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  includeAll?: boolean;
  id?: string;
}) {
  const { t } = usePreferences();
  return (
    <Select id={id} label={label ?? t('Charging station')} value={value} onChange={onChange}>
      <option value="" disabled={!includeAll}>
        {placeholder ?? t('Charging station')}
      </option>
      {stations.map((station) => (
        <option key={station.id} value={station.id}>
          {station.id} — {station.location}
        </option>
      ))}
    </Select>
  );
}
