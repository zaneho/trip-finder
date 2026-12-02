import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateMonthly } from '../src/climate.js';

// Two Januaries (2021, 2022) of 3 days each, plus one February day.
const daily = {
  time: ['2021-01-01', '2021-01-02', '2021-01-03', '2022-01-01', '2022-01-02', '2022-01-03', '2022-02-01'],
  temperature_2m_max: [2, 4, 6, 0, 2, null, 10],
  temperature_2m_min: [-4, -2, 0, -6, -4, null, 1],
  precipitation_sum: [10, 0.5, 0, 10, 0.2, null, 3],
  snowfall_sum: [2, 0, 0, 2, 0, null, 0],
};

test('rain and snow days are averaged per year', () => {
  const jan = aggregateMonthly(daily)[0];
  assert.equal(jan.rainyDays, 1);   // one day >= 1 mm per year; 0.5 and 0.2 don't count
  assert.equal(jan.snowDays, 1);    // one day with snowfall > 0 per year
});

test('temperatures average across years and skip nulls', () => {
  const jan = aggregateMonthly(daily)[0];
  assert.equal(jan.tmax, 2.8);      // (2+4+6+0+2)/5
  assert.equal(jan.tmin, -3.2);     // (-4-2+0-6-4)/5
});

test('returns 12 months, index 0 = January', () => {
  const months = aggregateMonthly(daily);
  assert.equal(months.length, 12);
  assert.equal(months[1].tmax, 10);
  assert.equal(months[1].rainyDays, 1);
});

test('a month with no data is null', () => {
  assert.equal(aggregateMonthly(daily)[5], null);
});
