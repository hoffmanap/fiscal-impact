// Builds the standalone dashboard: node build.mjs [scored.json] [out.html]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [inF = path.join(here, 'data/scored.json'), outF = path.join(here, 'cpc-dashboard.html')] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(inF, 'utf8')); const rows = d.rows || d;
const t = fs.readFileSync(path.join(here, 'template.html'), 'utf8');
fs.writeFileSync(outF, t.replace('__DATA__', () => JSON.stringify(rows).replace(/<\//g, '<\\/')));
console.log('Wrote', outF, rows.length, 'rows');
