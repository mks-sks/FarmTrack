/** Shared request validation and accounting primitives. Money is stored in integer paise. */
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const kinds = ['activity', 'income', 'expense'];
export const categories = {
  activity: ['Sowing', 'Irrigation', 'Fertilizing', 'Harvesting', 'Inspection', 'Other'],
  expense: ['Seeds', 'Fertilizer', 'Labor', 'Irrigation', 'Equipment', 'Transport', 'Other'],
  income: ['Crop sale', 'Livestock sale', 'Subsidy', 'Other']
};
export function str(value, label, max, optional = false) {
  if (optional && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string') throw new HttpError(400, label + ' must be text.');
  const s = value.trim();
  if ((!optional && !s) || s.length > max) throw new HttpError(400, label + ' must be ' + (optional ? 'at most ' : 'between 1 and ') + max + ' characters.');
  return s;
}
export function positiveId(value, label = 'ID') {
  const n = Number(value);
  if ((typeof value !== 'string' && typeof value !== 'number') || !Number.isSafeInteger(n) || n <= 0 || !/^\d+$/.test(String(value))) throw new HttpError(400, 'Invalid ' + label + '.');
  return n;
}
export function validDate(value, label = 'Date') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '2100-12-31') throw new HttpError(400, label + ' must be a date from 1900 through 2100.');
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== value) throw new HttpError(400, 'Invalid ' + label.toLowerCase() + '.');
  return value;
}
export function emailAddress(value) {
  const email = str(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  return email;
}
export function passwordValue(value) {
  if (typeof value !== 'string' || value.length < 10 || value.length > 128) throw new HttpError(400, 'Password must be 10–128 characters.');
  return value;
}
export function landInput(body) {
  const area = Number(body.area);
  if ((typeof body.area !== 'number' && typeof body.area !== 'string') || !Number.isFinite(area) || area < 0.01 || area > 100000 || !/^\d+(?:\.\d{1,2})?$/.test(String(body.area))) throw new HttpError(400, 'Area must be between 0.01 and 100,000 hectares, with up to 2 decimals.');
  return {name: str(body.name, 'Land name', 80), area, soil: str(body.soil, 'Soil type', 60), crop: str(body.crop, 'Crop', 80), irrigation: str(body.irrigation, 'Irrigation', 60, true), location: str(body.location, 'Location', 100, true), notes: str(body.notes, 'Notes', 500, true)};
}
export function amountPaise(value) {
  if (typeof value !== 'number' && typeof value !== 'string') throw new HttpError(400, 'Enter a positive amount.');
  const s = String(value);
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(s)) throw new HttpError(400, 'Amount must have up to two decimals and be below ₹1 billion.');
  const [whole, fraction=''] = s.split('.');
  const p = Number(whole)*100 + Number(fraction.padEnd(2,'0'));
  if (p <= 0) throw new HttpError(400, 'Amount must be positive.');
  return p;
}
export function entryInput(body) {
  const kind = body.kind;
  if (!kinds.includes(kind)) throw new HttpError(400, 'Select activity, income or expense.');
  if (!categories[kind].includes(body.category)) throw new HttpError(400, 'Select a valid category.');
  return {land_id:positiveId(body.land_id, 'land'), kind, category:body.category, date:validDate(body.date), amount_paise:kind==='activity' ? 0 : amountPaise(body.amount), note:str(body.note, 'Description', 500, true)};
}
export function filters(params) {
  const out = {};
  if (params.get('land')) out.land = positiveId(params.get('land'), 'land');
  if (params.get('from')) out.from = validDate(params.get('from'), 'Start date');
  if (params.get('to')) out.to = validDate(params.get('to'), 'End date');
  if (out.from && out.to && out.from > out.to) throw new HttpError(400, 'Start date must be before or equal to end date.');
  if (params.get('kind')) {
    if (!kinds.includes(params.get('kind'))) throw new HttpError(400, 'Invalid entry type.');
    out.kind=params.get('kind');
  }
  return out;
}
export const rupees = paise => (paise/100).toFixed(2);
export function csvCell(value) {
  let s = String(value ?? '');
  // Spreadsheet formulas from user-controlled strings must remain inert.
  if (/^[\s\uFEFF]*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"','""') + '"';
}
export function recordsCSV(rows) {
  return [['Date','Land','Crop','Type','Category','Amount (INR)','Description'].map(csvCell).join(','), ...rows.map(r => [r.date,r.land_name,r.crop,r.kind,r.category,rupees(r.amount_paise),r.note].map(csvCell).join(','))].join('\r\n') + '\r\n';
}
