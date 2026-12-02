// Visa rules for Singapore passports, from the "Can I enter?" dataset (canienter.com,
// CC BY-NC 4.0). The free live API allows only 5 checks a day, so scripts/build-visa.mjs
// downloads the dataset digest once and saves Singapore's row to data/visa.json.

const REQUIREMENTS = ['visa_free', 'visa_on_arrival', 'eta', 'e_visa', 'visa_required', 'no_admission'];

// "SGP Singapore — visa_free: JPN(90) BLZ; visa_on_arrival: NPL; ..."
export function parseVisaRow(line) {
  const [head, body = ''] = line.split(' — ');
  const rules = {};
  for (const part of body.split(';')) {
    const [kind, list = ''] = part.split(':').map((s) => s.trim());
    if (!REQUIREMENTS.includes(kind)) continue;
    for (const token of list.split(/\s+/).filter(Boolean)) {
      const m = /^([A-Z]{3})(?:\((\d+)\))?$/.exec(token);
      if (m) rules[m[1]] = { requirement: kind, days: m[2] ? Number(m[2]) : null };
    }
  }
  return { passport: head.trim().slice(0, 3), rules };
}

export function visaLine(rule, tripDays) {
  switch (rule?.requirement) {
    case 'visa_free':
      if (rule.days && tripDays > rule.days) return { tone: 'danger', text: `Visa-free for only ${rule.days} days, shorter than your ${tripDays}-day trip` };
      return { tone: 'good', text: rule.days ? `Visa-free for Singapore passports, up to ${rule.days} days` : 'Visa-free for Singapore passports' };
    case 'visa_on_arrival': return { tone: 'muted', text: 'Visa on arrival for Singapore passports' };
    case 'eta': return { tone: 'warn', text: 'Electronic travel authorisation (ETA) needed before you fly' };
    case 'e_visa': return { tone: 'warn', text: 'e-Visa needed: apply online before you go' };
    case 'visa_required': return { tone: 'danger', text: 'Visa required: apply well before you go' };
    case 'no_admission': return { tone: 'danger', text: 'Singapore passports are not currently admitted' };
    default: return { tone: 'muted', text: 'Check the visa rules before you book' };
  }
}
