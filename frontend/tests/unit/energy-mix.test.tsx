// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../../src/app/Preferences';
import { EnergyMix } from '../../src/features/energy/EnergyMix';
import { EnergyProvider } from '../../src/features/energy/EnergyProvider';
import { ReservationContext } from '../../src/features/reservations/useReservations';
import { getMockMix } from '../../src/mocks/forecast';
import { workspaceServices } from '../../src/services/workspace';

vi.mock('../../src/services/workspace', () => ({
  demoMode: false,
  workspaceServices: { forecasts: { getMix: vi.fn() } },
}));

const today = '2026-12-04';
const getMix = vi.mocked(workspaceServices.forecasts.getMix);

function renderMix() {
  return render(
    <PreferencesProvider>
      <ReservationContext.Provider
        value={{
          now: Date.parse(`${today}T12:00:00Z`),
          schedule: undefined,
          refreshing: false,
          retry: vi.fn(),
          openBooking: vi.fn(),
          cancelBooking: vi.fn(),
        }}
      >
        <EnergyProvider>
          <EnergyMix />
        </EnergyProvider>
      </ReservationContext.Provider>
    </PreferencesProvider>,
  );
}

afterEach(() => {
  cleanup();
  getMix.mockReset();
});

it('distinguishes an empty forecast day from zero clean energy and restores the chart on reset', async () => {
  const report = getMockMix(today);
  const missingDay = '2026-12-06';
  getMix.mockResolvedValue({
    ...report,
    cleanestDay: null,
    days: report.days.map((day) =>
      day.day === missingDay ? { ...day, mix: null, clean: null, reportedIntervals: 0 } : day,
    ),
  });
  renderMix();

  const table = await screen.findByRole('table', { name: 'Energy source breakdown' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Day' }), {
    target: { value: missingDay },
  });

  expect(screen.getByText('No forecast data for the selected days.')).toBeTruthy();
  expect(screen.getByText(/Day after has 0 of 48 intervals/).textContent).toContain(
    '0.0% coverage',
  );
  expect(table.isConnected).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByRole('table', { name: 'Energy source breakdown' })).toBeTruthy();
  expect(getMix).toHaveBeenCalledTimes(1);
});

it('shows daily averages when the API has no half-hourly source breakdown', async () => {
  const report = getMockMix(today);
  getMix.mockResolvedValue({
    ...report,
    intervals: report.intervals.map(({ start, clean }) => ({ start, clean })),
  });
  renderMix();

  fireEvent.change(screen.getByRole('combobox', { name: 'Chart type' }), {
    target: { value: 'area' },
  });
  const chart = await screen.findByRole('region', { name: /Generation mix comparison/ });
  expect(within(chart).getAllByRole('img')).toHaveLength(3);
  expect(within(chart).getByText(/Half-hourly fuel shares are unavailable/)).toBeTruthy();
});

it('loads the forecast again after a recoverable error', async () => {
  getMix
    .mockRejectedValueOnce(new Error('Forecast unavailable'))
    .mockResolvedValueOnce(getMockMix(today));
  renderMix();

  expect(await screen.findByText('Could not load the energy forecast.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByRole('table', { name: 'Energy source breakdown' })).toBeTruthy();
  expect(getMix).toHaveBeenNthCalledWith(2, today, expect.any(AbortSignal));
});

it('sorts every column in both directions and keeps sorting when sources are filtered', async () => {
  getMix.mockResolvedValue(getMockMix(today));
  renderMix();
  const table = within(await screen.findByRole('table', { name: 'Energy source breakdown' }));
  const firstRow = () => within(table.getAllByRole('row')[1]!);
  const firstSource = () => firstRow().getByRole('rowheader').textContent;
  const sortBy = (name: string) => fireEvent.click(table.getByRole('button', { name }));

  expect(firstSource()).toBe('Wind');
  sortBy('Energy source');
  expect(firstSource()).toBe('Biomass');
  sortBy('Energy source');
  expect(firstSource()).toBe('Wind');

  sortBy('Classification');
  expect(firstRow().getByRole('cell', { name: 'Clean' })).toBeTruthy();
  sortBy('Classification');
  expect(firstRow().getByRole('cell', { name: 'Other' })).toBeTruthy();

  for (const name of ['Today', 'Tomorrow', 'Day after', '3-day average']) {
    const header = table.getByRole('columnheader', { name });
    sortBy(name);
    expect(firstSource()).toBe('Coal');
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    sortBy(name);
    expect(firstSource()).toBe('Wind');
    expect(header.getAttribute('aria-sort')).toBe('descending');
  }

  fireEvent.change(screen.getByRole('combobox', { name: 'Quick filters' }), {
    target: { value: 'Fossil' },
  });
  expect(table.getAllByRole('rowheader').map((header) => header.textContent)).toEqual([
    'Gas',
    'Coal',
  ]);
  expect(table.getByRole('columnheader', { name: '3-day average' }).getAttribute('aria-sort')).toBe(
    'descending',
  );
});
