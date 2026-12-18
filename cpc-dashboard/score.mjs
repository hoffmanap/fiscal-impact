// Scores City Plan Commission agenda items with the fiscal evaluator's own engine.
// Usage: node score.mjs agendas.json scored.json
// The engine (compute, breakEven, defaultAssumptions) is read from the evaluator source so both tools stay in step.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const EVAL = path.join(here, '..', 'fiscal-evaluator', 'fiscal-evaluator.html');
const [inFile = path.join(here, 'data/agendas.json'), outFile = path.join(here, 'data/scored.json')] = process.argv.slice(2);

const html = fs.readFileSync(EVAL, 'utf8');
const a = html.indexOf('// ---- Fiscal engine'), b = html.indexOf('const $=id=>');
if (a < 0 || b < 0) throw new Error('Could not find the fiscal engine in the evaluator source');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(html.slice(a, b) + '\n;globalThis.E={compute,breakEven,defaultAssumptions};', ctx);
const { compute, breakEven, defaultAssumptions } = ctx.E;
const A = defaultAssumptions();
// Alternative views. Lifecycle: headline minus full street replacement, annualized (public network value $3.6B / 2,383 lane mi / 60 yr).
// Stress: lifecycle, plus every department cost fully allocated (variability 100%), plus taxable value at 90% of price.
const REPL_PER_LANE_MI = 3.6e9 / 2383, REPL_LIFE_YR = 60;
function altNet(p, mode) {
  const B = defaultAssumptions();
  if (mode === 'stress') { B.depts.forEach(d => d.varb = 1); B.gfRate *= 0.9; }
  const r = compute(p, B);
  return { total: r.total - r.laneMiles * REPL_PER_LANE_MI / REPL_LIFE_YR, repl: r.laneMiles * REPL_PER_LANE_MI / REPL_LIFE_YR };
}


// Line-by-line breakdown for one view: operating (model as published, with resurfacing), lifecycle (adds replacement of new streets), stress.
function detailFor(p) {
  const out = {};
  for (const mode of ['operating', 'lifecycle', 'stress']) {
    const B = defaultAssumptions();
    if (mode === 'stress') { B.depts.forEach(d => d.varb = 1); B.gfRate *= 0.9; }
    const r = compute(p, B);
    const dept = (names, sel) => B.depts.filter(d => sel(d)).reduce((s, d) => s + (d.nexus === 'res' ? r.resHours / B.resHours : r.svcHours / B.totalHours) * d.net * d.varb, 0);
    const core = d => /^(Fire|Police|Public Health)$/.test(d.name);
    const share = B.depts.filter(d => !core(d) && d.nexus === 'svc')[0].varb;
    const repl = mode === 'operating' ? 0 : r.laneMiles * REPL_PER_LANE_MI / REPL_LIFE_YR;
    let raw = 0; const L = (g, l, v, n) => { raw += v; return { g, l, v: Math.round(v), n: n || '' }; };
    const lines = [
      L('Revenue', 'General Fund property tax', r.gf.rev.property, `$${(r.value / 1e6).toFixed(2)}M taxable value at ${(B.gfRate).toFixed(4)} per $100${mode === 'stress' ? ' (stress: rate x 0.9)' : ''}`),
      L('Revenue', 'General Fund sales tax', r.gf.rev.sales, `$${Math.round(r.taxable).toLocaleString('en-US')} taxable resident spending`),
      L('Revenue', 'General Fund other revenue', r.gf.rev.other, `${Math.round(r.svcHours).toLocaleString('en-US')} service hours`),
      L('Revenue', 'Sun Metro sales tax', r.sm.rev.sales, ''),
      L('Revenue', 'Sun Metro other revenue', r.sm.rev.other, ''),
      L('Cost', 'Police, Fire and Public Health', -dept(0, core), '100% variable with population in every view'),
      L('Cost', 'Library', -B.depts.filter(d => d.nexus === 'res').reduce((s, d) => s + r.resHours / B.resHours * d.net * d.varb, 0), 'per resident'),
      L('Cost', 'Other General Fund departments', -dept(0, d => !core(d) && d.nexus === 'svc'), `${Math.round(share * 100)}% treated as variable with population`),
      L('Cost', 'Parks', -r.gf.exp.parks, `${B.parkAcresPer1000} acres per 1,000 residents`),
      L('Cost', 'Street maintenance', -r.gf.exp.streets, `${r.laneMiles.toFixed(2)} new lane miles`),
      L('Cost', 'Sun Metro service', -r.sm.exp.services, ''),
      L('Cost', 'Street resurfacing', -r.life, `${r.clMiles.toFixed(2)} new centerline miles`),
      L('Cost', 'Street replacement (annualized)', -repl, mode === 'operating' ? 'not charged in this view' : `${r.laneMiles.toFixed(2)} lane mi x $${Math.round(REPL_PER_LANE_MI).toLocaleString('en-US')} / ${REPL_LIFE_YR} yr`)
    ];
    out[mode] = { lines, total: Math.round(raw), inputs: { residents: Math.round(r.pop), value: Math.round(r.value), service_hours: Math.round(r.svcHours), lane_miles: +r.laneMiles.toFixed(2) } };
  }
  return out;
}

