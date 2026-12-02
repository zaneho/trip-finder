import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVisaRow, visaLine } from '../src/visa.js';

const ROW = 'SGP Singapore — visa_free: JPN(90) THA(60) BLZ; visa_on_arrival: NPL LKA; eta: AUS GBR; e_visa: IND; visa_required: AFG; no_admission: XXX';

test('parse a passport row into rules by destination', () => {
  const r = parseVisaRow(ROW);
  assert.equal(r.passport, 'SGP');
  assert.deepEqual(r.rules.JPN, { requirement: 'visa_free', days: 90 });
  assert.deepEqual(r.rules.BLZ, { requirement: 'visa_free', days: null });
  assert.deepEqual(r.rules.NPL, { requirement: 'visa_on_arrival', days: null });
  assert.deepEqual(r.rules.AUS, { requirement: 'eta', days: null });
  assert.deepEqual(r.rules.IND, { requirement: 'e_visa', days: null });
  assert.deepEqual(r.rules.AFG, { requirement: 'visa_required', days: null });
  assert.deepEqual(r.rules.XXX, { requirement: 'no_admission', days: null });
});

test('visa lines and tone', () => {
  assert.deepEqual(visaLine({ requirement: 'visa_free', days: 90 }, 9), { tone: 'good', text: 'Visa-free for Singapore passports, up to 90 days' });
  assert.deepEqual(visaLine({ requirement: 'visa_free', days: 15 }, 21), { tone: 'danger', text: 'Visa-free for only 15 days, shorter than your 21-day trip' });
  assert.deepEqual(visaLine({ requirement: 'visa_free', days: null }, 9), { tone: 'good', text: 'Visa-free for Singapore passports' });
  assert.deepEqual(visaLine({ requirement: 'visa_on_arrival', days: null }, 9), { tone: 'muted', text: 'Visa on arrival for Singapore passports' });
  assert.deepEqual(visaLine({ requirement: 'eta', days: null }, 9), { tone: 'warn', text: 'Electronic travel authorisation (ETA) needed before you fly' });
  assert.deepEqual(visaLine({ requirement: 'e_visa', days: null }, 9), { tone: 'warn', text: 'e-Visa needed: apply online before you go' });
  assert.deepEqual(visaLine({ requirement: 'visa_required', days: null }, 9), { tone: 'danger', text: 'Visa required: apply well before you go' });
  assert.deepEqual(visaLine({ requirement: 'no_admission', days: null }, 9), { tone: 'danger', text: 'Singapore passports are not currently admitted' });
  assert.deepEqual(visaLine(undefined, 9), { tone: 'muted', text: 'Check the visa rules before you book' });
});
