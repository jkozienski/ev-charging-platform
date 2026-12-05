import { Select } from '../../components/ui/Controls';
import type { Station } from './models';

export function StationSelect({
  stations,
  value,
  onChange,
  label = 'Charging station',
  placeholder = 'Charging station',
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
  return (
    <Select id={id} label={label} value={value} onChange={onChange}>
      <option value="" disabled={!includeAll}>
        {placeholder}
      </option>
      {stations.map((station) => (
        <option key={station.id} value={station.id}>
          {station.id} — {station.location}
        </option>
      ))}
    </Select>
  );
}
