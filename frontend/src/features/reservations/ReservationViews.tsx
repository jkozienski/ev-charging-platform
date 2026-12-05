import { ChevronDown, Ellipsis, Zap } from 'lucide-react';
import { IconButton } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatPercent, formatPeriod } from '../../lib/time';
import type { Reservation, ReservationStatus, Station } from './models';
import { ReservationBadge } from './ReservationBadges';

export interface ReservationEntry {
  reservation: Reservation;
  station: Station;
  status: ReservationStatus;
}

export interface ReservationGroup {
  key: string;
  name: string;
  entries: ReservationEntry[];
}

interface ViewProps {
  groups: ReservationGroup[];
  selectedId?: string;
  onSelect: (id: string) => void;
}

export function ReservationList({ groups, selectedId, onSelect }: ViewProps) {
  return (
    <div className="reservation-list">
      {groups.map(({ key, name, entries }) => {
        const total = entries.reduce((sum, { reservation }) => sum + reservation.duration, 0);
        return (
          <details className="reservation-group" key={key} open>
            <summary>
              <span>
                <ChevronDown size={16} aria-hidden="true" /> <strong>{name}</strong>
                <span className="metadata">
                  ({entries.length} {entries.length === 1 ? 'reservation' : 'reservations'})
                </span>
              </span>
              {total > 0 && (
                <StatusBadge tone={key === 'upcoming' ? 'info' : 'neutral'}>
                  {total}h total
                </StatusBadge>
              )}
            </summary>
            {entries.length ? (
              <ul>
                {entries.map(({ reservation, station, status }) => (
                  <li
                    key={reservation.id}
                    className={
                      reservation.id === selectedId
                        ? 'reservation-row reservation-row--selected'
                        : 'reservation-row'
                    }
                  >
                    <button
                      className="reservation-row__main"
                      type="button"
                      onClick={() => onSelect(reservation.id)}
                      aria-label={`View ${reservation.id}, ${station.location}`}
                      aria-pressed={reservation.id === selectedId}
                    >
                      <Zap size={16} aria-hidden="true" />
                      <span className="reservation-id">{reservation.id}</span>
                      <span className="reservation-name">
                        {station.name} — {station.location}
                      </span>
                      <span className="reservation-period metadata">
                        {formatPeriod(reservation.start, reservation.end)}
                      </span>
                      <StatusBadge>{reservation.duration}h</StatusBadge>
                      <ReservationBadge status={status} />
                    </button>
                    <IconButton
                      icon={Ellipsis}
                      label={`More actions for ${reservation.id}`}
                      onClick={() => onSelect(reservation.id)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="reservation-group__empty metadata">
                No {name.toLowerCase()} reservations.
              </p>
            )}
          </details>
        );
      })}
    </div>
  );
}

export function ReservationBoard({ groups, selectedId, onSelect }: ViewProps) {
  return (
    <div className="reservation-board">
      {groups.map(({ key, name, entries }) => (
        <section className="reservation-lane" key={key} aria-label={name}>
          <div className="reservation-lane__title">
            <h2>{name}</h2>
            <StatusBadge>{entries.length}</StatusBadge>
          </div>
          {entries.map(({ reservation, station }) => (
            <button
              type="button"
              className="reservation-card"
              key={reservation.id}
              aria-pressed={selectedId === reservation.id}
              onClick={() => onSelect(reservation.id)}
            >
              <span className="reservation-name">
                {station.name} — {station.location}
              </span>
              <span className="reservation-card__period">
                <span className="metadata">{formatPeriod(reservation.start, reservation.end)}</span>
                {reservation.clean !== null && (
                  <StatusBadge tone="success">{formatPercent(reservation.clean)}</StatusBadge>
                )}
              </span>
              <span className="reservation-card__footer">
                <span className="reservation-id">
                  <Zap size={14} aria-hidden="true" /> {reservation.id}
                </span>
                <StatusBadge>{reservation.duration}h</StatusBadge>
              </span>
            </button>
          ))}
          {entries.length === 0 && <p className="metadata">No reservations</p>}
        </section>
      ))}
    </div>
  );
}
