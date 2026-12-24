#!/usr/bin/env node
/* Puts page.html, core.js and tables.json together into one index.html that needs nothing else.
 *
 *   node build.js                 core.js and tables.json lie next to this script, index.html is written there
 *   node build.js DIR             core.js and tables.json lie in DIR
 *   node build.js DIR OUT.html    and the page is written to OUT.html
 *
 * New core.js or tables.json: run it again, nothing else to do. Needs Node 18 or newer and no packages.
 */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const here = __dirname, dir = path.resolve(process.argv[2] || here), out = path.resolve(process.argv[3] || path.join(here, 'index.html'));
const stop = text => { console.error('Not built: ' + text); process.exit(1); };
// Browsers count line ends as \n when they check a script against the security rule, so Windows line ends have to go first
const read = f => { let s; try { s = fs.readFileSync(f, 'utf8'); } catch (e) { stop('can\'t read ' + f); } return s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); };
const sha = (s, form) => crypto.createHash('sha256').update(s, 'utf8').digest(form);

const page = read(path.join(here, 'page.html')), core = read(path.join(dir, 'core.js')), text = read(path.join(dir, 'tables.json'));

// Does this core.js still have what the page calls?
let tables, api; try { tables = JSON.parse(text); } catch (e) { stop('tables.json is not valid JSON (' + e.message + ')'); }
for (const k of ['version', 'game', 'dlc', 'label']) { if (!tables[k]) { stop('tables.json has no "' + k + '"'); } }
try { api = require(path.join(dir, 'core.js'))(tables); } catch (e) { stop('core.js does not load (' + e.message + ')'); }
for (const f of ['inspect', 'off', 'on', 'prove']) { if (typeof api[f] !== 'function') { stop('core.js has no ' + f + '()'); } }

// Data inside a script element: without a single "<" nothing in it can end the element early
const data = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const put = (s, mark, value) => { const l = s.split(mark); if (l.length !== 2) { stop('page.html needs ' + mark + ' exactly once, found ' + (l.length - 1)); } return l.join(value); };
const stamp = 'core ' + sha(core, 'hex').slice(0, 8) + ', tables ' + sha(text, 'hex').slice(0, 8);

let html = page;
// The security rule: only this script and this style run, the worker comes out of the page itself, nothing can be fetched, sent or framed, and text can't become HTML.
const inline = tag => [...html.matchAll(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>', 'g'))].map(m => '\'sha256-' + sha(m[1], 'base64') + '\'').join(' ') || stop('page.html has no <' + tag + '>');
const rule = ['default-src \'none\'', 'script-src ' + inline('script'), 'style-src ' + inline('style'), 'worker-src blob:', 'img-src data:', 'connect-src \'none\'', 'form-action \'none\'', 'base-uri \'none\'', 'require-trusted-types-for \'script\'', 'trusted-types dlc-switch'].join('; ');
html = put(html, '{{CSP}}', rule);
html = put(html, '{{STAMP}}', data(stamp));
html = put(html, '{{TABLES}}', data(tables));
html = put(html, '{{CORE}}', data(core));

fs.writeFileSync(out, html);
console.log('Built ' + out + '\n  ' + Math.round(Buffer.byteLength(html) / 1000) + ' KB, tool ' + tables.version + ' for game ' + tables.game + ' and DLC ' + tables.dlc + '\n  ' + stamp);
