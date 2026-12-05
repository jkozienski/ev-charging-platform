import {
  ArrowDownLeft,
  Atom,
  CircleDot,
  Droplets,
  Factory,
  Flame,
  Leaf,
  Sun,
  Wind,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Controls';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useRequest } from '../../hooks/useRequest';
import { formatDay, formatPercent, localFields, timeZone } from '../../lib/time';
import { workspaceServices } from '../../services/workspace';
import { useReservations } from '../reservations/useReservations';
import { cleanSources, sources } from './models';
import type { DayMix, EnergyMixReport, EnergySource } from './models';
import './energy.css';

const sourceIcons = {
  wind: Wind,
  nuclear: Atom,
  solar: Sun,
  hydro: Droplets,
  biomass: Leaf,
  gas: Flame,
  coal: Factory,
  imports: ArrowDownLeft,
  other: CircleDot,
};
const dayLabels = ['Today', 'Tomorrow', 'Day after'];
const categories = ['Clean', 'Fossil', 'Other'];
const chartGroups: readonly { label: string; tone: string; sources: readonly EnergySource[] }[] = [
  { label: 'Wind', tone: 'wind', sources: ['wind'] },
  { label: 'Solar / Hydro', tone: 'clean', sources: ['solar', 'hydro'] },
  { label: 'Nuclear / Biomass', tone: 'nuclear', sources: ['nuclear', 'biomass'] },
  {
    label: 'Gas / Coal / Imports / Other',
    tone: 'other',
    sources: ['gas', 'coal', 'imports', 'other'],
  },
];

function sourceName(source: EnergySource) {
  return source.charAt(0).toUpperCase() + source.slice(1);
}

function category(source: EnergySource) {
  if (cleanSources.some((clean) => clean === source)) return 'Clean';
  return source === 'gas' || source === 'coal' ? 'Fossil' : 'Other';
}

interface VisibleDay {
  entry: DayMix;
  label: string;
}

function MixChart({
  report,
  days,
  selectedSources,
  cleanOnly,
}: {
  report: EnergyMixReport;
  days: VisibleDay[];
  selectedSources: readonly EnergySource[];
  cleanOnly: boolean;
}) {
  const first = days[0]?.entry.day;
  const last = days.at(-1)?.entry.day;
  const period =
    first && last ? formatDay(first) + (first === last ? '' : ` – ${formatDay(last)}`) : '';
  const groups = chartGroups.flatMap((group) => {
    const included = group.sources.filter((source) => selectedSources.includes(source));
    if (!included.length) return [];
    return [
      {
        ...group,
        sources: included,
        label:
          included.length === group.sources.length
            ? group.label
            : included.map(sourceName).join(' / '),
      },
    ];
  });
  const best = report.days.find(({ day }) => day === report.cleanestDay);

  return (
    <section className="panel energy-chart" aria-labelledby="generation-mix">
      <div className="section-heading">
        <h2 id="generation-mix">
          {cleanOnly ? 'Clean energy comparison' : 'Generation mix comparison'} ({period})
        </h2>
        <div className="chart-legend">
          {(cleanOnly ? [{ label: 'Clean energy', tone: 'clean' }] : groups).map(
            ({ label, tone }) => (
              <span key={tone}>
                <i className={`source-color source-color--${tone}`} aria-hidden="true" />
                {label}
              </span>
            ),
          )}
        </div>
      </div>
      <div className="energy-chart__rows">
        {days.map(({ entry: day, label }) => {
          const mix = day.mix;
          const segments = cleanOnly
            ? day.clean == null
              ? []
              : [{ label: 'Clean energy', tone: 'clean', amount: day.clean }]
            : groups.map((group) => ({
                ...group,
                amount: mix ? group.sources.reduce((sum, source) => sum + mix[source], 0) : 0,
              }));
          const incomplete = day.reportedIntervals !== day.expectedIntervals;

          return (
            <div className="energy-chart__row" key={day.day}>
              <span>
                {label} ({formatDay(day.day)}){' '}
                {incomplete && <span className="forecast-note">· Incomplete</span>}
              </span>
              <div
                className="energy-chart__bar"
                role="img"
                aria-label={
                  !mix
                    ? 'No forecast data'
                    : segments
                        .map(({ label: name, amount }) => `${name} ${formatPercent(amount)}`)
                        .join(', ')
                }
              >
                {mix &&
                  segments.map(({ label: name, tone, amount }) => (
                    <span
                      key={tone}
                      className={`source-color source-color--${tone}`}
                      title={`${name} ${formatPercent(amount)}`}
                      style={{ width: `${amount}%` }}
                    />
                  ))}
              </div>
              <strong className={day.day === report.cleanestDay ? 'clean-value' : undefined}>
                {formatPercent(day.clean)}
              </strong>
            </div>
          );
        })}
      </div>
      <div className="section-heading metadata">
        <p>
          {best
            ? `Cleanest complete day: ${formatDay(best.day)} · ${formatPercent(best.clean)} clean`
            : 'No complete day to compare.'}
        </p>
        <p>UK time ({timeZone})</p>
      </div>
    </section>
  );
}

function MixTable({
  report,
  days,
  selectedSources,
}: {
  report: EnergyMixReport;
  days: VisibleDay[];
  selectedSources: readonly EnergySource[];
}) {
  return (
    <section aria-labelledby="source-breakdown">
      <div className="section-heading table-heading">
        <h2 id="source-breakdown">Energy source breakdown</h2>
        <span className="metadata">
          {selectedSources.length} generation {selectedSources.length === 1 ? 'source' : 'sources'}
        </span>
      </div>
      <div className="table-frame">
        <table className="data-table" aria-labelledby="source-breakdown">
          <thead>
            <tr>
              <th scope="col">Energy source</th>
              <th scope="col">Classification</th>
              {days.map(({ entry, label }) => (
                <th className="numeric" scope="col" key={entry.day}>
                  {label}
                </th>
              ))}
              <th scope="col">3-day average</th>
            </tr>
          </thead>
          <tbody>
            {selectedSources.map((source) => {
              const SourceIcon = sourceIcons[source];
              const classification = category(source);
              const average = report.average?.[source] ?? null;
              return (
                <tr key={source}>
                  <th scope="row">
                    <span className="table-icon">
                      <SourceIcon size={16} aria-hidden="true" />
                      {sourceName(source)}
                    </span>
                  </th>
                  <td>
                    <StatusBadge tone={classification === 'Clean' ? 'success' : 'neutral'}>
                      {classification}
                    </StatusBadge>
                  </td>
                  {days.map(({ entry }) => (
                    <td className="numeric" key={entry.day}>
                      {formatPercent(entry.mix?.[source] ?? null)}
                    </td>
                  ))}
                  <td>
                    <span
                      className={
                        classification === 'Clean'
                          ? 'average-cell average-cell--clean'
                          : 'average-cell'
                      }
                    >
                      <span className="average-cell__track" aria-hidden="true">
                        <span style={{ width: `${average ?? 0}%` }} />
                      </span>
                      {formatPercent(average)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {report.days.some(
        ({ reportedIntervals, expectedIntervals }) => reportedIntervals !== expectedIntervals,
      ) && (
        <p className="metadata forecast-coverage">
          Averages use available half-hour intervals.{' '}
          {report.days
            .map((day, index) =>
              day.reportedIntervals < day.expectedIntervals
                ? `${dayLabels[index]} has ${day.reportedIntervals} of ${day.expectedIntervals} intervals.`
                : null,
            )
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
    </section>
  );
}

export function EnergyMix() {
  const { now } = useReservations();
  const firstDay = localFields(now).date;
  const load = useCallback(
    (signal: AbortSignal) => workspaceServices.forecasts.getMix(firstDay, signal),
    [firstDay],
  );
  const { data: report, error } = useRequest(load);
  const [day, setDay] = useState('');
  const [source, setSource] = useState('');
  const [chart, setChart] = useState('stacked');
  const [quickFilter, setQuickFilter] = useState('');
  const visibleDays =
    report?.days
      .map((entry, index) => ({ entry, label: dayLabels[index] ?? '' }))
      .filter(({ entry }) => !day || entry.day === day) ?? [];
  const selectedSources = sources.filter((entry) =>
    source ? source === entry : !quickFilter || category(entry) === quickFilter,
  );

  function reset() {
    setDay('');
    setSource('');
    setChart('stacked');
    setQuickFilter('');
  }

  return (
    <>
      <PageHeader title="Energy Mix" />
      <div className="workspace-toolbar">
        <Select label="Day" value={day} onChange={setDay}>
          <option value="">Day: All 3 days</option>
          {report?.days.map((entry, index) => (
            <option value={entry.day} key={entry.day}>
              {dayLabels[index]}
            </option>
          ))}
        </Select>
        <Select
          label="Energy source"
          value={source}
          onChange={(value) => {
            setSource(value);
            setQuickFilter('');
          }}
        >
          <option value="">Energy source: All ({sources.length})</option>
          {sources.map((entry) => (
            <option key={entry} value={entry}>
              {sourceName(entry)}
            </option>
          ))}
        </Select>
        <Select label="Chart type" value={chart} onChange={setChart}>
          <option value="stacked">Chart type: Stacked bar</option>
          <option value="clean">Chart type: Clean energy</option>
        </Select>
        <Select
          label="Quick filters"
          value={quickFilter}
          onChange={(value) => {
            setQuickFilter(value);
            setSource('');
          }}
        >
          <option value="">Quick filters</option>
          {categories.map((entry) => (
            <option key={entry} value={entry}>
              {entry}
            </option>
          ))}
        </Select>
        <Button className="toolbar-text-button" onClick={reset}>
          Reset filters
        </Button>
      </div>
      {report && (
        <>
          <MixChart
            report={report}
            days={visibleDays}
            selectedSources={selectedSources}
            cleanOnly={chart === 'clean'}
          />
          <MixTable report={report} days={visibleDays} selectedSources={selectedSources} />
        </>
      )}
      {!report && (
        <p className="metadata" role="status">
          {error ? 'The demo forecast could not be loaded.' : 'Loading demo energy forecast…'}
        </p>
      )}
    </>
  );
}
