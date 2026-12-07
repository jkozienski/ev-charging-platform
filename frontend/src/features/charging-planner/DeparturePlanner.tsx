import { useCallback, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { usePreferences } from '../../app/Preferences';
import { Button } from '../../components/ui/Button';
import { DataError, LoadingPanel } from '../../components/ui/DataState';
import { useRequest } from '../../hooks/useRequest';
import { instantMs, localFields, localStart, shiftDay, timeZone } from '../../lib/time';
import type { Message } from '../../locales/messages';
import { workspaceServices } from '../../services/workspace';
import { StationSelect } from '../reservations/StationSelect';
import { useReservations } from '../reservations/useReservations';
import type { DeparturePlan, DepartureRequest, DepartureWindow } from './departure-model';

const minuteMs = 60_000;
const emptyMessages = {
  'insufficient-time':
    'There is not enough time for the full reservation before departure or the forecast limit.',
  'no-availability':
    'The station is booked or under maintenance for every window with complete forecast data.',
  'forecast-coverage': 'No window before departure has complete carbon intensity data.',
} as const satisfies Record<NonNullable<DeparturePlan['reason']>, Message>;

function usePlanFormats() {
  const { language, format } = usePreferences();
  const locale = language === 'pl' ? 'pl-PL' : 'en-GB';
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const minutes = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'minute',
    unitDisplay: 'short',
  });

  function duration(totalMinutes: number) {
    const hours = Math.floor(totalMinutes / 60);
    const remainder = totalMinutes % 60;
    if (!hours) return minutes.format(remainder);
    return remainder
      ? `${format.formatDuration(hours)} ${minutes.format(remainder)}`
      : format.formatDuration(hours);
  }

  return { number, duration, format };
}

function RecommendationCard({
  window,
  plan,
  lowerCarbon,
}: {
  window: DepartureWindow;
  plan: DeparturePlan;
  lowerCarbon?: boolean;
}) {
  const { t } = usePreferences();
  const { number, duration, format } = usePlanFormats();
  const { now, openBooking } = useReservations();
  const title = useId();
  const expired = instantMs(window.start) <= now;
  const displayCompletion = new Date(
    Math.ceil(instantMs(window.completeAt) / minuteMs) * minuteMs,
  ).toISOString();
  const savings = lowerCarbon && plan.savings;

  return (
    <article
      className={`panel departure-card${lowerCarbon ? ' departure-card--lower' : ''}`}
      aria-labelledby={title}
    >
      <h3 id={title}>{t(lowerCarbon ? 'Lower Carbon Emissions' : 'Earliest Charging')}</h3>
      <dl className="summary-list">
        <div>
          <dt>{t('Start')}</dt>
          <dd>{format.formatTimestamp(window.start)}</dd>
        </div>
        <div>
          <dt>{t('Estimated charging completion')}</dt>
          <dd>{format.formatTimestamp(displayCompletion)}</dd>
        </div>
        {instantMs(window.completeAt) !== instantMs(window.end) && (
          <div>
            <dt>{t('Reservation end')}</dt>
            <dd>{format.formatTimestamp(window.end)}</dd>
          </div>
        )}
        <div>
          <dt>{t('Estimated charging duration')}</dt>
          <dd>{duration(Math.ceil(plan.estimate.chargingHours * 60))}</dd>
        </div>
        <div>
          <dt>{t('Estimated emissions')}</dt>
          <dd>{number.format(window.emissionsKg)} kg CO₂</dd>
        </div>
        <div>
          <dt>{t('Average forecast carbon intensity')}</dt>
          <dd>{number.format(window.averageCarbonIntensity)} gCO₂/kWh</dd>
        </div>
        {window.clean !== null && (
          <div>
            <dt>{t('Average clean energy')}</dt>
            <dd>{format.formatPercent(window.clean)}</dd>
          </div>
        )}
        <div>
          <dt>{t('Time before departure')}</dt>
          <dd>{duration(Math.floor(window.timeBeforeDepartureMs / minuteMs))}</dd>
        </div>
      </dl>
      {savings && (
        <p className="clean-value">
          {t('Estimated savings: {kg} kg CO₂ ({percent} less than the earliest option).', {
            kg: number.format(savings.kg),
            percent: format.formatPercent(savings.percent),
          })}
        </p>
      )}
      {expired && (
        <p className="metadata">{t('This window has started. Request updated recommendations.')}</p>
      )}
      <Button
        variant="primary"
        disabled={expired}
        onClick={() =>
          openBooking({
            stationId: plan.stationId,
            start: window.start,
            duration: plan.estimate.reservationHours,
          })
        }
      >
        {t('Reserve charging')}
      </Button>
    </article>
  );
}