const RES = ['sfd', 'sfa', 'mf'], COM = ['retail', 'office', 'ind', 'lodging'];
// Break-even average home value under an alternative view: scale residential values until the view's net is zero.
function beView(p, mode) {
  const eff = k => (p.unitVal && +p.unitVal[k] > 0) ? +p.unitVal[k] : A.lu[k].value;
  const units = RES.reduce((s, k) => s + (+p[k] || 0), 0); if (!(units > 0)) return null;
  const valRes = RES.reduce((s, k) => s + (+p[k] || 0) * eff(k), 0);
  const at = m => { const q = Object.assign({}, p, { unitVal: {} }); RES.forEach(k => q.unitVal[k] = eff(k) * m); return altNet(q, mode).total; };
  if (at(0.02) >= 0) return Math.round(0.02 * valRes / units);
  if (at(8) < 0) return null;
  let lo = 0.02, hi = 8; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (at(m) >= 0) hi = m; else lo = m; }
  return Math.round(hi * valRes / units);
}
const NON_DEV = /minutes|waiver|sidewalk|extension|appeal|amendment to the code|text amendment|election|briefing|discussion/i;
const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;

function score(it) {
  const pr = it.program || {};
  const units = RES.reduce((s, k) => s + (num(pr[k]) || 0), 0);
  const sf = COM.reduce((s, k) => s + (num(pr[k]) || 0), 0);
  const acres = num(it.acres);
  const row = { units, nonres_sf: sf, net_annual: null, net_lifecycle: null, net_stress: null, be_lifecycle: null, be_stress: null, street_replacement: null, before_resurf: null, net_per_acre: null, breakeven_value: null, street_basis: '', missing: [] };
  if (it.scorable === false || (!it.scorable && NON_DEV.test(it.type + ' ' + (it.title || '')))) { row.status = it.statusLabel || 'Not scored'; row.missing = [it.reason || 'Not a development proposal']; return row; }
  if (!(acres > 0)) row.missing.push('site acreage');
  if (!(units > 0 || sf > 0)) row.missing.push('units or floor area');
  if (row.missing.length) { row.status = 'Needs input'; return row; }

  const segs = Array.isArray(it.segs) ? it.segs : null;
  let streetMode = 'uniform', basis = 'Assumed: 1.54 lane mi/acre (model average)';
  if (it.privateStreets || it.noNewStreets) { streetMode = 'actual'; basis = it.privateStreets ? 'Private streets: no City cost' : 'No new public streets'; }
  else if (segs && segs.length) { streetMode = 'actual'; basis = 'From plat: ' + segs.map(s => `${s.len} ft ${s.type}`).join(', '); }
  else if (!/subdivision|plat|major|combination|preliminary/i.test(it.type || '')) { streetMode = 'actual'; basis = 'Assumed: no new public streets (rezoning or permit on an existing parcel)'; }
  const p = { acres, placeType: it.placeType || 2, streetMode, segs: segs || [], laneMiles: 0, includeDS: false, lifecycle: true, unitVal: Object.assign({}, it.existingBuildings ? { mf: 82426 } : {}, it.unitVal || {}) };
  RES.concat(COM).forEach(k => p[k] = num(pr[k]) || 0);
  if (streetMode === 'uniform') {
    // The model-average street rate is not credible for a specific plat (it implies far more pavement than the site), so hold the score until street lengths are read from the plat.
    // Indicative only: Golden Valley's plat works out to about 0.087 new lane miles per acre.
    const q = Object.assign({}, p, { streetMode: 'actual', laneMiles: 0.087 * acres });
    const ind = altNet(q, 'lifecycle').total;
    row.status = 'Needs input'; row.missing = ['street lengths from the plat'];
    row.notes_extra = `Indicative only: at Golden Valley's street density (0.087 lane mi/acre) the lifecycle net would be about ${ind < 0 ? '-' : '+'}$${Math.abs(Math.round(ind)).toLocaleString('en-US')} a year.`;
    row.indicative_lifecycle = Math.round(ind);
    return row;
  }
  const r = compute(p, A);
  const be = units > 0 ? breakEven(p, A) : null;
  const lc = altNet(p, 'lifecycle'), st = altNet(p, 'stress');
  Object.assign(row, {
    status: r.total >= 0 ? 'Net positive' : 'Net negative',
    net_annual: Math.round(r.total), net_lifecycle: Math.round(lc.total), net_stress: Math.round(st.total), be_lifecycle: beView(p, 'lifecycle'), be_stress: beView(p, 'stress'), street_replacement: Math.round(lc.repl), before_resurf: Math.round(r.totalOp), net_per_acre: Math.round(r.perAcreNet),
    gf_net: Math.round(r.gf.net), sm_net: Math.round(r.sm.net), resurfacing: Math.round(r.life),
    lane_miles: +r.laneMiles.toFixed(3), detail: detailFor(p), breakeven_value: be && be.avg ? Math.round(be.avg) : null, street_basis: basis
  });
  if (/^Assumed/.test(basis)) row.missing.push('street lengths (assumed)');
  return row;
}

