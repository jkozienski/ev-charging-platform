import { usePreferences } from '../../app/Preferences';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowDownUp,
  ArrowUp,
  Atom,
  Check,
  CircleDot,
  Droplets,
  Factory,
  Flame,
  Leaf,
  Sun,
  Wind,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Controls';
import { DataError, LoadingPanel } from '../../components/ui/DataState';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { dayStart, instantMs, shiftDay, timeZone } from '../../lib/time';
import type { Message } from '../../locales/messages';
import { useEnergy } from './EnergyProvider';
import { cleanSources, sources } from './models';
import type { DayMix, EnergyMixReport, EnergySource } from './models';
import { StackedAreaChart } from './StackedAreaChart';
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
const dayLabels = ['Today', 'Tomorrow', 'Day after'] as const;
const defaultChart = 'stacked';
const categories = ['Clean', 'Fossil', 'Other'] as const;
const chartGroups: readonly { label: Message; tone: string; sources: readonly EnergySource[] }[] = [
  { label: 'Wind', tone: 'wind', sources: ['wind'] },
  { label: 'Solar / Hydro', tone: 'clean', sources: ['solar', 'hydro'] },
  { label: 'Nuclear / Biomass', tone: 'nuclear', sources: ['nuclear', 'biomass'] },
  {
    label: 'Gas / Coal / Imports / Other',
    tone: 'gas',
    sources: ['gas', 'coal', 'imports', 'other'],
  },
];

const sourceNames = {
  wind: 'Wind',
  nuclear: 'Nuclear',
  solar: 'Solar',
  hydro: 'Hydro',
  biomass: 'Biomass',
  gas: 'Gas',
  coal: 'Coal',
  imports: 'Imports',
  other: 'Other',
} as const satisfies Record<EnergySource, Message>;

function category(source: EnergySource) {
  if (cleanSources.some((clean) => clean === source)) return 'Clean';
  return source === 'gas' || source === 'coal' ? 'Fossil' : 'Other';
}

interface VisibleDay {
  entry: DayMix;
  label: string;
}

interface MixColumn {
  key: string;
  label: string;
  numeric?: boolean;
  value: (source: EnergySource) => string | number | null;
}

