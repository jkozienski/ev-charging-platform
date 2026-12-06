import { usePreferences } from '../../app/Preferences';
import { PlugZap } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { availabilityNow } from '../reservations/models';
import { AvailabilityBadge } from '../reservations/ReservationBadges';
import { useReservations } from '../reservations/useReservations';
import { SearchInput, Select } from '../../components/ui/Controls';
import { DataError, LoadingPanel } from '../../components/ui/DataState';
import { PageHeader } from '../../components/ui/PageHeader';
import { paths } from '../../app/routes';
import { useRequest } from '../../hooks/useRequest';
import { demoMode, workspaceServices } from '../../services/workspace';

export function ChargingStations() {
  const { t } = usePreferences();
  const { schedule, now, error, refreshing, retry, openBooking } = useReservations();
  const [search, setSearch] = useState('');
  const [location, setLocation] = useState('');
  const stationRequest = useRequest(
    !demoMode && !schedule && error ? workspaceServices.reservations.loadStations : undefined,
  );
  const stationList = schedule?.stations ?? stationRequest.data;
  const query = search.trim().toLowerCase();
  const locations = [...new Set(stationList?.map((station) => station.location))];
  const stations =
    stationList?.filter(
      (station) =>
        (!location || station.location === location) &&
        [station.name, station.id, station.location, station.connector].some((value) =>
          value.toLowerCase().includes(query),
        ),
    ) ?? [];

  return (
    <>
      <PageHeader title={t('Charging Stations')} />
      <div className="workspace-toolbar">
        <SearchInput
          label={t('Search stations')}
          placeholder={t('Search stations')}
          value={search}
          onChange={setSearch}
        />
        <Select label={t('Location')} value={location} onChange={setLocation}>
          <option value="">{t('Location: All')}</option>
          {locations.map((entry) => (
            <option key={entry}>{entry}</option>
          ))}
        </Select>
      </div>
      {stationList ? (
        <div className="table-frame">
          <table className="data-table data-table--spaced" aria-label={t('Charging stations')}>
            <thead>
              <tr>
                <th scope="col">{t('ID')}</th>
                <th scope="col">{t('Station')}</th>
                <th scope="col">{t('Location')}</th>
                <th scope="col">{t('Charging power')}</th>
                <th scope="col">{t('Connector type')}</th>
                <th scope="col">{t('Availability (now)')}</th>
                <th scope="col" className="numeric">
                  {t('Actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {stations.map((station) => (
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
                      value={
                        schedule && !error && !refreshing
                          ? availabilityNow(station, schedule.reservations, now)
                          : undefined
                      }
                    />
                  </td>
                  <td>
                    <div className="table-actions">
                      <Link
                        to={`${paths.calendar}?station=${encodeURIComponent(station.id)}`}
                        aria-label={t('Schedule for {id}', { id: station.id })}
                      >
                        {t('Schedule')}
                      </Link>
                      <button
                        className="text-button"
                        type="button"
                        disabled={!schedule || refreshing || Boolean(error)}
                        aria-label={t('Reserve {id}', { id: station.id })}
                        onClick={() => openBooking({ stationId: station.id })}
                      >
                        {t('Reserve')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!stations.length && (
                <tr>
                  <td colSpan={7} className="metadata">
                    {t('No charging stations match these filters.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : !error ? (
        <LoadingPanel />
      ) : null}
      {!schedule && error && (
        <DataError
          error={stationRequest.error ?? error}
          fallback="Could not load the charging schedule."
          retry={retry}
        />
      )}
    </>
  );
}