function DepartureResult({ plan }: { plan: DeparturePlan }) {
  const { t } = usePreferences();
  const { number, duration, format } = usePlanFormats();
  const { estimate, forecast, earliest, lowestCarbon } = plan;
  const distinct = earliest && lowestCarbon && earliest.start !== lowestCarbon.start;
  return (
    <section
      className="departure-results"
      aria-label={t('Departure charging recommendations')}
      aria-live="polite"
    >
      <div className="panel data-state departure-estimate">
        <h2>{t('Charging estimate')}</h2>
        <dl className="summary-list">
          <div>
            <dt>{t('Charging power')}</dt>
            <dd>{number.format(estimate.powerKW)} kW</dd>
          </div>
          <div>
            <dt>{t('Required battery energy')}</dt>
            <dd>{number.format(estimate.batteryEnergyKWh)} kWh</dd>
          </div>
          <div>
            <dt>{t('Estimated grid energy')}</dt>
            <dd>{number.format(estimate.gridEnergyKWh)} kWh</dd>
          </div>
          <div>
            <dt>{t('Estimated charging duration')}</dt>
            <dd>{duration(Math.ceil(estimate.chargingHours * 60))}</dd>
          </div>
          <div>
            <dt>{t('Reservation duration')}</dt>
            <dd>{format.formatDuration(estimate.reservationHours)}</dd>
          </div>
        </dl>
        <p className="metadata">
          {t(
            'Estimate assumes constant station power and {efficiency} charging efficiency. Vehicle limits, temperature and charging curves may affect actual charging time.',
            {
              efficiency: format.formatPercent(estimate.efficiency * 100),
            },
          )}
        </p>
      </div>
      {plan.beyondHorizon && (
        <p className="metadata">
          {t('Departure is beyond the forecast horizon. Windows were assessed through {time}.', {
            time: format.formatTimestamp(plan.horizonEnd),
          })}
        </p>
      )}
      {forecast?.status === 'stale' && (
        <p className="metadata">
          {t('Carbon forecast last retrieved at {time}. Newer data is unavailable.', {
            time: format.formatTimestamp(forecast.fetchedAt),
          })}
        </p>
      )}
      {forecast && !forecast.coverage.complete && (
        <p className="metadata">
          {t('Carbon forecast coverage: {reported} of {expected} intervals.', {
            reported: forecast.reportedIntervals,
            expected: forecast.expectedIntervals,
          })}
        </p>
      )}
      {plan.reason && <p className="panel data-state">{t(emptyMessages[plan.reason])}</p>}
      {earliest && (
        <>
          {!distinct && (
            <p className="metadata">
              {t('The earliest available window also has the lowest estimated emissions.')}
            </p>
          )}
          <div className="departure-cards">
            <RecommendationCard window={earliest} plan={plan} />
            {distinct && <RecommendationCard window={lowestCarbon} plan={plan} lowerCarbon />}
          </div>
        </>
      )}
    </section>
  );
}