function MixChart({
  report,
  days,
  selectedSources,
  chart,
  individualSources,
}: {
  report: EnergyMixReport;
  days: VisibleDay[];
  selectedSources: readonly EnergySource[];
  chart: string;
  individualSources: boolean;
}) {
  const {
    t,
    format: { formatDay, formatPercent },
  } = usePreferences();
  const first = days[0]?.entry.day;
  const last = days.at(-1)?.entry.day;
  const start = first ? dayStart(first) : 0;
  const end = last ? dayStart(shiftDay(last, 1)) : 0;
  const cleanOnly = chart === 'clean';
  const showArea =
    chart === 'area' &&
    report.intervals.some(({ start: timestamp, mix }) => {
      const time = instantMs(timestamp);
      return mix && time >= start && time < end;
    });
  const period =
    first && last ? formatDay(first) + (first === last ? '' : ` – ${formatDay(last)}`) : '';
  const groups = individualSources
    ? selectedSources.map((source) => ({
        sources: [source],
        tone: source,
        label: t(sourceNames[source]),
      }))
    : chartGroups.flatMap((group) => {
        const included = group.sources.filter((source) => selectedSources.includes(source));
        if (!included.length) return [];
        return [
          {
            ...group,
            sources: included,
            label:
              included.length === group.sources.length
                ? t(group.label)
                : included.map((source) => t(sourceNames[source])).join(' / '),
          },
        ];
      });
  const best = report.days.find(({ day }) => day === report.cleanestDay);

  return (
    <section id="energy-mix-chart" className="panel energy-chart" aria-labelledby="generation-mix">
      <div className="section-heading">
        <div>
          <h2 id="generation-mix">
            {t(
              showArea
                ? 'Energy generation forecast'
                : cleanOnly
                  ? 'Clean energy comparison'
                  : 'Generation mix comparison',
            )}{' '}
            ({period})
          </h2>
          {showArea && <p className="metadata">{t('Half-hourly energy mix.')}</p>}
        </div>
        <div className="chart-legend">
          {(cleanOnly ? [{ label: t('Clean energy'), tone: 'clean' }] : groups).map(
            ({ label, tone }) => (
              <span key={tone}>
                <i className={`source-color source-color--${tone}`} aria-hidden="true" />
                {label}
              </span>
            ),
          )}
        </div>
      </div>
      {chart === 'area' && !showArea && (
        <p className="metadata">
          {t('Half-hourly fuel shares are unavailable. Showing daily averages.')}
        </p>
      )}
      {showArea ? (
        <StackedAreaChart
          days={days.map(({ entry }) => entry.day)}
          intervals={report.intervals}
          series={groups}
          start={start}
          end={end}
        />
      ) : (
        <div className="energy-chart__rows">
          {days.map(({ entry: day, label }) => {
            const mix = day.mix;
            const segments = cleanOnly
              ? day.clean == null
                ? []
                : [{ label: t('Clean energy'), tone: 'clean', amount: day.clean }]
              : groups.map((group) => ({
                  ...group,
                  amount: mix ? group.sources.reduce((sum, source) => sum + mix[source], 0) : 0,
                }));
            const incomplete = day.reportedIntervals !== day.expectedIntervals;
            const share =
              individualSources && mix
                ? segments.reduce((sum, segment) => sum + segment.amount, 0)
                : day.clean;

            return (
              <div className="energy-chart__row" key={day.day}>
                <span>
                  {label} ({formatDay(day.day)}){' '}
                  {incomplete && <span className="forecast-note">· {t('Incomplete')}</span>}
                </span>
                <div
                  className="energy-chart__bar"
                  role="img"
                  aria-label={
                    !mix
                      ? t('No forecast data')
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
                <strong
                  className={
                    !individualSources && day.day === report.cleanestDay ? 'clean-value' : undefined
                  }
                >
                  {formatPercent(share)}
                </strong>
              </div>
            );
          })}
        </div>
      )}
      <div className="section-heading metadata">
        <p>
          {best
            ? t('Cleanest complete day: {date} · {value} clean', {
                date: formatDay(best.day),
                value: formatPercent(best.clean),
              })
            : t('No complete day to compare.')}
        </p>
        <p>{t('UK time ({zone})', { zone: timeZone })}</p>
      </div>
    </section>
  );
}

function MixTable({
  report,
  days,
  selectedSources,
  chartSources,
  onToggleSource,
}: {
  report: EnergyMixReport;
  days: VisibleDay[];
  selectedSources: readonly EnergySource[];
  chartSources: readonly EnergySource[];
  onToggleSource: (source: EnergySource) => void;
}) {
  const {
    language,
    t,
    format: { formatPercent },
  } = usePreferences();
  const [sort, setSort] = useState<{ key: string; direction: 'ascending' | 'descending' }>();
  const columns: MixColumn[] = [
    { key: 'source', label: t('Energy source'), value: (source) => t(sourceNames[source]) },
    { key: 'classification', label: t('Classification'), value: (source) => t(category(source)) },
    ...days.map(({ entry, label }) => ({
      key: entry.day,
      label,
      numeric: true,
      value: (source: EnergySource) => entry.mix?.[source] ?? null,
    })),
    {
      key: 'average',
      label: t('3-day average'),
      value: (source) => report.average?.[source] ?? null,
    },
  ];
  const sortedColumn = sort && columns.find(({ key }) => key === sort.key);
  const orderedSources =
    sort && sortedColumn
      ? [...selectedSources].sort((first, second) => {
          const a = sortedColumn.value(first);
          const b = sortedColumn.value(second);
          if (a === null) return b === null ? 0 : 1;
          if (b === null) return -1;
          const order =
            typeof a === 'number' && typeof b === 'number'
              ? a - b
              : String(a).localeCompare(String(b), language);
          return sort.direction === 'ascending' ? order : -order;
        })
      : selectedSources;

  function sortBy(key: string) {
    setSort((previous) => ({
      key,
      direction:
        previous?.key === key && previous.direction === 'ascending' ? 'descending' : 'ascending',
    }));
  }

  return (
    <section aria-labelledby="source-breakdown">
      <div className="section-heading table-heading">
        <h2 id="source-breakdown">{t('Energy source breakdown')}</h2>
        <span className="metadata">
          {t('Generation sources: {count}', { count: selectedSources.length })}
        </span>
      </div>
      <div className="table-frame">
        <table className="data-table" aria-labelledby="source-breakdown">
          <thead>
            <tr>
              {columns.map(({ key, label, numeric }) => {
                const direction = sort?.key === key ? sort.direction : undefined;
                const Icon =
                  direction === 'ascending'
                    ? ArrowUp
                    : direction === 'descending'
                      ? ArrowDown
                      : ArrowDownUp;
                return (
                  <th
                    key={key}
                    scope="col"
                    className={numeric ? 'numeric' : undefined}
                    aria-sort={direction}
                  >
                    <button className="energy-sort" type="button" onClick={() => sortBy(key)}>
                      {label}
                      <Icon size={14} aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {orderedSources.map((source) => {
              const SourceIcon = sourceIcons[source];
              const classification = category(source);
              const average = report.average?.[source] ?? null;
              return (
                <tr key={source}>
                  <th scope="row">
                    <button
                      type="button"
                      className="table-icon energy-source-toggle"
                      aria-pressed={chartSources.includes(source)}
                      aria-controls="energy-mix-chart"
                      onClick={() => onToggleSource(source)}
                    >
                      <SourceIcon size={16} aria-hidden="true" />
                      {t(sourceNames[source])}
                      <Check className="energy-source-toggle__check" size={14} aria-hidden="true" />
                    </button>
                  </th>
                  <td>
                    <StatusBadge tone={classification === 'Clean' ? 'success' : 'neutral'}>
                      {t(classification)}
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
    </section>
  );
}

function CoverageSummary({ days }: { days: VisibleDay[] }) {
  const {
    t,
    format: { formatPercent, formatPeriod },
  } = usePreferences();
  const partial = days.filter(({ entry }) => entry.reportedIntervals < entry.expectedIntervals);
  if (!partial.length) return null;

  return (
    <p className="metadata forecast-coverage">
      {t('Averages use available half-hour intervals.')}{' '}
      {partial.map(({ entry: day, label }) => {
        const range = day.coverage?.availableRange;
        const percent =
          day.coverage?.percent ?? (100 * day.reportedIntervals) / day.expectedIntervals;
        return (
          <span key={day.day}>
            {t('{day} has {reported} of {expected} intervals.', {
              day: label,
              reported: day.reportedIntervals,
              expected: day.expectedIntervals,
            })}{' '}
            {range
              ? t('{coverage} coverage, available range {range}.', {
                  coverage: formatPercent(percent),
                  range: formatPeriod(range.start, range.end),
                })
              : t('{coverage} coverage.', { coverage: formatPercent(percent) })}{' '}
            {day.coverage?.hasGaps && t('The available range contains gaps.')}{' '}
          </span>
        );
      })}
    </p>
  );
}

export function EnergyMix() {
  const { t } = usePreferences();
  const { firstDay, report, error, retry } = useEnergy();
  const [day, setDay] = useState('');
  const [source, setSource] = useState('');
  const [chart, setChart] = useState(defaultChart);
  const [quickFilter, setQuickFilter] = useState('');
  const [chartSources, setChartSources] = useState<EnergySource[]>([]);
  const days = dayLabels.flatMap((label, index) => {
    const date = shiftDay(firstDay, index);
    const entry = report?.days.find((item) => item.day === date);
    return entry ? [{ entry, label: t(label) }] : [];
  });
  const selectedDay = days.some(({ entry }) => entry.day === day) ? day : '';
  const visibleDays = days.filter(({ entry }) => !selectedDay || entry.day === selectedDay);
  const selectedSources = sources.filter((entry) =>
    source ? source === entry : !quickFilter || category(entry) === quickFilter,
  );
  const chartSelection = selectedSources.filter((entry) => chartSources.includes(entry));

  function toggleChartSource(entry: EnergySource) {
    setChart((current) => (current === 'clean' ? defaultChart : current));
    setChartSources((previous) =>
      previous.includes(entry) ? previous.filter((item) => item !== entry) : [...previous, entry],
    );
  }

  function reset() {
    setDay('');
    setSource('');
    setChart(defaultChart);
    setQuickFilter('');
    setChartSources([]);
  }

  return (
    <>
      <PageHeader title={t('Energy Mix')} />
      <div className="workspace-toolbar">
        <Select label={t('Day')} value={selectedDay} onChange={setDay}>
          <option value="">{t('Day: All 3 days')}</option>
          {days.map(({ entry, label }) => (
            <option value={entry.day} key={entry.day}>
              {label}
            </option>
          ))}
        </Select>
        <Select
          label={t('Energy source')}
          value={source}
          onChange={(value) => {
            setSource(value);
            setQuickFilter('');
            setChartSources([]);
          }}
        >
          <option value="">{t('Energy source: All ({count})', { count: sources.length })}</option>
          {sources.map((entry) => (
            <option key={entry} value={entry}>
              {t(sourceNames[entry])}
            </option>
          ))}
        </Select>
        <Select
          label={t('Chart type')}
          value={chart}
          onChange={(value) => {
            setChart(value);
            if (value === 'clean') setChartSources([]);
          }}
        >
          <option value="stacked">{t('Chart type: Stacked bar')}</option>
          <option value="area">{t('Chart type: Stacked area')}</option>
          <option value="clean">{t('Chart type: Clean energy')}</option>
        </Select>
        <Select
          label={t('Quick filters')}
          value={quickFilter}
          onChange={(value) => {
            setQuickFilter(value);
            setSource('');
            setChartSources([]);
          }}
        >
          <option value="">{t('Quick filters')}</option>
          {categories.map((entry) => (
            <option key={entry} value={entry}>
              {t(entry)}
            </option>
          ))}
        </Select>
        <Button className="toolbar-text-button" onClick={reset}>
          {t('Reset filters')}
        </Button>
      </div>
      {report && visibleDays.some(({ entry }) => entry.mix !== null) && (
        <>
          <MixChart
            report={report}
            days={visibleDays}
            selectedSources={chartSelection.length ? chartSelection : selectedSources}
            chart={chart}
            individualSources={chartSelection.length > 0}
          />
          <MixTable
            report={report}
            days={visibleDays}
            selectedSources={selectedSources}
            chartSources={chartSelection}
            onToggleSource={toggleChartSource}
          />
        </>
      )}
      {report && !visibleDays.some(({ entry }) => entry.mix !== null) && (
        <p className="panel data-state">{t('No forecast data for the selected days.')}</p>
      )}
      {report && <CoverageSummary days={visibleDays} />}
      {!report &&
        (error ? (
          <DataError error={error} fallback="Could not load the energy forecast." retry={retry} />
        ) : (
          <LoadingPanel />
        ))}
    </>
  );
}
