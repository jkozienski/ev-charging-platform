import { PlugZap } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { availabilityNow } from '../reservations/models';
import { AvailabilityBadge } from '../reservations/ReservationBadges';
import { useReservations } from '../reservations/useReservations';
import { SearchInput, Select } from '../../components/ui/Controls';
import { PageHeader } from '../../components/ui/PageHeader';
import { paths } from '../../app/routes';

export function ChargingStations() {
  const { schedule, now, failed, openBooking } = useReservations();
  const [search, setSearch] = useState('');
  const [location, setLocation] = useState('');
  const query = search.trim().toLowerCase();
  const locations = [...new Set(schedule?.stations.map((station) => station.location))];
  const stations =
    schedule?.stations.filter(
      (station) =>
        (!location || station.location === location) &&
        [station.name, station.id, station.location, station.connector].some((value) =>
          value.toLowerCase().includes(query),
        ),
    ) ?? [];

  return (
    <>
      <PageHeader title="Charging Stations" />
      <div className="workspace-toolbar">
        <SearchInput
          label="Search stations"
          placeholder="Search stations"
          value={search}
          onChange={setSearch}
        />
        <Select label="Location" value={location} onChange={setLocation}>
          <option value="">Location: All</option>
          {locations.map((entry) => (
            <option key={entry}>{entry}</option>
          ))}
        </Select>
      </div>
      <div className="table-frame">
        <table className="data-table data-table--spaced" aria-label="Charging stations">
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">Station</th>
              <th scope="col">Location</th>
              <th scope="col">Charging power</th>
              <th scope="col">Connector type</th>
              <th scope="col">Availability (now)</th>
              <th scope="col" className="numeric">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {schedule &&
              stations.map((station) => (
                <tr key={station.id}>
                  <th scope="row">
                    <span className="table-icon table-icon--primary">
                      <PlugZap size={16} aria-hidden="true" />
                      {station.id}
                    </span>
                  </th>
                  <td className="table-medium">{station.name}</td>
                  <td>{station.location}</td>
                  <td>{station.power} kW</td>
                  <td>{station.connector}</td>
                  <td>
                    <AvailabilityBadge
                      value={availabilityNow(station, schedule.reservations, now)}
                    />
                  </td>
                  <td>
                    <div className="table-actions">
                      <Link
                        to={`${paths.calendar}?station=${station.id}`}
                        aria-label={`Schedule for ${station.id}`}
                      >
                        Schedule
                      </Link>
                      <button
                        className="text-button"
                        type="button"
                        aria-label={`Reserve ${station.id}`}
                        onClick={() => openBooking({ stationId: station.id })}
                      >
                        Reserve
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            {!stations.length && (
              <tr>
                <td colSpan={7} className="metadata">
                  {schedule
                    ? 'No charging stations match these filters.'
                    : failed
                      ? 'Could not load demo stations.'
                      : 'Loading demo stations…'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