export function DeparturePlanner() {
  const { t } = usePreferences();
  const { now, schedule, error: scheduleError } = useReservations();
  const { planDeparture } = workspaceServices.forecasts;
  const loadStations =
    planDeparture && !schedule && scheduleError
      ? workspaceServices.reservations.loadStations
      : undefined;
  const [stationId, setStationId] = useState('');
  const [battery, setBattery] = useState('');
  const [current, setCurrent] = useState('');
  const [target, setTarget] = useState('');
  const [date, setDate] = useState(() => shiftDay(localFields(now).date, 1));
  const [time, setTime] = useState('07:00');
  const [validation, setValidation] = useState<Message>();
  const [submitted, setSubmitted] = useState<DepartureRequest>();
  const [retry, setRetry] = useState(0);
  const zoneNote = useId();
  const stationLabel = useId();
  const stationRequest = useRequest(loadStations, retry);
  const load = useCallback(
    (signal: AbortSignal) => {
      if (!submitted || !planDeparture) throw new Error('Missing departure request.');
      return planDeparture(submitted, signal);
    },
    [planDeparture, submitted],
  );
  const { data: plan, error } = useRequest(submitted ? load : undefined, retry);
  const stations = schedule?.stations ?? stationRequest.data;
  const station = stations?.find(({ id }) => id === stationId);

  function edit(set: (value: string) => void, value: string) {
    set(value);
    setValidation(undefined);
    setSubmitted(undefined);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const departureTime = localStart(date, time);
    const batteryCapacityKWh = Number(battery);
    const currentSoC = Number(current);
    const targetSoC = Number(target);
    if (!station) return setValidation('Select a charging station to check availability.');
    if (
      !Number.isFinite(batteryCapacityKWh) ||
      batteryCapacityKWh <= 0 ||
      !current ||
      !target ||
      !Number.isFinite(currentSoC) ||
      !Number.isFinite(targetSoC) ||
      currentSoC < 0 ||
      targetSoC > 100 ||
      targetSoC <= currentSoC
    )
      return setValidation(
        'Enter a positive battery capacity and a higher target charge from 0 to 100%.',
      );
    if (!departureTime)
      return setValidation('Choose a valid, unambiguous UK departure date and time.');
    if (instantMs(departureTime) <= now)
      return setValidation('Choose a departure time in the future.');
    setValidation(undefined);
    setSubmitted({ stationId, batteryCapacityKWh, currentSoC, targetSoC, departureTime });
  }

  if (!planDeparture)
    return (
      <p className="panel data-state">
        {t(
          'Charge by Departure requires the live carbon intensity forecast. Use REST mode to request a plan.',
        )}
      </p>
    );

  const loading = Boolean(submitted && !plan && !error);
  return (
    <div className="departure-planner">
      <form className="panel data-state departure-form" noValidate onSubmit={submit}>
        <div className="departure-form__fields">
          <div className="form-field">
            <label htmlFor={stationLabel}>{t('Charging station')}</label>
            <StationSelect
              id={stationLabel}
              stations={stations ?? []}
              value={station?.id ?? ''}
              onChange={(value) => edit(setStationId, value)}
              includeAll={false}
              placeholder={t('Select a charging station')}
            />
            {station && !plan && <p className="metadata">{station.power} kW</p>}
          </div>
          <label
            className="form-field"
            title={t('Use the battery capacity listed for your vehicle.')}
          >
            {t('Battery capacity (kWh)')}
            <input
              type="number"
              min="0"
              step="any"
              required
              value={battery}
              onChange={(event) => edit(setBattery, event.currentTarget.value)}
            />
          </label>
          <label className="form-field">
            {t('Current battery charge (%)')}
            <input
              type="number"
              min="0"
              max="100"
              step="any"
              required
              value={current}
              onChange={(event) => edit(setCurrent, event.currentTarget.value)}
            />
          </label>
          <label className="form-field">
            {t('Target battery charge (%)')}
            <input
              type="number"
              min="0"
              max="100"
              step="any"
              required
              value={target}
              onChange={(event) => edit(setTarget, event.currentTarget.value)}
            />
          </label>
          <label className="form-field">
            {t('Departure date')}
            <input
              type="date"
              required
              aria-describedby={zoneNote}
              value={date}
              onChange={(event) => edit(setDate, event.currentTarget.value)}
            />
          </label>
          <label
            className="form-field"
            title={t('The entire reservation must end before or at departure.')}
          >
            {t('Departure time')}
            <input
              type="time"
              required
              aria-describedby={zoneNote}
              value={time}
              onChange={(event) => edit(setTime, event.currentTarget.value)}
            />
          </label>
        </div>
        <p className="metadata" id={zoneNote}>
          {t('UK time ({zone})', { zone: timeZone })}
        </p>
        {validation && (
          <p role="alert" className="form-error">
            {t(validation)}
          </p>
        )}
        {!stations &&
          (stationRequest.error ? (
            <DataError
              error={stationRequest.error}
              fallback="Could not load the charging schedule."
              retry={() => setRetry((value) => value + 1)}
            />
          ) : (
            <p role="status">{t('Loading…')}</p>
          ))}
        {stations?.length === 0 && (
          <p role="status">{t('No stations are available in the schedule.')}</p>
        )}
        <Button type="submit" variant="primary" disabled={!stations?.length || loading}>
          {t('Compare charging windows')}
        </Button>
      </form>
      {loading && <LoadingPanel />}
      {error && (
        <DataError
          error={error}
          fallback="Could not plan charging before departure."
          retry={() => setRetry((value) => value + 1)}
        />
      )}
      {plan && <DepartureResult plan={plan} />}
    </div>
  );
}