const src = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const GEO_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'geocode.json');
const GEO = fs.existsSync(GEO_FILE) ? JSON.parse(fs.readFileSync(GEO_FILE, 'utf8')) : {};
const rows = [];
for (const m of src.meetings) for (const it of m.items) {
  const s = score(it);
  rows.push({
    meeting: m.date, item: it.item ?? '', case_no: it.case ?? '', type: it.type ?? '', title: it.title ?? '', location: it.location ?? '',
    district: it.district ?? '', acres: num(it.acres), zone_from: it.zoneFrom ?? '', zone_to: it.zoneTo ?? '', staff_rec: it.staffRec ?? '',
    outcome: it.outcome ?? '', notes: [it.notes, s.notes_extra].filter(Boolean).join(' '), source: it.source ?? m.agendaUrl ?? '', lat: GEO[(it.location ?? '').trim()]?.[0] ?? null, lng: GEO[(it.location ?? '').trim()]?.[1] ?? null, geo_basis: GEO[(it.location ?? '').trim()]?.[2] ?? '', ...s, missing: s.missing.join('; ')
  });
}
const code = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
fs.writeFileSync(outFile, JSON.stringify({ rows, meta: [
  { label: 'score.mjs', value: code, type: 'code', lang: 'javascript' },
  { label: 'Engine', value: 'compute() and breakEven() from the El Paso Development Fiscal Evaluator (EPS Envision El Paso model, FY2025), network resurfacing basis $75M / 2,383 centerline mi' },
  { label: 'Input', value: path.basename(inFile) }
] }, null, 1));
console.log(`Scored ${rows.length} items -> ${outFile}`);
