import { usePreferences } from '../../app/Preferences';
import { Kanban, List } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchInput, SegmentedControl, Select, ViewSettings } from '../../components/ui/Controls';
import { DataError, LoadingPanel } from '../../components/ui/DataState';
import { PageHeader } from '../../components/ui/PageHeader';
import { StationSelect } from './StationSelect';
import { dayStart, instantMs, localFields, shiftDay } from '../../lib/time';
import { reservationStatus } from './models';
import type { ReservationStatus } from './models';
import { statusLabels } from './ReservationBadges';
import { ReservationDetails } from './ReservationDetails';
import { ReservationBoard, ReservationList } from './ReservationViews';
import type { ReservationEntry } from './ReservationViews';
import { useReservations } from './useReservations';
import './reservations.css';

const statuses: readonly ReservationStatus[] = [
  'upcoming',
  'in-progress',
  'completed',
  'cancelled',
];
export function MyReservations() {
  const { t } = usePreferences();
  const { now, schedule, error, refreshing, retry, cancelBooking } = useReservations();
  const views = [
    {
      value: 'list',
      label: (
        <>
          <List size={14} aria-hidden="true" /> {t('List')}
        </>
      ),
    },
    {
      value: 'board',
      label: (
        <>
          <Kanban size={14} aria-hidden="true" /> {t('Board')}
        </>
      ),
    },
  ] as const;
  const [search, setSearch] = useSearchParams();
  const [query, setQuery] = useState('');
  const [stationFilter, setStationFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [quickFilter, setQuickFilter] = useState('');
  const [hideEmpty, setHideEmpty] = useState(false);
  const [groupBy, setGroupBy] = useState('status');
  const view = search.get('view') === 'board' ? 'board' : 'list';
  const stations = schedule?.stations ?? [];
  const today = localFields(now).date;
  const term = query.trim().toLowerCase();
  const entries = (schedule?.reservations ?? [])
    .flatMap<ReservationEntry>((reservation) => {
      const station = stations.find(({ id }) => id === reservation.stationId);
      if (!station || reservation.owner !== 'self') return [];
      return [{ reservation, station, status: reservationStatus(reservation, now) }];
    })
    .sort((a, b) => instantMs(a.reservation.start) - instantMs(b.reservation.start));
  const filtered = entries.filter(({ reservation, station, status }) => {
    const start = instantMs(reservation.start);
    if (stationFilter && stationFilter !== station.id) return false;
    if (
      term &&
      ![reservation.id, station.name, station.id, station.location].some((text) =>
        text.toLowerCase().includes(term),
      )
    )
      return false;
    if (statusFilter && view === 'list' && statusFilter !== status) return false;
    if (quickFilter === 'can-cancel' && view === 'list' && status !== 'upcoming') return false;
    if (quickFilter === 'clean' && view === 'list' && reservation.clean === null) return false;
    if (view === 'board') return true;
    if (dateFilter === 'today')
      return start < dayStart(shiftDay(today, 1)) && instantMs(reservation.end) > dayStart(today);
    if (dateFilter === 'next-week') return now <= start && start < dayStart(shiftDay(today, 7));
    if (dateFilter === 'past') return instantMs(reservation.end) <= now;
    return true;
  });
  const groupByStation = view === 'board' && groupBy === 'station';
  const labels = groupByStation
    ? stations.map(({ id, location }) => ({ key: id, name: location }))
    : statuses.map((key) => ({ key, name: t(statusLabels[key]) }));
  const groups = labels
    .map(({ key, name }) => ({
      key,
      name,
      entries: filtered.filter(
        (entry) => (groupByStation ? entry.station.id : entry.status) === key,
      ),
    }))
    .filter((group) => !hideEmpty || group.entries.length > 0);
  const requested = search.get('reservation');
  const selected =
    requested === null && view === 'list'
      ? entries.find(({ reservation }) => instantMs(reservation.start) > now)
      : entries.find(({ reservation }) => reservation.id === requested);

  function selectReservation(id: string) {
    setSearch(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set('reservation', id);
        return next;
      },
      { replace: true },
    );
  }

  function setView(nextView: 'list' | 'board') {
    setSearch(nextView === 'board' ? { view: 'board' } : {});
  }

  const ReservationView = view === 'list' ? ReservationList : ReservationBoard;
  return (
    <div className="reservations-layout">
      <div className="reservations-content">
        <PageHeader
          title={t('My Reservations')}
          actions={
            <SegmentedControl
              label={t('Reservation view')}
              options={views}
              value={view}
              onChange={setView}
            />
          }
        />
        <div className="section-heading">
          <div className="workspace-toolbar">
            <SearchInput
              label={t('Search reservations')}
              placeholder={t('Search')}
              value={query}
              onChange={setQuery}
            />
            {view === 'list' && (
              <Select label={t('Date range')} value={dateFilter} onChange={setDateFilter}>
                <option value="">{t('Date range')}</option>
                <option value="today">{t('Today')}</option>
                <option value="next-week">{t('Next 7 days')}</option>
                <option value="past">{t('Past reservations')}</option>
              </Select>
            )}
            <StationSelect
              value={stationFilter}
              stations={stations}
              onChange={setStationFilter}
              placeholder={t(view === 'board' ? 'Station: All' : 'Charging station')}
            />
            {view === 'list' && (
              <>
                <Select
                  label={t('Reservation status')}
                  value={statusFilter}
                  onChange={setStatusFilter}
                >
                  <option value="">{t('Status')}</option>
                  {statuses.map((status) => (
                    <option key={status} value={status}>
                      {t(statusLabels[status])}
                    </option>
                  ))}
                </Select>
                <Select label={t('Quick filters')} value={quickFilter} onChange={setQuickFilter}>
                  <option value="">{t('Quick filters')}</option>
                  <option value="can-cancel">{t('Cancellable')}</option>
                  <option value="clean">{t('With clean forecast')}</option>
                </Select>
              </>
            )}
          </div>
          {view === 'list' ? (
            <ViewSettings>
              <label>
                <input
                  type="checkbox"
                  checked={hideEmpty}
                  onChange={(event) => setHideEmpty(event.currentTarget.checked)}
                />{' '}
                {t('Hide empty groups')}
              </label>
            </ViewSettings>
          ) : (
            <div className="workspace-toolbar">
              <span className="metadata">{t('Group by')}</span>
              <Select label={t('Group by')} value={groupBy} onChange={setGroupBy}>
                <option value="status">{t('Status')}</option>
                <option value="station">{t('Charging station')}</option>
              </Select>
            </div>
          )}
        </div>
        {schedule ? (
          <>
            {!filtered.length && (
              <p className="metadata" role="status">
                {t('No reservations match these filters.')}
              </p>
            )}
            <ReservationView
              groups={groups}
              selectedId={selected?.reservation.id}
              onSelect={selectReservation}
            />
          </>
        ) : error ? (
          <DataError error={error} fallback="Could not load the charging schedule." retry={retry} />
        ) : (
          <LoadingPanel />
        )}
      </div>
      {selected && (
        <ReservationDetails
          key={selected.reservation.id}
          {...selected}
          onClose={() => selectReservation('')}
          onCancel={cancelBooking}
          onRefresh={retry}
          canCancel={!error && !refreshing}
        />
      )}
    </div>
  );
}
