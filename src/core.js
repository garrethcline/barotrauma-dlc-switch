/* Switches a Barotrauma multiplayer campaign between "with Home & Harbor" and "without it", and back again.
 *
 * With -> without: everything that only exists in the DLC is taken out and packed into the save itself (one entry in the
 * campaign's own variables, which the game carries along untouched). DLC places on the map become ordinary outposts,
 * fitted DLC devices and guns get the nearest vanilla part, everything else is parked.
 * Without -> with: the parked things go back where they were, on top of everything the crew did in the meantime.
 *
 * No page, no network, no files: bytes in, bytes out. Runs in browsers and in Node. T holds the names and numbers from tables.json.
 */
'use strict';
(function (root, make) {
    if (typeof module === 'object' && module.exports) { module.exports = make; } else { root.makeSwitch = make; }
})(typeof self !== 'undefined' ? self : this, function (TABLES) {

    // ------------------------------------------------------------------ small tools
    const low = s => (s || '').toLowerCase();
    const setOf = l => new Set(l.map(low));
    const bare = o => Object.assign(Object.create(null), o);      // a list that holds only what is written in it, not what every JavaScript object has ("constructor")
    const T = Object.assign({}, TABLES, { stand: bare(TABLES.stand), jobs: bare(TABLES.jobs), always: bare(TABLES.always), nameformat: bare(TABLES.nameformat), renamed: bare(TABLES.renamed), endresearch: bare(TABLES.endresearch), heap: bare(TABLES.heap), less: bare(TABLES.less), rows: bare(TABLES.rows), label: bare(TABLES.label) });
    const sideOf = k => { k = low(k); return k === 'none' ? 'empty' : k === 'abandoned' || k === 'endlocation' ? 'nobody' : 'friendly'; };      // the game clears a place's missions only when this changes (Map.cs, ChangeLocationType)
    const IS = { item: setOf(T.items), fixed: setOf(T.fixed), store: setOf(T.store), wall: setOf(T.walls), place: setOf(T.places), faction: setOf(T.factions), mission: setOf(T.missions), event: setOf(T.events), campaign: setOf(T.campaign),
        gone: setOf(T.goneevents), gonemission: setOf(T.gonemissions), condition: setOf(T.conditions), order: setOf(T.orders), npcset: setOf(T.npcsets), creature: setOf(T.creatures), part: setOf(T.parts), pack: setOf(T.names) };
    class Problem extends Error { constructor(code, text, extra) { super(text); this.code = code; Object.assign(this, extra || {}); } }

    // ------------------------------------------------------------------ XML that comes out exactly as it went in, except for what was changed on purpose
    const ENT = bare({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" });
    const sign = (m, n) => n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    const dec = s => s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e) => e[0] === '#' ? sign(m, e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] === undefined ? m : ENT[e]);
    const enc = s => String(s).replace(/[&<>"\r\n\t]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\r': '&#xD;', '\n': '&#xA;', '\t': '&#x9;' })[c]);
    class El { constructor(n) { this.n = n; this.a = []; this.t = ''; this.s = false; this.k = []; this.c = ''; this.at = ''; } }      // name, attributes [name, raw value, space before, quote], space before the end, <x/>, children, space in </x >
    const WS = /[\s]/;

    const tooMuch = () => new Problem('big', 'This save holds far more than any campaign does. This tool does not open it.');
    const grow = (l, s) => { if (!(s >= 0 && s < 10000)) { throw new Problem('damaged', 'The save file is damaged (slot ' + s + ').'); } while (l.length <= s) { l.push([]); } };      // l: what is in the slots of a container, one list each
    function parse(src) {
        const bad = what => new Problem('xml', 'This file is damaged or is not a Barotrauma save (' + what + ').');
        let p = 0; const L = src.length;
        for (;;) {
            const q = src.indexOf('<', p); if (q < 0) { throw bad('no content'); }
            if (src[q + 1] === '?') { p = src.indexOf('?>', q) + 2; if (p < 2) { throw bad('header'); } }
            else if (src.startsWith('<!--', q)) { p = src.indexOf('-->', q) + 3; if (p < 3) { throw bad('comment'); } }
            else if (src[q + 1] === '!') { p = src.indexOf('>', q) + 1; if (p < 1) { throw bad('header'); } }
            else { p = q; break; }
        }
        const doc = { pre: src.slice(0, p), root: null, post: '' }, stack = []; let cur = null, count = 0;
        while (p < L) {
            if (cur) { const q = src.indexOf('<', p); if (q < 0) { throw bad('cut off'); } if (q > p) { cur.k.push(src.slice(p, q)); } p = q; }
            const c = src[p + 1];
            if (c === '/') {
                const q = src.indexOf('>', p); if (q < 0) { throw bad('cut off'); }
                const raw = src.slice(p + 2, q), n = raw.trimEnd(); if (!cur || n !== cur.n) { throw bad('unexpected </' + n + '>'); }
                cur.c = raw.slice(n.length); cur = stack.pop() || null; p = q + 1; if (!cur) { doc.post = src.slice(p); return doc; } continue;
            }
            if (c === '!' || c === '?') {
                const end = c === '?' ? '?>' : src.startsWith('<!--', p) ? '-->' : ']]>', q = src.indexOf(end, p); if (q < 0) { throw bad('cut off'); }
                cur.k.push(src.slice(p, q + end.length)); p = q + end.length; continue;
            }
            let q = p + 1; while (q < L && !WS.test(src[q]) && src[q] !== '>' && src[q] !== '/') { q++; }
            const e = new El(src.slice(p + 1, q)); if (!e.n) { throw bad('empty tag'); } if (++count > 3e6) { throw tooMuch(); }
            for (;;) {
                let w = q; while (q < L && WS.test(src[q])) { q++; }
                const sp = src.slice(w, q);
                if (src[q] === '>') { e.t = sp; q++; break; }
                if (src[q] === '/' && src[q + 1] === '>') { e.t = sp; e.s = true; q += 2; break; }
                const eq = src.indexOf('=', q); if (eq < 0 || q >= L) { throw bad('attribute'); }
                const n = src.slice(q, eq), qu = src[eq + 1]; if (qu !== '"' && qu !== "'") { throw bad('attribute ' + n.slice(0, 20)); }
                const end = src.indexOf(qu, eq + 2); if (end < 0) { throw bad('cut off'); }
                e.a.push([n, src.slice(eq + 2, end), sp, qu]); q = end + 1;
            }
            p = q; if (cur) { cur.k.push(e); } else { doc.root = e; }
            if (e.s) { if (!cur) { doc.post = src.slice(p); return doc; } } else { if (cur) { stack.push(cur); if (stack.length > 500) { throw bad('too many things inside each other'); } } cur = e; }
        }
        throw bad('cut off');
    }
    function write(e, out) {
        out.push('<', e.n); for (const a of e.a) { out.push(a[2], a[0], '=', a[3], a[1], a[3]); }
        out.push(e.t); if (e.s) { out.push('/>'); return; } out.push('>');
        for (const k of e.k) { if (typeof k === 'string') { out.push(k); } else { write(k, out); } }
        out.push('</', e.n, e.c, '>');
    }
    const xml = e => { const o = []; write(e, o); return o.join(''); };
    const docText = d => d.pre + xml(d.root) + d.post;
    const one = s => parse(s).root;                                        // an element from its text
    const clone = e => one(xml(e));

    const at = (e, n) => { const a = e.a; let l = null; for (let i = 0; i < a.length; i++) { const k = a[i][0]; if (k === n || (k.length === n.length && k.toLowerCase() === (l = l || n.toLowerCase()))) { return i; } } return -1; };
    const raw = (e, n) => { const i = at(e, n); return i < 0 ? undefined : e.a[i][1]; };
    const get = (e, n) => { const i = at(e, n); return i < 0 ? undefined : dec(e.a[i][1]); };
    const has = (e, n) => at(e, n) >= 0;
    // q: space before and quote sign of an attribute that comes back, if they were not the usual ones
    function setRaw(e, n, v, pos, q) {
        e.at = '';
        const i = at(e, n), fit = (s, qu) => qu === "'" ? s.replace(/'/g, '&apos;') : s.replace(/"/g, '&quot;'); if (i >= 0) { e.a[i][1] = fit(v, e.a[i][3]); return; }
        const a = [n, v, ' ', '"']; if (q) { [a[2], a[3]] = q; } a[1] = fit(v, a[3]); if (pos === undefined || pos > e.a.length) { e.a.push(a); } else { e.a.splice(pos, 0, a); }
    }
    const set = (e, n, v) => setRaw(e, n, enc(v));
    const drop = (e, n) => { const i = at(e, n); if (i >= 0) { e.at = ''; e.a.splice(i, 1); } };
    const look = (e, i) => Object.assign({ n: e.a[i][0], i, v: e.a[i][1] }, e.a[i][2] !== ' ' || e.a[i][3] !== '"' ? { q: [e.a[i][2], e.a[i][3]] } : {});      // an attribute as it is, for the parcel
    const isEl = k => typeof k !== 'string';
    const named = (k, n, l) => k.n === n || (k.n.length === n.length && k.n.toLowerCase() === l);
    const els = (e, n) => { const r = [], l = n && n.toLowerCase(); for (const k of e.k) { if (isEl(k) && (!n || named(k, n, l))) { r.push(k); } } return r; };
    const child = (e, n) => { const l = n.toLowerCase(); for (const k of e.k) { if (isEl(k) && named(k, n, l)) { return k; } } return null; };
    const num = v => { const f = parseFloat(v); return isNaN(f) ? undefined : f; };
    // the same value? Small differences only count as none where a number has a decimal point: the game writes those a little differently each time. like: capitals don't matter either
    const NUMBER = /^-?[\d.]+(e-?\d+)?$/i, POINT = /[.e]/i;
    const alike = (a, b, eq) => { if (a === b) { return true; } if (a === undefined || b === undefined) { return false; } const x = a.split(','), y = b.split(','); return x.length === y.length && x.every((v, i) => { const w = y[i]; return eq(v, w) || ((POINT.test(v) || POINT.test(w)) && NUMBER.test(v) && NUMBER.test(w) && Math.abs(v - w) <= 1e-4 * Math.max(1, Math.abs(v))); }); };
    const same = (a, b) => alike(a, b, (v, w) => v === w), like = (a, b) => alike(a, b, (v, w) => low(v) === low(w));
    const words = (e, n) => (get(e, n) || '').split(',').filter(x => x);
    const blank = s => typeof s === 'string' && s.trim() === '';

    // taking a child out remembers where it was and the space in front of it; putting it back undoes exactly that
    function pull(parent, el) {
        let i = parent.k.indexOf(el), w = null; if (i < 0) { throw new Error('not a child'); }
        if (i > 0 && blank(parent.k[i - 1])) { w = parent.k[i - 1]; i--; parent.k.splice(i, 2); } else { parent.k.splice(i, 1); }
        return { i, w, x: xml(el) };
    }
    function put(parent, rec, el) {
        el = el || one(rec.x); let i = rec.i;
        if (parent.s) { parent.s = false; }
        const last = parent.k.length && blank(parent.k[parent.k.length - 1]) ? parent.k.length - 1 : parent.k.length;
        if (i === undefined || i > last) { i = last; } else { while (i > 0 && !(isEl(parent.k[i - 1]) || i === 0)) { if (blank(parent.k[i - 1])) { i--; } else { break; } } }
        const w = rec.w !== undefined ? rec.w : lead(parent);
        if (w === null) { parent.k.splice(i, 0, el); } else { parent.k.splice(i, 0, w, el); }
        return el;
    }
    const lead = parent => { for (let i = 1; i < parent.k.length; i++) { if (isEl(parent.k[i]) && blank(parent.k[i - 1])) { return parent.k[i - 1]; } } return parent.k.length ? null : '\n'; };
    const add = (parent, el) => put(parent, { w: lead(parent) }, el);

    // ------------------------------------------------------------------ the save container
    const MOST = 512 * 1024 * 1024;      // the game itself stops unpacking at 512 MB (SaveUtil.cs)
    async function pump(u8, stream, size, count) {      // count: only how long it gets, nothing is kept
        const w = stream.writable.getWriter(), quiet = () => {}; w.closed.catch(quiet); w.ready.catch(quiet); const done = w.write(u8).then(() => w.close()); done.catch(quiet);      // a damaged file is reported once, by the reading side
        const r = stream.readable.getReader(), l = []; let n = 0;
        for (;;) { const x = await r.read(); if (x.done) { break; } n += x.value.length; if (size !== undefined && n > size) { r.cancel().catch(quiet); if (count) { return n; } throw new Error('longer than it says'); } if (!count) { l.push(x.value); } }
        await done; if (count) { return n; } const out = new Uint8Array(n); let i = 0; for (const x of l) { out.set(x, i); i += x.length; } return out;
    }
    const gzip = u8 => pump(u8, new CompressionStream('gzip'));
    async function gunzip(u8) {
        if (!u8 || u8[0] !== 0x1f || u8[1] !== 0x8b) { throw new Problem('notsave', 'This is not a Barotrauma save file.'); }
        const n = u8.length, size = n < 18 ? 0 : (u8[n - 4] | u8[n - 3] << 8 | u8[n - 2] << 16) + u8[n - 1] * 0x1000000;      // the last four bytes say how long the content is
        const gz = () => new DecompressionStream('gzip');
        try { if (size <= MOST) { return await pump(u8, gz(), size); } await pump(u8, gz(), MOST, true); } catch (e) { throw new Problem('damaged', 'The save file is damaged or incomplete.'); }
        throw new Problem('big', 'This file unpacks to more than 512 MB. The game would not open it either.');
    }
    const text = u8 => { try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(u8); } catch (e) { throw new Problem('damaged', 'The save file is damaged (text).'); } };
    const bytes = s => new TextEncoder().encode(s);

    async function unpack(u8) {
        const d = await gunzip(u8), v = new DataView(d.buffer, d.byteOffset, d.byteLength), files = []; let i = 0;
        const bad = () => new Problem('notsave', 'This is not a Barotrauma save file.');
        while (i < d.length) {
            if (i + 4 > d.length) { throw bad(); } const n = v.getInt32(i, true); i += 4; if (n <= 0 || n > 1000 || i + 2 * n + 4 > d.length) { throw bad(); }
            let name = ''; for (let k = 0; k < n; k++) { name += String.fromCharCode(v.getUint16(i, true)); i += 2; }
            const s = v.getInt32(i, true); i += 4; if (s < 0 || i + s > d.length) { throw bad(); } files.push({ name, data: d.slice(i, i + s) }); i += s; if (files.length > 5000) { throw tooMuch(); }
        }
        return files;
    }
    async function pack(files) {
        let n = 0; for (const f of files) { n += 8 + 2 * f.name.length + f.data.length; }
        const d = new Uint8Array(n), v = new DataView(d.buffer); let i = 0;
        for (const f of files) {
            v.setInt32(i, f.name.length, true); i += 4; for (let k = 0; k < f.name.length; k++) { v.setUint16(i, f.name.charCodeAt(k), true); i += 2; }
            v.setInt32(i, f.data.length, true); i += 4; d.set(f.data, i); i += f.data.length;
        }
        return gzip(d);
    }
    function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) { s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); } return btoa(s); }
    function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) { u[i] = b.charCodeAt(i); } return u; }

    // everything that was opened, with the parts that are looked up again and again
    async function open(input) {
        const files = await unpack(input.save), S = { files, subs: new Map(), ships: new Map(), input };
        const g = files.find(f => low(f.name) === 'gamesession.xml'); if (!g) { throw new Problem('notsave', 'This is not a Barotrauma campaign save.'); }
        S.session = parse(text(g.data)); S.root = S.session.root;
        S.camp = child(S.root, 'MultiPlayerCampaign');
        if (!S.camp) { throw new Problem(child(S.root, 'SinglePlayerCampaign') ? 'single' : 'notcampaign', child(S.root, 'SinglePlayerCampaign') ? 'This is a single-player campaign. The switch only works with multiplayer campaigns so far.' : 'There is no multiplayer campaign in this save.'); }
        let all = 0; for (const f of files) { if (/\.sub$/i.test(f.name)) { const d = await gunzip(f.data); all += d.length; if (all > MOST) { throw tooMuch(); } S.subs.set(f.name.replace(/\.sub$/i, ''), parse(text(d))); } }
        try { S.chars = parse(typeof input.chars === 'string' ? input.chars : text(input.chars)); } catch (e) { if (!(e instanceof Problem)) { throw e; } throw new Problem('notchars', 'The character file (its name ends in _CharacterData.xml) is damaged or is a different kind of file.'); }
        if (low(S.chars.root.n) !== 'characterdata') { throw new Problem('notchars', 'The second file is not the character file of this save. It has the same name as the save and ends in _CharacterData.xml.'); }
        S.map = child(S.camp, 'map'); S.meta = child(S.camp, 'Metadata');
        return S;
    }
    const needMap = S => { if (!S.map || !S.meta) { throw new Problem('notcampaign', 'This campaign has no map or no records, so it cannot be converted.'); } };
    async function close(S) {
        const files = [];
        for (const f of S.files) {
            if (low(f.name) === 'gamesession.xml') { files.push({ name: f.name, data: bytes(docText(S.session)) }); continue; }
            const n = f.name.replace(/\.sub$/i, ''); if (!/\.sub$/i.test(f.name)) { files.push(f); continue; }
            if (S.subs.has(n)) { files.push({ name: f.name, data: S.clean && S.clean.has(n) ? f.data : await gzip(bytes(docText(S.subs.get(n)))) }); }
        }
        for (const [n, d] of S.subs) { if (!files.some(f => low(f.name) === low(n + '.sub'))) { files.push({ name: n + '.sub', data: await gzip(bytes(docText(d))) }); } }
        return { save: await pack(files), chars: bytes(docText(S.chars)) };
    }

    // a checksum over everything except the parcel: on the way back it tells whether the save was touched in between
    function hash(str, seed) {
        let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
        a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (b >>> 0).toString(16) + (a >>> 0).toString(16);
    }
    const veil = s => '#' + hash(s, 24).padStart(16, '0').slice(-6);      // 24 bits: enough to tell a crew apart, too few to say who it is
    const sum = S => [docText(S.session), docText(S.chars), ...[...S.subs].map(([n, d]) => n + docText(d))].map((t, i) => t.length + '.' + hash(t, i)).join();

    // ------------------------------------------------------------------ package list
    const splitPacks = s => s.split(/(?<!\\)\|/);
    const packs = S => splitPacks(get(S.root, 'selectedcontentpackagenames') || '').filter(x => x);
    const isPack = p => IS.pack.has(low(p.trim()));
    const dlcOn = S => packs(S).some(isPack);

    // ------------------------------------------------------------------ the parcel: what is parked, inside the campaign's own variables
    // The name starts with "campaign." because the game clears every other variable when a crew finishes the campaign (CampaignMode.EndCampaign). Version 1.0 called it hhpark
    const KEY = 'campaign.' + T.tag, KEYS = setOf([KEY, T.tag]);
    const parcelEl = S => S.meta && els(S.meta, 'Data').find(d => KEYS.has(low(get(d, 'key'))));
    async function readParcel(S) {
        const e = parcelEl(S), odd = () => new Problem('parcel', 'The parked DLC data in this save is damaged. Use an earlier copy of the save, for example one of the game\'s own backups.'), newer = () => new Problem('parcel', 'The parked DLC data in this save was made by a newer version of this tool. Get the newest one (this page: load it again with Ctrl+F5) and try once more.'); if (!e) { return null; }
        const v = get(e, 'value') || ''; if (!v.startsWith('H1:')) { throw v ? newer() : odd(); }
        let P; try { P = JSON.parse(text(await gunzip(unb64(v.slice(3))))); } catch (x) { throw odd(); }
        if (!P || ![P.steps, P.parts, P.extra].every(Array.isArray) || P.steps.some(s => !s)) { throw odd(); }
        if (P.v > 4 || P.steps.some(s => !Object.prototype.hasOwnProperty.call(BACK, s.o))) { throw newer(); } return P;
    }
    // The ordinary outposts that stand in for places of the DLC: what the crew has left there (what the shops still have, which lockers are empty) waits here while the DLC is on, for the next time it goes off.
    // Otherwise they would be new every time, and switching back and forth would fill the shops. After ten steps of the world without a visit the game itself forgets what a shop has (Map.ProgressWorld, Location.ClearStoresDelay), but not which lockers are empty.
    // One step is ten minutes or a trip, five at most in one round (CampaignMode.GetElapsedWorldSteps). The save counts them itself (map/@worldstepcount)
    const DIARY = KEY + '.outposts', LASTS = 10, diaryEl = S => S.meta && els(S.meta, 'Data').find(d => low(get(d, 'key')) === DIARY), clock = S => { const s = child(S.camp, 'stats') || S.camp; return [num(get(s, 'totalplaytime')) || 0, num(get(s, 'totalpassedlevels')) || 0, num(get(S.map, 'worldstepcount'))]; };
    const seedOf = l => { const v = child(l, 'Level'); return v ? get(v, 'seed') || '' : ''; }, STAYS = ['takenitems', 'InitialPopulation', 'BasePopulation'], SHOPS = ['store', 'lifetimestock', 'killedcharacter'];
    async function readDiary(S) {
        const e = diaryEl(S); if (!e) { return null; } try { const n = JSON.parse(text(await gunzip(unb64((get(e, 'value') || '').slice(3))))), [t, k, w] = clock(S), trips = k - n.c[1], gone = w >= 0 && n.c[2] >= 0 ? w - n.c[2] : Math.max(trips, Math.min(Math.floor((t - n.c[0]) / 600), 5 * Math.max(trips, 1))); return n.v === 1 && n.o === loopsOf(S) && gone >= 0 && n.l.every(q => q.a.every(a => STAYS.includes(a[0]) && typeof a[1] === 'string') && q.x.every(x => SHOPS.includes(low(one(x).n)))) ? { gone, l: n.l } : null; } catch (x) { return null; }      // damaged or from a later version: as if there were none
    }
    async function writeDiary(S, l) {
        const old = diaryEl(S); if (old) { pull(S.meta, old); } if (!l.length) { return; } const e = one('<Data key="' + DIARY + '" value="" type="System.String" />'); set(e, 'value', 'H1:' + b64(await gzip(bytes(JSON.stringify({ v: 1, o: loopsOf(S), c: clock(S), l }))))); add(S.meta, e);
    }
    // before the DLC places are put back: what is there now
    function toDiary(S, P) {
        const r = []; if (S.fresh || S.looped) { return r; }
        for (const s of P.steps) { const l = s.o === 'place' && find(S, s.p); if (!l || IS.place.has(low(get(l, 'type')))) { continue; } const same = low(get(l, 'type')) === low(T.standplace); const a = STAYS.filter(n => has(l, n) && (same || n === 'takenitems')).map(n => [n, raw(l, n)]), x = els(l).filter(k => SHOPS.includes(low(k.n)) && (low(k.n) !== 'store' || (same && get(k, 'identifier')))).map(clone);
            for (const k of x) { for (const y of els(k)) { if (IS.item.has(low(get(y, 'id')))) { pull(k, y); } else { for (const z of els(y)) { if (IS.item.has(low(get(z, 'id')))) { pull(y, z); } } } } } if (a.length || x.length) { r.push({ i: s.p[0], s: seedOf(l), a, x: x.map(xml) }); } } return r;
    }
    function fromDiary(S, l, i) {
        const m = S.diary && S.diary.l.find(q => q.i === 'loc:' + i && q.s === seedOf(l)); if (!m) { return; } for (const [n, v] of m.a) { setRaw(l, n, n === 'takenitems' && has(l, n) ? [...new Set((raw(l, n) + ',' + v).split(',').filter(y => y))].join(',') : v); }      // what they took there before it was the DLC's still counts: the list only ever grows, an entry that fits nothing does nothing
        // a tenth of the money comes back with every step (Location.UpdateStores). Killed people are replaced after five steps, unless hardly anybody is left (Map.ProgressWorld)
        const { gone } = S.diary, x = m.x.map(one), since = e => num(get(e, 'WorldStepsSinceKilled')) || 0, all = num(get(l, 'BasePopulation')), empty = all > 0 && all - x.filter(e => low(e.n) === 'killedcharacter' && since(e) < 5).length < all / 4;
        for (const e of x) { const b = num(get(e, 'balance')), n = low(e.n); if (n === 'store') { if (gone > LASTS) { continue; } if (b < 5000) { set(e, 'balance', Math.min(5000, b + 500 * gone)); } } if (n === 'killedcharacter' && !empty) { set(e, 'WorldStepsSinceKilled', since(e) + gone); } if (n === 'lifetimestock') { for (const k of els(l, n)) { pull(l, k); } } add(l, e); }
    }
    async function writeParcel(S, P) {
        const e = one('<Data key="' + KEY + '" value="" type="System.String" />'); set(e, 'value', 'H1:' + b64(await gzip(bytes(JSON.stringify(P))))); add(S.meta, e); return raw(e, 'value').length;
    }

    // ------------------------------------------------------------------ changes that can be undone: a list of steps, played backwards on the way back
    // where: a path like ['loc:24', 'missions']
    function base(S, name) {
        if (name === 'root') { return S.root; } if (name === 'camp') { return S.camp; } if (name.startsWith('sub:')) { const d = S.subs.get(name.slice(4)); return d ? d.root : null; }
        const [k, i] = [name.slice(0, name.indexOf(':')), name.slice(name.indexOf(':') + 1)];
        if (k === 'loc' || k === 'con') { const c = k === 'loc' ? 'location' : 'connection'; S['_' + k] = S['_' + k] || new Map(els(S.map, c).map((e, n) => [get(e, 'i') || String(n), e])); return S['_' + k].get(i) || null; }
        return null;
    }
    function find(S, path, make) {
        let e = base(S, path[0]);
        for (let i = 1; e && i < path.length; i++) {
            const m = /^([^[]+)(?:\[(.*)\])?$/.exec(path[i]); let f = els(e, m[1]); if (m[2] !== undefined) { f = f.filter(x => (get(x, 'identifier') || '') === m[2]); }
            if (!f.length && make) { if (low(m[1]) === 'store') { return null; } const n = new El(m[1]); n.s = true; n.t = ' '; add(e, n); f = [n]; }      // a shop that has closed meanwhile stays closed
            e = f[0] || null;
        }
        return e;
    }
    const steps = P => P.steps;
    function takeAttr(S, P, path, e, n) { const i = at(e, n); steps(P).push(Object.assign({ o: 'attr', p: path }, look(e, i))); e.a.splice(i, 1); }
    function changeAttr(S, P, path, e, n, v) { const i = at(e, n), was = look(e, i); set(e, n, v); steps(P).push(Object.assign({ o: 'attr', p: path }, was, { w: e.a[i][1] })); }
    function takeEl(S, P, path, parent, el, kind, y) { steps(P).push(Object.assign({ o: 'el', p: path, d: kind }, y ? { y } : {}, pull(parent, el))); }
    // a comma list: only the DLC's names come out
    function takeNames(S, P, path, e, n, test) {
        const v = get(e, n); if (!v) { return 0; } const l = v.split(','), keep = l.filter(x => !test(low(x.trim()))); if (keep.length === l.length) { return 0; }
        const i = at(e, n), was = look(e, i); if (keep.length) { set(e, n, keep.join(',')); } else { e.a.splice(i, 1); }
        steps(P).push(Object.assign({ o: 'names', p: path }, was, { w: keep.length ? e.a[i][1] : null, g: l.filter(x => test(low(x.trim()))) })); return l.length - keep.length;
    }
    // is there already one like it? then the newer one stays
    const twin = {
        mission: (a, b) => get(a, 'prefabid') === get(b, 'prefabid') && get(a, 'destinationindex') === get(b, 'destinationindex'), stock: (a, b) => low(get(a, 'id')) === low(get(b, 'id')), finished: (a, b) => get(a, 'set') === get(b, 'set'),
        section: (a, b) => low(a.n) === low(b.n), pending: (a, b) => low(a.n) === low(b.n), condition: (a, b) => get(a, 'identifier') === get(b, 'identifier'), order: () => false, hire: (a, b) => get(a, 'npcid') === get(b, 'npcid') && low(get(a, 'npcsetid')) === low(get(b, 'npcsetid')) && get(a, 'originalname') === get(b, 'originalname'), creature: (a, b) => get(a, 'seed') === get(b, 'seed') && low(get(a, 'speciesname')) === low(get(b, 'speciesname')), cargo: () => false,
    };
    // Somebody has played the switched off save with the DLC on. It started from zero there, so what was researched or stored since then comes on top of what was parked
    function both(el, now) {
        const name = x => low(get(x, 'identifier') || get(x, 'prefab')), have = new Map(els(el).map(x => [low(x.n) + '|' + name(x), x]));
        for (const [n, v] of now.a) { if (!has(el, n)) { setRaw(el, n, v); } }      // what is being researched now, if nothing was before
        for (const x of els(now)) { const y = name(x) && have.get(low(x.n) + '|' + name(x)); if (!y) { add(el, x); continue; } for (const [n, v] of x.a) { const a = num(dec(v)), b = num(get(y, n)); if (low(n) === 'count') { set(y, n, (a || 0) + (b || 0)); } else if (a > (b || 0) || low(v) === 'true') { setRaw(y, n, v); } } }
    }
    function undo(S, s) {
        // A mission in the outpost itself goes with its people. One that leads to another place stays: the DLC gives some of its story out only once, and keeps their places from changing for as long as they are open
        if (s.d === 'mission' && s.y && !S.fresh) { const l = find(S, s.p.slice(0, 1)), m = one(s.x); if (l && sideOf(get(l, 'type')) !== sideOf(s.y) && !IS.place.has(low(s.y)) && get(m, 'destinationindex') === get(l, 'i')) { S.R.dropped.push(get(m, 'prefabid')); return false; } }
        if (s.d === 'finished' && num(get(S.map, 'worldstepcount')) > S.P.step) { return false; }      // the game forgets those with every step of the world (LevelData.FinishedEvents)
        const e = find(S, s.p, s.o === 'el'); if (!e) { return false; }
        if (s.o === 'attr') {
            const now = raw(e, s.n); if (s.v === undefined) { if (now === s.w) { drop(e, s.n); } return true; } if ((now === undefined ? s.w === undefined : now === s.w) || low(s.n) === 'accentcolor') { setRaw(e, s.n, s.v, s.i, s.q); return true; }      // the color of a save with the DLC, whatever mods have given it meanwhile
            if (s.p.length === 1 && s.p[0] === 'camp' && IS.campaign.has(low(s.n))) { const a = dec(now), b = dec(s.v); if (/^\d+$/.test(a) && /^\d+$/.test(b) ? +b > +a : low(b) === 'true') { setRaw(e, s.n, s.v); } return true; }      // the DLC was switched on by hand meanwhile and counts from zero: the higher number and "true" stay
            return false;
        }
        if (s.o === 'names') {
            const now = raw(e, s.n); if (now === undefined && s.w === null || now === s.w) { setRaw(e, s.n, s.v, s.i, s.q); return true; }
            const l = (now ? dec(now) : '').split(',').filter(x => x), missing = s.g.filter(x => !l.includes(x)); setRaw(e, s.n, enc(l.concat(missing).join(',')), s.i, s.q); return true;
        }
        const el = one(s.x), old = S.fresh ? null : els(e, el.n).find(x => !S.given.has(x) && twin[s.d] && twin[s.d](x, el));
        if (old) { if (s.d === 'section') { both(el, old); e.k[e.k.indexOf(old)] = el; return true; } return false; }
        S.given.add(put(e, s, el)); return true;
    }

    // ------------------------------------------------------------------ the map
    const FACTIONS = ['Faction', 'SecondaryFaction', 'OriginalFaction', 'PreviousFaction'];
    function neighbours(S) {
        const n = new Map(); for (const c of els(S.map, 'connection')) { const [a, b] = (get(c, 'locations') || '').split(',').map(x => x.trim()); if (b === undefined) { continue; } (n.get(a) || n.set(a, []).get(a)).push(b); (n.get(b) || n.set(b, []).get(b)).push(a); } return n;
    }
    // An ordinary outpost belongs to whoever runs the places next to it, or the nearest ones that belong to anybody. sides: who runs what while the DLC is still on
    // foe: a side that would shoot at the crew gets none, as long as the other one lets them in
    function owner(i, near, sides, foe) {
        const seen = new Set([i]); let ring = [i];
        for (;;) {
            ring = [...new Set(ring.flatMap(j => near.get(j) || []))].filter(j => !seen.has(j)); if (!ring.length) { return foe === 'coalition' ? 'separatists' : 'coalition'; } const c = {};
            for (const j of ring) { seen.add(j); const f = sides.get(j); if ((low(f) === 'coalition' || low(f) === 'separatists') && low(f) !== foe) { c[f] = (c[f] || 0) + 1; } }
            const best = Object.keys(c).sort((a, b) => c[b] - c[a] || (low(a) < low(b) ? -1 : 1))[0]; if (best) { return best; }
        }
    }
    function foeOf(S) { const r = n => { const d = els(S.meta, 'Data').find(x => low(get(x, 'key')).replace('.faction.', '.') === 'reputation.' + n); return d ? num(get(d, 'value')) || 0 : 0; }, l = ['coalition', 'separatists'].filter(n => r(n) < -60); return l.length === 1 ? l[0] : null; }      // Reputation.HostileThreshold. The game's name for it is reputation.faction.<side> (Reputation.cs)
    // The game builds a place's name from nameIdentifier and nameFormatIndex, the number of a pattern of that kind of place (Location.cs). Where an ordinary outpost has the same pattern, it gets that number (T.nameformat).
    // Otherwise the name is written down as it stands: with a rawName and without a nameIdentifier the game takes it from there. A place the crew has named itself has a rawName already.
    function keepName(l, kind) {
        if (!get(l, 'nameIdentifier') || get(l, 'rawName')) { return; } const n = T.nameformat[low(kind)]; if (n !== undefined) { set(l, 'nameFormatIndex', n); return; }
        drop(l, 'nameIdentifier'); drop(l, 'nameFormatIndex'); set(l, 'rawName', get(l, 'name') || 'Outpost');
    }
    const ONLYTHERE = ['takenitems', 'locationtypechangecooldown', 'InitialPopulation', 'BasePopulation'];
    function levelNames(S, P, path, lv) {
        let n = 0; for (const a of ['eventhistory', 'nonrepeatableevents']) { n += takeNames(S, P, path, lv, a, x => IS.event.has(x)); }
        const f = child(lv, 'FinishedEvents'); if (f) { for (const x of els(f)) { if (IS.event.has(low(get(x, 'set')))) { takeEl(S, P, path.concat('FinishedEvents'), f, x, 'finished'); n++; } } }
        return n;
    }
    function mapOff(S, P, R) {
        const near = neighbours(S), foe = foeOf(S), sides = new Map(els(S.map, 'location').map(l => [get(l, 'i'), get(l, 'Faction')])); R.places = []; R.missions = [];
        for (const l of els(S.map, 'location')) {
            const i = get(l, 'i'), path = ['loc:' + i], kind = get(l, 'type'), own = IS.place.has(low(kind));
            const lv = child(l, 'Level'); if (lv) { levelNames(S, P, path.concat('Level'), lv); }
            for (const m of els(l, 'missions')) { for (const x of els(m, 'mission')) { if (IS.mission.has(low(get(x, 'prefabid')))) { takeEl(S, P, path.concat('missions'), m, x, 'mission', kind); R.missions.push(get(x, 'prefabid')); } } }
            if (own) {      // a place of the DLC: an ordinary outpost stands there until the DLC is back
                const full = xml(l), f = owner(i, near, sides, foe); R.places.push({ name: get(l, 'name'), type: kind, i });
                set(l, 'type', T.standplace); if (IS.place.has(low(get(l, 'originaltype')))) { set(l, 'originaltype', T.standplace); }
                for (const a of FACTIONS) { if (!has(l, a)) { continue; } if (a === 'Faction') { set(l, a, f); } else { drop(l, a); } }
                if (!has(l, 'Faction')) { set(l, 'Faction', f); } keepName(l, kind); if (get(l, 'LastTypeChangeMessage')) { set(l, 'LastTypeChangeMessage', ''); }      // it tells of the Descendants
                for (const a of ONLYTHERE) { if (a !== 'takenitems') { drop(l, a); } } l.a = l.a.filter(a => !/^proximitytimer/i.test(a[0]));
                for (const k of els(l)) { if (!['level', 'missions', 'lifetimestock'].includes(low(k.n)) && PLACE.has(low(k.n))) { pull(l, k); } }      // what a mod keeps there stays
                fromDiary(S, l, i); if (get(S.map, 'currentlocation') === i && !els(l, 'store').length) { add(l, one('<store />')); }      // The game opens shops when a crew arrives. Where it is already it only does so if there is a shop in the save, and one without a name counts as "make them new" (Location.LoadStores)
                steps(P).push({ o: 'place', p: path, v: full, w: xml(l) }); continue;
            }
            if (IS.place.has(low(get(l, 'originaltype')))) { changeAttr(S, P, path, l, 'originaltype', kind); }
            if (low(get(l, 'nameIdentifier')) === 'locationname.tormsdale' && get(l, 'name')) { takeAttr(S, P, path, l, 'nameIdentifier'); if (has(l, 'nameFormatIndex')) { takeAttr(S, P, path, l, 'nameFormatIndex'); } }      // a DLC place that is an ordinary city by now: only the DLC knows that name, without the number the game takes the one that is written down
            for (const a of FACTIONS) { if (IS.faction.has(low(get(l, a)))) { if (a === 'Faction') { changeAttr(S, P, path, l, a, owner(i, near, sides, foe)); } else { takeAttr(S, P, path, l, a); } } }
            for (const s of els(l, 'store')) {
                const sp = path.concat('store[' + (get(s, 'identifier') || '') + ']');
                for (const x of els(s, 'stock')) { if (IS.item.has(low(get(x, 'id')))) { takeEl(S, P, sp, s, x, 'stock'); } }
                for (const g of ['dailyspecials', 'requestedgoods']) { const c = child(s, g); if (c) { for (const x of els(c)) { if (IS.item.has(low(get(x, 'id')))) { takeEl(S, P, sp.concat(c.n), c, x, 'stock'); } } } }
            }
            for (const x of els(l, 'pendinglocationtypechange')) { if (IS.mission.has(low(get(x, 'missionidentifier')))) { takeEl(S, P, path, l, x, 'pending'); } }
            for (const n of T.placedata) { for (const x of els(l, n)) { const a = alive(l); steps(P).push(Object.assign({ o: 'data', p: path, y: kind }, a ? { h: [a[0], a[1] < 0.25 ? 1 : 0, get(l, 'Faction') || ''] } : {}, pull(l, x))); } }
        }
        for (const c of els(S.map, 'connection')) { const lv = child(c, 'Level'); if (lv) { levelNames(S, P, ['con:' + get(c, 'i'), 'Level'], lv); } }
    }
    // Has the crew finished the campaign meanwhile? The game counts that. It has started every place anew then (CampaignMode.EndCampaign), and so does the DLC with its own things (CampaignEndHooks). What belonged to the round before stays out
    const loopsOf = S => { const d = els(S.meta, 'Data').find(x => low(get(x, 'key')) === 'campaign.endings'); return d ? num(get(d, 'value')) || 0 : 0; };
    const ROUND = setOf(['PlayerHasOwnedOutpost', 'ShortcutsUnlocked', 'DescendantsSpreadingEnabled', 'DescendantsWorldStepsPerSpreadAttempt', 'DescendantsMaxDistanceFromShortcut', 'DescendantsToAdd']);
    // Whoever was ill is healed by the end of the campaign, what does somebody good stays (CharacterHealth.RemoveNegativeAfflictions)
    function before(s, R) { if (s.d === 'condition' && T.healed.includes(low(get(one(s.x), 'identifier')))) { return true; } if (s.d === 'mission') { R.dropped.push(get(one(s.x), 'prefabid')); return true; } return s.d === 'finished' || s.d === 'pending' || s.o === 'names' || (s.o === 'attr' && s.p[0] === 'camp' && ROUND.has(low(s.n))); }
    // Research that hangs on the story starts anew as well, with its recipes (ResearchManager.ResetMetadataDependentResearch)
    function forget(S) {
        const m = child(S.camp, 'ResearchManager'); if (!m) { return; } const x = els(m, 'Research').filter(e => T.endresearch[low(get(e, 'prefab'))]); for (const e of x) { pull(m, e); }
        if (T.endresearch[low(get(m, 'activeresearch'))]) { drop(m, 'activeresearch'); } const lost = setOf(x.filter(e => low(get(e, 'isfinished')) === 'true').flatMap(e => T.endresearch[low(get(e, 'prefab'))])); for (const e of els(S.camp, 'unlockedrecipe')) { if (lost.has(id(e))) { pull(S.camp, e); } }
    }
    // A place that was the DLC's at first and an ordinary one at the end of the round: it is the DLC's again, as with the DLC on (Location.Reset). The DLC keeps its notes, only goods and animals start anew
    function reborn(l, R) {
        const k = l && get(l, 'originaltype'); if (!IS.place.has(low(k)) || low(k) === OWNED || IS.place.has(low(get(l, 'type')))) { return; } set(l, 'type', k); R.places++; if (get(l, 'OriginalFaction')) { set(l, 'Faction', get(l, 'OriginalFaction')); }
        for (const n of ['InitialPopulation', 'BasePopulation']) { drop(l, n); } for (const x of [...els(l, 'store'), ...els(l, 'pendinglocationtypechange')]) { pull(l, x); } for (const n of T.placedata) { for (const d of els(l, n)) { for (const f of FRESH) { for (const x of els(d, f)) { pull(d, x); } } } }
    }
    // A DLC place in the new round: the step as it is played back now, null if the place stays as it is. Their own outposts are only known for their shortcut, what the Descendants have taken over keeps its notes but for goods and animals
    function anew(s, l, R) {
        const v = one(s.v), kind = low(get(v, 'type')), origin = get(v, 'originaltype') || get(v, 'type'), own = kind === OWNED, moved = low(origin) !== kind; if (get(v, 'LastTypeChangeMessage')) { set(v, 'LastTypeChangeMessage', ''); } if (own) { R.ended.push(get(v, 'name')); }
        for (const n of T.placedata) { for (const d of els(v, n)) { if (own && low(get(d, 'HasShortcut')) !== 'true') { pull(v, d); } else if (own) { d.a = d.a.filter(a => low(a[0]) === 'hasshortcut'); d.k = []; d.s = true; d.t = ' '; } else if (moved) { for (const f of FRESH) { for (const x of els(d, f)) { pull(d, x); } } } } }
        if (!IS.place.has(low(origin)) || low(origin) === OWNED) { for (const n of T.placedata) { const d = child(v, n), now = child(l, n); if (now && d) { shortcut(now, d); } else if (d) { add(l, d); } } for (const n of ['rawName', 'nameIdentifier', 'nameFormatIndex']) { if (has(v, n)) { setRaw(l, n, raw(v, n)); } else { drop(l, n); } } if (own) { firstSide(l, v, get(one(s.w), 'Faction')); } return null; }      // its name as well: the game keeps the pattern of a name when it starts a place anew (Location.Reset)
        for (const k of els(v)) { if (['missions', 'store'].includes(low(k.n))) { pull(v, k); } } if (moved) { set(v, 'type', origin); set(v, 'Faction', get(v, 'OriginalFaction') || T.factions[0]); } return Object.assign({}, s, { v: xml(v) });
    }
    // Their former outpost belongs to the side again that had it at first (PersistentOutpostData.ResetPlayerOwnedLocation), unless it has changed hands in the new round. lent: the side it had while it stood in
    function firstSide(l, v, lent) {
        const at = ['OriginalFaction', 'PreviousFaction'], side = at.map(n => get(v, n)).find(x => x && !IS.faction.has(low(x))); if (side && low(get(l, 'Faction')) === low(lent)) { set(l, 'Faction', side); if (low(get(l, 'PreviousFaction')) === low(lent)) { set(l, 'PreviousFaction', side); } }
        for (const n of at) { if (has(v, n) && !has(l, n)) { setRaw(l, n, raw(v, n)); } }
    }
    const OWNED = 'playeroutpost', PLACE = setOf(['level', 'missions', 'store', 'lifetimestock', 'pendinglocationtypechange', 'killedcharacter', ...T.placedata]);      // what the game itself and the DLC write into a place
    // The DLC keeps its notes about a place that turns into another kind, only goods and animals start anew (EconomyHooks.OnLocationTypeChanged). Is there newer data already, only the shortcut is missing in it: those are given out once
    const FRESH = ['ResourceManager', 'OutpostCreatureManager'], shortcut = (now, was) => { if (now && low(get(was, 'HasShortcut')) === 'true') { set(now, 'HasShortcut', 'True'); } };
    // a DLC place comes back as it was left, with the crew's newer travel notes and the ordinary missions of today
    function placeBack(S, s, R) {
        const l = find(S, s.p); if (!l) { return; } if (S.looped) { s = anew(s, l, R); if (!s) { return; } } R.places++;
        if (xml(l) === s.w) { const f = one(s.v); l.a = f.a; l.k = f.k; l.t = f.t; l.s = f.s; return; }
        if (low(get(l, 'type')) === OWNED) {      // somebody has played with the DLC on meanwhile. A place the crew has made their own since stays theirs. Was it theirs before, the old outpost comes back with all they had built there, and the report names the new one
            if (low(get(one(s.v), 'type')) !== OWNED) { R.places--; R.claimed.push(get(l, 'name')); for (const n of T.placedata) { const d = child(one(s.v), n); if (d) { shortcut(child(l, n), d); } } return; } R.replaced.push(get(l, 'name'));
        }
        const f = one(s.v), was = one(s.w), special = setOf(['type', 'originaltype', 'name', 'rawname', 'nameidentifier', 'nameformatindex', 'timesvisited', 'timesincelasttypechange', 'lasttypechangemessage', ...FACTIONS, ...ONLYTHERE]);
        for (const [n, v] of l.a) { if (!special.has(low(n)) && !/^proximitytimer/i.test(n) && raw(was, n) !== v) { setRaw(f, n, v); } }
        const gone = sideOf(get(l, 'type')) !== sideOf(T.standplace); if (gone) { for (const m of els(l, 'missions')) { for (const x of els(m, 'mission')) { R.dropped.push(get(x, 'prefabid')); } } }      // The ordinary outpost was abandoned meanwhile: missions against whoever lives there now have no business in this one
        for (const k of els(l)) { if (!PLACE.has(low(k.n))) { const old = child(f, k.n); if (old) { f.k[f.k.indexOf(old)] = k; } else { add(f, k); } } }      // a mod's
        for (const n of T.placedata) { const a = child(f, n), b = child(l, n); if (a && b) { joined(a, b); } }
        for (const n of gone ? ['Level'] : ['Level', 'missions']) {
            const now = child(l, n), old = child(f, n); if (now && old) { f.k[f.k.indexOf(old)] = now; } else if (now) { add(f, now); } else if (old && n === 'missions') { pull(f, old); }
        }
        l.a = f.a; l.k = f.k; l.t = f.t; l.s = f.s;
    }
    // Who is left in an outpost: how many there were, and the share that is alive (Location.PopulationPercentage). Killed people are replaced after five steps of the world
    const killed = l => els(l, 'killedcharacter').filter(k => (num(get(k, 'WorldStepsSinceKilled')) || 0) < 5).length, alive = l => { const a = num(get(l, 'InitialPopulation')), b = num(get(l, 'BasePopulation')); return a > 0 && b > 0 ? [a, (b - killed(l)) / b] : null; };
    // With the DLC on an outpost counts as conquered as soon as fewer than a quarter are left, and whoever claims it later pays for that (PersistentOutpostData.ConqueredFromFaction). What the crew has done while the DLC was off counts as well
    function byForce(l, s, el) {
        const [was, low1, side] = s.h || [0, 0, ''], a = alive(l), left = sideOf(get(l, 'type')) === 'nobody' && sideOf(s.y) === 'friendly'; if (low1 || get(el, 'ConqueredFromFaction') || low(get(el, 'IsPlayerOwned')) === 'true') { return; }
        if (a ? a[1] < 0.25 : left && was && els(l, 'killedcharacter').length > 0.75 * was) { set(el, 'ConqueredFromFaction', side || get(l, 'Faction') || 'None'); }
    }
    // The DLC was on by hand meanwhile: its parked notes come back, with a shortcut and a conquest from that time
    const joined = (el, now) => { shortcut(el, now); const c = get(now, 'ConqueredFromFaction'); if (c && !get(el, 'ConqueredFromFaction') && low(get(el, 'IsPlayerOwned')) !== 'true') { set(el, 'ConqueredFromFaction', c); } };
    function dataBack(S, s, R) {
        const l = find(S, s.p); if (!l) { return; } const el = one(s.x), old = els(l, el.n)[0], kind = low(get(l, 'type'));
        if (kind !== low(s.y)) { if (kind === OWNED) { R.claimed.push(get(l, 'name')); } else { R.changed++; } if (old) { shortcut(old, el); return; } for (const n of FRESH) { for (const x of els(el, n)) { pull(el, x); } } }
        if (!old && !S.fresh && !S.looped) { byForce(l, s, el); }
        if (old) { joined(el, old); l.k[l.k.indexOf(old)] = el; } else { put(l, s, el); }
    }

    // ------------------------------------------------------------------ belongings
    const id = e => low(get(e, 'identifier'));
    const isDlc = e => IS.item.has(id(e));
    const boxes = e => els(e, 'ItemContainer');
    const slots = b => (get(b, 'contained') || '').split(',').map(s => s.split(';').filter(x => x));
    const setSlots = (b, l) => set(b, 'contained', l.map(s => s.join(';')).join(','));
    const slotOf = e => parseInt(get(e, 'i') || '0', 10) || 0;      // in a pocket
    // a label that stays on an ordinary thing while the DLC is off, so that it can be found again: the game renumbers everything but keeps labels
    // (an x at the end: the thing had no list of labels before; number 0: belongs to the borrowed submarine)
    const PRE = T.tag, MARK = new RegExp('^' + T.tag + '\\d+x?$', 'i'), OWN = PRE + '0', isOwn = t => t === OWN || t === OWN + 'x';
    const marksOf = e => { const v = raw(e, 'Tags'); return v && v.toLowerCase().indexOf(PRE) >= 0 ? v.split(',').map(x => low(x.trim())).filter(x => MARK.test(x)) : []; };
    const addMarks = (e, l) => { for (const t of l) { if (!marksOf(e).includes(t)) { const v = raw(e, 'Tags'); setRaw(e, 'Tags', v ? v + ',' + t : t); } } };
    function mark(P, e) { const m = marksOf(e).find(x => !isOwn(x)); if (m) { return m; } const t = PRE + (++P.marks) + (has(e, 'Tags') ? '' : 'x'); addMarks(e, [t]); return t; }
    function unmark(e) {
        const v = raw(e, 'Tags'); if (!v || v.toLowerCase().indexOf(PRE) < 0) { return; } const all = v.split(','), keep = all.filter(x => !MARK.test(x.trim()));
        if (!keep.length && all.some(x => MARK.test(x.trim()) && /x$/i.test(x.trim()))) { drop(e, 'Tags'); } else { setRaw(e, 'Tags', keep.join(',')); }
    }
    const rect = e => (get(e, 'rect') || '0,0,0,0').split(',').map(Number);
    const moveTo = (e, xy) => set(e, 'rect', [xy[0], xy[1], ...rect(e).slice(2)].join(','));
    const spot = e => e.at || (e.at = e.n + '|' + id(e) + '|' + (get(e, 'rect') || [get(e, 'x'), get(e, 'y')].join()));      // kept on the part until something about it changes (setRaw, drop)

    // upgrades out: every upgraded value goes back to what it was, the game puts them on again from the campaign's own book
    function plain(e) {
        const ups = els(e, 'Upgrade'); if (!ups.length) { return; }
        const seen = new Set(); for (const u of ups) { for (const c of els(u)) { for (const v of els(c)) { const k = low(c.n) + '.' + low(v.n); if (seen.has(k)) { continue; } seen.add(k); const old = get(v, 'value'); if (old === undefined) { continue; }
            for (const t of low(c.n) === 'this' || low(c.n) === low(e.n) ? [e] : els(e, c.n)) { if (has(t, v.n)) { set(t, v.n, old); } } } } }      // all of that kind, as the game does when it swaps a device (Item.CreateSwappedItemElement)
        for (const u of ups) { pull(e, u); }
    }
    const upgraded = e => { const r = new Set(); for (const u of els(e, 'Upgrade')) { for (const c of els(u)) { for (const v of els(c)) { r.add(low(c.n) + '.' + low(v.n)); } } } return r; };

    // what a part must have in it or in somebody's hands (need): lines of the DLC part that the ordinary one doesn't have stay away. The game takes them from the save, and then that gun never fires (ItemComponent.OverrideRequiredItems, Turret.TryLaunch)
    const asks = e => words(e, 'items').map(low).sort().join();
    // A stand-in that somebody could sell gets two marks. Its text in the inventory is the game's own "DLC not installed", in the player's language (the game shows only texts it knows, Item.DescriptionTag).
    // And its picture there is orange. Five kinds (flat) have no picture of their own for the inventory: they are orange everywhere, unless they are fixed to a wall, where nobody can sell them. None of it goes back to the DLC part (KEEPS)
    const TINT = '255,150,40,255', SAYS = 'ModDownload.Dlc', sellable = (e, t) => !!t.worn || els(e, 'Holdable').length > 0;
    // And it is worn to 89 percent: the game's shops buy nothing below 90 (CargoManager.IsItemSellable). So nobody can sell a DLC thing while the DLC is off, by mistake or because the ordinary one is worth more
    const WORN = 89, full = e => { const n = has(e, 'conditionpercentage') ? 'conditionpercentage' : 'condition', v = num(get(e, n)); return v === undefined ? 100 : v; }, wear = e => { if (full(e) > WORN || (!has(e, 'conditionpercentage') && full(e) > 0)) { drop(e, 'condition'); set(e, 'conditionpercentage', WORN); } };      // a submarine file from an older version of the game has the points that are left, not a percentage, and the game takes whatever is above 0 for new then (Item.Load)
    const RECIPE = ['savedrequiredtime', 'savedtimeuntilready', 'fabricateditemidentifier'];
    // the vanilla part that takes a DLC part's place, lined up the way the game lines up a swapped device
    function standIn(e) {
        const t = T.stand[id(e)], s = clone(e), rules = bare(t.set); plain(s); set(s, 'identifier', t.to); if (get(s, 'name')) { set(s, 'name', ''); }
        const swaps = words(s, 'availableswaps').filter(x => !IS.item.has(low(x))); if (swaps.length) { set(s, 'availableswaps', swaps.join(',')); } else { drop(s, 'availableswaps'); } if (IS.item.has(low(get(s, 'pendingswap')))) { drop(s, 'pendingswap'); }
        const scale = num(get(s, 'Scale')) || t.scale[0], now = scale / t.scale[0] * t.scale[1]; const swapIn = (x, r) => { for (const n in r || {}) { if (has(x, n) && like(get(x, n), r[n][0])) { if (r[n][1] === null) { drop(x, n); } else { set(x, n, r[n][1]); } } } };      // null: the ordinary part has no such value
        swapIn(s, rules['']); if (has(s, 'Scale') && t.scale[0] !== t.scale[1]) { set(s, 'Scale', +now.toFixed(4)); }
        const lights = Object.keys(rules).some(k => /^LightComponent#/.test(k) && rules[k] === null), n = bare();
        for (const c of els(s)) {
            const k = c.n + '#' + (n[c.n] = (n[c.n] === undefined ? 0 : n[c.n] + 1));
            if (rules[k] === null || IS.part.has(low(c.n)) || (lights && c.n === 'LightComponent')) { pull(s, c); continue; } swapIn(c, rules[k]);
            for (const r of els(c, 'requireditem')) { if (((t.need || {})[k] || []).includes(asks(r))) { pull(c, r); } }
            if (IS.item.has(low(get(c, 'fabricateditemidentifier')))) { for (const a of RECIPE) { drop(c, a); } }
            if (c.n === 'PowerContainer') { for (const [a, b] of [['Charge', 'Capacity'], ['RechargeSpeed', 'MaxRechargeSpeed']]) { if (num(get(c, a)) > num(get(c, b))) { set(c, a, get(c, b)); } } }
            if (c.n === 'ConnectionPanel' && t.pins) {      // the game matches sockets by their order
                const have = els(c).filter(x => /^(in|out)put$/i.test(x.n)), w = lead(c); for (const x of have) { pull(c, x); }
                for (const p of t.pins.split(',')) { const [d, name] = [p[0] === 'o' ? 'output' : 'input', p.slice(2)]; let x = have.find(y => low(y.n) === d && get(y, 'name') === name); if (!x) { x = new El(d); x.s = true; x.t = ' '; set(x, 'name', name); } put(c, { w }, x); }
            }
        }
        if (sellable(e, t)) { wear(s); set(s, 'DescriptionTag', SAYS); if (!t.flat) { set(s, 'InventoryIconColor', TINT); } else if (!attached(s)) { set(s, 'SpriteColor', TINT); } }
        if (has(s, 'rect')) {
            // the file has the size at the usual scale of the kind, the game multiplies it by the part's own one (Item.Scale). w, h, W and H are those on the screen
            const [x, y, w0, h0] = rect(s), [ow, oh, nw, nh] = t.size, own = scale / t.scale[0], w = w0 * own, h = t.tall ? h0 : h0 * own, W0 = Math.trunc(nw * t.scale[1]), H0 = t.tall ? h0 : Math.trunc(nh * t.scale[1]), W = W0 * own, H = t.tall ? h0 : H0 * own; let cx = x + w / 2, cy = y - h / 2;
            if (t.origin) {
                const a = -(num(get(s, 'Rotation')) || 0) * Math.PI / 180, turn = (px, py) => [px * Math.cos(a) - py * Math.sin(a), px * Math.sin(a) + py * Math.cos(a)];
                const o = turn((t.origin[0] - ow / 2) * scale, -(t.origin[1] - oh / 2) * scale), q = turn((t.origin[2] - nw / 2) * now, -(t.origin[3] - nh / 2) * now); cx += o[0] - q[0]; cy += o[1] - q[1];
            } else if (!t.worn) { cy = (y - h) + H / 2; }
            set(s, 'rect', [Math.round(cx - W / 2), Math.round(cy + H / 2), W0, H0].join(','));
        }
        return s;
    }
    const sameKind = (was, now) => was === now || T.renamed[was] === now;      // an update of the game can give an ordinary thing another name, and the save has the new one
    const capsOf = e => { const t = T.stand[id(e)]; return t && t.caps ? t.caps[1] : null; };      // how many slots the stand-in has, container by container
    // the parked picture of a part with things inside it, without what lives on elsewhere: what went into a crate on board (u), and, if its stand-in is gone, what that one carried
    function parked(s, gone) {
        const f = one(s.v), caps = capsOf(f), inv = els(f, 'inventory'), out = (s.u || []).map(([c, n]) => [inv[c], inv[c] && els(inv[c], 'Item')[n]]);
        if (gone && caps) { inv.forEach((x, c) => { for (const k of els(x, 'Item')) { if (slotOf(k) < (caps[c] || 0)) { out.push([x, k]); } } }); }
        for (const [x, k] of out) { if (k && x.k.includes(k)) { pull(x, k); } } return f;
    }
    // what lies in a stand-in on board but has no place in the DLC part: ordinary ammunition in the loader of a DLC gun (shut), more shells than its rack holds, or pockets from a mod. It goes to where cargo is put down, and the slot is free for what was in it before
    function spill(S, cur, s, D) {
        const f = one(s.v), B = boxes(f), caps = capsOf(f) || [], shut = (T.stand[id(f)] || {}).shut || [];
        boxes(cur).forEach((b, c) => { const room = c < caps.length && B[c] ? slots(B[c]).length : 0; slots(b).forEach((l, k) => { if (k < room && !(shut[c] || []).includes(k)) { return; } const pile = l.map(n => D.by.get(n)).filter(e => e && (!isDlc(e) || c >= caps.length)); if (pile.length) { S.spill.push([D, pile.map(e => get(e, 'ID'))]); for (const e of pile) { D.take(e); } } }); });
    }
    // the way back: the DLC part as it was, with what happened to its stand-in since
    // D: where the stand-in lies on board now, its contents beside it. Without D it is in a pocket, its contents inside it. Returns the part and what has to be laid beside it.
    const tagsOf = e => (get(e, 'Tags') || '').split(',').map(x => x.trim()).filter(x => x);
    // The game matches the sockets of a device by their order, and writes the names of the version it has (ConnectionPanel.Load). A mod's version may call one something else or have one more in between: as long as every wire is where that order has put it, the order counts, after that the names
    const sockets = e => els(e).filter(k => /^(in|out)put$/i.test(k.n)), sock = k => low(k.n) + ':' + get(k, 'name');
    function socketNow(now, was, p) {
        const a = was ? sockets(was) : [], b = sockets(now), i = a.findIndex(k => sock(k) === sock(p)), n = k => els(k, 'link').length, other = a.some((k, j) => !b[j] || sock(b[j]) !== sock(k));
        if (other && i >= 0 && a.every((k, j) => b[j] && n(k) === n(b[j])) && b.slice(a.length).every(k => !n(k))) { return b[i]; }
        return b.find(k => sock(k) === sock(p)) || (i >= 0 && b[i] && !a.some(k => sock(k) === sock(b[i])) ? b[i] : undefined);
    }
    const LINKS = ['linked', 'linkedto'];      // linked: between parts. linkedto: a shuttle and its docking port
    const KEEPS = setOf(['id', 'identifier', 'name', 'tags', 'scale', 'rect', 'spritedepth', 'spritecolor', 'inventoryiconcolor', 'descriptiontag', 'linked', 'linkedto', 'availableswaps', 'pendingswap', 'i', 'contained', 'variant']);      // variant: the look of clothes, the ordinary ones may have fewer and then roll another (Wearable.OnItemLoaded)
    const GIVEN = bare({ connectionpanel: ['locked'], turret: ['rotationlimits'], lightcomponent: ['range', 'castshadows', 'drawbehindsubs', 'ison', 'lightcolor'], controller: ['istoggle', 'output', 'falseoutput', 'state'], wire: ['noautolock'], door: ['usebetweenoutpostmodules', 'botsshouldkeepopen'], engine: ['rotationaffectsthrustdirection'], custominterface: ['labels', 'signals', 'elementstates'], oxygengenerator: ['generatedamount'], pump: ['maxflow', 'ison'] });      // alwaysUseInstanceValues in the game's source, for the kinds that stand in
    const NEWER = [...RECIPE, 'healthmultiplier', 'isactive', 'maxrepairconditionmultiplier', 'orderedtobeignored', 'flippedx', 'flippedy', 'attached', 'stuck', 'isstuck', 'flowpercentage', 'disabled', 'autopilot', 'maintainpos', 'levelstartselected', 'levelendselected', 'usemineralscanner', 'wasdocked', 'amounttofabricate', 'purchasednewswap'];      // what the game writes down only while it is not at its default (SerializableProperty.SerializeProperties): it may have come up only since then, or be gone again
    function unstand(S, cur, s, D) {
        if (S.fresh) { return [one(s.v), []]; }
        const f = parked(s), more = [], was = one(s.w), rules = bare((T.stand[id(f)] || {}).set), up = upgraded(cur), a = rect(cur), b = rect(was), c = rect(f); plain(f);      // the game puts today's upgrades on by itself
        // A mod has its own version of the ordinary part: the game has given it that one's numbers, not those in the save (Item.Load, usePrefabValues). They are the mod's and not something the crew has done. Only what the game reads from the save all the same (GIVEN) is
        const modded = e => low(get(e, 'isoverride')) === 'true', alien = modded(cur) !== modded(was);
        const take = (to, from, old, rule, name) => { for (const [n, v] of from.a) { const k = low(n); if (KEEPS.has(k) || (rule && Object.keys(rule).some(r => low(r) === k)) || up.has(low(name) + '.' + k) || (!has(to, n) && !NEWER.includes(k)) || (alien && name !== 'this' && k !== 'attached' && !NEWER.includes(k) && !(GIVEN[low(name)] || []).includes(k))) { continue; } if (!same(dec(v), get(old, n))) { setRaw(to, n, v); } } for (const k of NEWER) { if (has(old, k) && has(to, k) && !has(from, k) && (!alien || name === 'this' || k === 'attached')) { drop(to, k); } } };
        const c0 = full(f), c1 = full(cur), c2 = full(was), whole = f.a.map(q => q.slice()); take(f, cur, was, rules[''], 'this'); if (has(cur, 'ID')) { setRaw(f, 'ID', raw(cur, 'ID'), 2); }
        // What the crew has set a cabinet for meanwhile stands in its tags (ContainerTagPrefab.SetTags). The game puts the ordinary cabinet's own ones in front when it loads it, those stay away: a new one stands behind our label, or not every other one of its kind on board has it
        if (D && boxes(f).length) {
            const l = tagsOf(cur), a = setOf(tagsOf(was)), b = setOf(l), key = D.sub + '/' + id(cur), own = modded(cur) ? undefined : (T.stand[id(f)] || {}).tags, till = l.findIndex(x => MARK.test(x)), gone = [...a].filter(x => !b.has(x) && !MARK.test(x));
            if (!S.kin.has(key)) { S.kin.set(key, D.ship.decks.flatMap(q => q.items()).filter(e => id(e) === id(cur)).map(e => setOf(tagsOf(e)))); }
            const more = l.filter((x, i) => !a.has(low(x)) && !MARK.test(x) && (own !== undefined ? !low(own).split(',').includes(low(x)) : i > till || S.kin.get(key).some(k => !k.has(low(x)))));
            if (more.length || gone.length) { set(f, 'Tags', tagsOf(f).filter(x => !gone.includes(low(x))).concat(more.filter(x => !setOf(tagsOf(f)).has(low(x)))).join(',')); }
        }
        // its real condition, less what the stand-in has lost since (see wear)
        if (S.P.v > 3 && c2 === WORN && c0 > WORN && s.other) { set(f, 'conditionpercentage', c1); }      // another one takes its place: as worn as that one is
        else if (S.P.v > 3 && c2 === WORN && c0 > WORN) { for (const n of ['conditionpercentage', 'condition']) { const w = whole.find(q => low(q[0]) === n); if (w) { setRaw(f, n, w[1]); } else { drop(f, n); } } if (c1 < c2 - 0.01 || c1 > c0) { set(f, 'conditionpercentage', +(c1 > c0 ? c1 : c0 * c1 / c2).toFixed(4)); } }
        if (has(cur, 'i') && !D) { setRaw(f, 'i', raw(cur, 'i')); } else { drop(f, 'i'); }
        if (Math.abs(a[0] - b[0]) > 1 || Math.abs(a[1] - b[1]) > 1) { set(f, 'rect', [c[0] + a[0] - b[0], c[1] + a[1] - b[1], c[2], c[3]].join(',')); }
        for (const n of LINKS) { if (has(cur, n)) { setRaw(f, n, raw(cur, n)); } else { drop(f, n); } }
        // an order puts the gun that is there on the free list too (UpgradeManager.PurchaseItemSwap): that is the DLC one, not its stand-in, which nobody has paid for
        const listed = (l, x) => l.some(y => low(y) === low(x)), sw = words(cur, 'availableswaps').filter(x => low(x) !== id(was) || listed(words(was, 'availableswaps'), x)), old = words(f, 'availableswaps');
        if (mainPart(f) && has(cur, 'pendingswap') && get(cur, 'pendingswap') !== get(was, 'pendingswap') && !listed(old, id(f))) { sw.push(get(f, 'identifier')); } if (sw.length || old.length) { set(f, 'availableswaps', old.concat(sw.filter(x => !old.includes(x))).join(',')); }
        if (has(cur, 'pendingswap') && isStation(id(f))) { drop(f, 'pendingswap'); drop(f, 'purchasednewswap'); } else if (has(cur, 'pendingswap')) { setRaw(f, 'pendingswap', raw(cur, 'pendingswap')); } else if (has(was, 'pendingswap')) { drop(f, 'pendingswap'); }      // what was ordered at the shipyard since, or called off
        const nth = bare(); for (const x of els(f)) {
            const i = nth[x.n] = nth[x.n] === undefined ? 0 : nth[x.n] + 1, y = els(cur, x.n)[i], z = els(was, x.n)[i];
            if (x.n === 'ConnectionPanel') { for (const p of els(x)) { const q = y && socketNow(y, z, p); if (q) { p.k = q.k; p.s = q.s; p.t = q.t; } else { for (const l of els(p, 'link')) { pull(p, l); } } } if (y && has(y, 'disconnectedwires')) { setRaw(x, 'disconnectedwires', raw(y, 'disconnectedwires')); } else { drop(x, 'disconnectedwires'); } }
            if (low(x.n) === 'inventory' || !y || !z) { continue; } take(x, y, z, rules[x.n + '#' + i], x.n);
            if (low(x.n) === 'itemstats' && els(y).map(xml).join() !== els(z).map(xml).join()) { x.k = y.k; x.s = y.s; }      // a talent's bonus is written inside it
        }
        for (const y of els(cur, 'itemstats')) { if (!child(f, 'itemstats') && !child(was, 'itemstats')) { add(f, y); } }
        // contents: today's where the stand-in has room for them, the parked ones where it has not
        // mine: a container both have, by the game's own rules. Any other one of the stand-in is from a mod (clothes with pockets): the DLC part may not have it, so what is in there goes to where cargo is put down
        const B = boxes(f), C = boxes(cur), I = els(f, 'inventory'), J = els(cur, 'inventory'), caps = capsOf(f) || [], mine = i => i < caps.length && !!B[i];
        if (!D) { J.forEach((v, i) => { if (!mine(i)) { S.waits.push([f, v, [s.m, 'mod', i].join('/')]); } }); }      // later (crateBack): something of the DLC may stand in for in there, and has to be found when its turn comes
        B.forEach((x, i) => {
            const l = slots(x).map(() => []); if (C[i] && D && mine(i)) { slots(C[i]).forEach((v, k) => { if (k < l.length) { l[k] = v; } }); }      // what is too much for the DLC part stays beside it
            if (I[i] && D && !(C[i] && mine(i))) { for (const k of els(I[i], 'Item')) { const s0 = slotOf(k), all = flat(k, D.ship.numbers()); grow(l, s0); l[s0].push(get(all[0], 'ID')); more.push(...all); } }
            setSlots(x, l); if (!D) { const v = (mine(i) && J[i]) || I[i] || nothing(); if (I[i]) { if (v !== I[i]) { f.k[f.k.indexOf(I[i])] = v; } } else { add(f, v); } }
        });
        if (D) { for (const x of els(f, 'inventory')) { pull(f, x); } }
        for (const w of S.waits) { if (w[0] === f) { add(f, w[1]); } } addMarks(f, marksOf(cur)); return [f, more];
    }
    // Its container has lost its stand-in but comes back all the same (sold: 'back'), in a crate: it goes along in there. An arm is locked, nobody could put its weapon in again. slot: on board, without it both were in a pocket
    function along(S, h, list, slot, R) {
        const a = h && S.came.get(h.m), q = a && S.homeless.find(o => o.l[0] === a && !!o.nested === (slot === undefined)); if (!q) { return false; }
        if (q.nested) { const v = els(a, 'inventory')[h.c]; if (!v) { return false; } add(v, list[0]); } else { const b = boxes(a)[h.c]; if (!b) { return false; } const l = slots(b); grow(l, slot); l[slot].push(get(list[0], 'ID')); setSlots(b, l); q.l.push(...list); }
        R.back++; return true;
    }
    // Something that was in a DLC thing which is sold now. What the DLC has built into that one (the weapon in an arm, T.always) is gone with it, what was in the weapon is not
    function loose(S, k, m, key) { if ((T.always[S.gave.get(m)] || []).includes(id(k))) { for (const v of els(k, 'inventory')) { for (const q of els(v, 'Item')) { S.homeless.push({ l: [q], nested: true, key: key + '/' + slotOf(q) }); } } } else { S.homeless.push({ l: [k], nested: true, key }); } }
    const nothing = () => { const v = new El('inventory'); v.s = true; v.t = ' '; return v; };

    // from side by side to inside each other, and the other way round
    function nest(list) {
        const by = new Map(list.map(e => [get(e, 'ID'), e])); const go = e => { boxes(e).forEach(b => { const inv = nothing(); slots(b).forEach((l, s) => l.forEach(y => { const k = by.get(y); if (k) { by.delete(y); go(k); set(k, 'i', s); add(inv, k); } })); add(e, inv); }); eachRef(e, () => null); return e; }; return go(list[0]);
    }
    function flat(e, numbers) {
        const out = [], go = x => {
            const own = els(x, 'inventory'), b = boxes(x); drop(x, 'i'); eachRef(x, () => null); set(x, 'ID', numbers.free(get(x, 'ID'))); out.push(x);
            own.forEach((v, c) => { const l = b[c] ? slots(b[c]).map(() => []) : [[]]; for (const k of els(v, 'Item')) { const s = slotOf(k); grow(l, s); go(k); l[s].push(get(k, 'ID')); } if (b[c]) { setSlots(b[c], l); } pull(x, v); });
        }; go(e); return out;
    }

    // ------------------------------------------------------------------ on board: things lie side by side in the file and point at each other by number
    const scopes = root => { const r = [root]; for (const l of els(root, 'LinkedSubmarine')) { r.push(...scopes(l)); } return r; };
    const plugs = e => { const r = []; for (const p of els(e, 'ConnectionPanel')) { for (const c of els(p)) { r.push(...els(c, 'link')); } } return r; };
    const REFS = [['', 'linked'], ['', 'linkedto'], ['ConnectionPanel', 'disconnectedwires']];
    function eachRef(e, f) {      // every number in this part that points at something else; f returns the new one or null
        const list = (x, n) => { const v = get(x, n); if (!v) { return; } const l = v.split(','), r = l.map(y => f(y.trim())).filter(y => y !== null); if (r.join() !== l.join()) { if (r.length) { set(x, n, r.join(',')); } else { drop(x, n); } } };
        for (const [c, n] of REFS) { for (const x of c ? els(e, c) : [e]) { list(x, n); } }
        for (const p of els(e, 'ConnectionPanel')) { for (const c of els(p)) { for (const l of els(c, 'link')) { const w = f(get(l, 'w')); if (w === null) { pull(c, l); } else if (w !== get(l, 'w')) { set(l, 'w', w); } } } }
        for (const b of boxes(e)) { const s = slots(b), r = s.map(l => l.map(f).filter(y => y !== null)); if (JSON.stringify(r) !== JSON.stringify(s)) { setSlots(b, r); } }
    }
    // the same to read only, without what lies in it and with what way points know: [attribute, number]. w and dw: wires in sockets and loose ones
    const POINTERS = [...LINKS, 'ladders', 'gap'];
    const pointers = e => { const r = []; for (const n of POINTERS) { const v = get(e, n); if (v) { for (const y of v.split(',')) { if (y.trim() && y.trim() !== '0') { r.push([n, y.trim()]); } } } } if (e.n === 'Item') { for (const l of plugs(e)) { r.push(['w', get(l, 'w')]); } for (const p of els(e, 'ConnectionPanel')) { for (const y of words(p, 'disconnectedwires')) { r.push(['dw', y.trim()]); } } } return r; };

    // the game's own rule for what moves to another submarine (CampaignMode.TransferItemsBetweenSubs): it can be picked up, these are the parts for that, and it is not fixed to anything.
    // A part called Wire is not enough: docking ports have one inside
    const PICK = setOf(['Pickable', 'Holdable', 'MeleeWeapon', 'Throwable', 'Wearable', 'IdCard', 'Planter']);
    const hidden = e => ['NonInteractable', 'NonPlayerTeamInteractable', 'HiddenInGame', 'IsDisabled'].some(n => low(get(e, n)) === 'true');
    const canPick = e => { const c = els(e); return c.some(x => PICK.has(low(x.n))) && !c.some(x => x.n === 'Door'); };
    const attached = e => els(e).some(x => low(get(x, 'Attached')) === 'true');
    const portable = e => canPick(e) && !hidden(e) && !attached(e);
    const keepsInside = e => els(e, 'Planter').length > 0 || els(e, 'CircuitBox').length > 0;      // what grows in a planter or is built into a circuit box is not loose
    const BULKY = ['toolbelt', 'toolbox', 'bandolier', 'cargoscooter', 'largemobilecontainer', 'crate', 'metalcrate'];
    const fits = e => { const t = low(get(e, 'Tags')).split(','); return (t.includes('smallitem') || t.includes('mediumitem')) && !BULKY.some(x => t.includes(x) || id(e) === x); };      // into a crate; the game throws everything else out of it again

    class Numbers {      // part numbers nobody uses yet. The game itself numbers without holes and keeps the ones above 65531 for itself
        constructor(ship) { this.used = new Set(); this.next = 1; for (const D of ship.decks) { for (const e of els(D.el)) { const i = get(e, 'ID'); if (i !== undefined) { this.used.add(i); } for (const l of plugs(e)) { this.used.add(get(l, 'w')); } } } }
        free(want) {
            if (want !== undefined && num(want) > 0 && !this.used.has(want)) { this.used.add(want); return want; } while (this.used.has(String(this.next))) { this.next++; }
            if (this.next > 65531) { throw new Problem('full', 'The submarine has too many parts to add more.'); } const n = String(this.next); this.used.add(n); return n;
        }
    }
    // One part of a submarine, the submarine itself (0) or a docked shuttle, with everything that is looked up again and again: numbers, what lies in what, plugged in wires, labels
    class Deck {
        constructor(ship, el, no) { Object.assign(this, { ship, sub: ship.name, el, no, by: new Map(), lies: new Map(), ends: new Map(), tag: new Map(), places: null }); for (const e of els(el)) { this.note(e); } }
        note(e) {
            const n = get(e, 'ID'); if (n !== undefined) { this.by.set(n, e); } if (e.n !== 'Item') { return e; }
            boxes(e).forEach((b, c) => slots(b).forEach((l, s) => l.forEach(x => this.lies.set(x, { n, c, s }))));
            for (const l of plugs(e)) { const w = get(l, 'w'); (this.ends.get(w) || this.ends.set(w, []).get(w)).push(get(l, 'i') || '0'); }
            for (const m of marksOf(e)) { if (!isOwn(m) && !this.tag.has(m)) { this.tag.set(m, e); } } return e;
        }
        forget(e) {
            const n = get(e, 'ID'); if (this.by.get(n) === e) { this.by.delete(n); } if (e.n !== 'Item') { return e; }
            for (const b of boxes(e)) { for (const l of slots(b)) { for (const x of l) { const p = this.lies.get(x); if (p && p.n === n) { this.lies.delete(x); } } } }
            for (const l of plugs(e)) { const a = this.ends.get(get(l, 'w')) || [], i = a.indexOf(get(l, 'i') || '0'); if (i >= 0) { a.splice(i, 1); } }
            for (const m of marksOf(e)) { if (this.tag.get(m) === e) { this.tag.delete(m); } } return e;
        }
        items() { return els(this.el, 'Item'); }
        add(e) { add(this.el, e); return this.note(e); }
        put(rec, e) { put(this.el, rec, e); return this.note(e); }
        pull(e) { this.forget(e); return pull(this.el, e); }
        swap(old, now) { this.el.k[this.el.k.indexOf(old)] = now; this.forget(old); return this.note(now); }
        in(e) { const p = this.lies.get(get(e, 'ID')), h = p && this.by.get(p.n); return h && h !== e ? { e: h, c: p.c, s: p.s } : null; }      // what it lies in
        up(e) { const r = []; for (let h = this.in(e); h && !r.includes(h.e); h = this.in(h.e)) { r.push(h.e); } return r; }      // and what that lies in, from the inside out
        take(e) { const h = this.in(e), n = get(e, 'ID'); if (!h) { return null; } const b = boxes(h.e)[h.c], l = slots(b), p = l[h.s].indexOf(n); if (p >= 0) { l[h.s].splice(p, 1); setSlots(b, l); } this.lies.delete(n); return Object.assign(h, { p }); }
        lay(h, c, s, e, p) { const b = boxes(h)[c], l = slots(b), n = get(e, 'ID'); grow(l, s); l[s].splice(p === undefined ? l[s].length : Math.min(p, l[s].length), 0, n); setSlots(b, l); this.lies.set(n, { n: get(h, 'ID'), c, s }); }
        inside(e, goes) { const r = [], seen = new Set(), go = x => { seen.add(x); r.push(x); boxes(x).forEach((b, c) => slots(b).forEach((l, s) => l.forEach(y => { const k = this.by.get(y); if (k && k.n === 'Item' && !seen.has(k) && (!goes || goes(k, x, c, s))) { go(k); } }))); }; go(e); return r; }      // the thing and everything in it
        wired(e) { const l = this.ends.get(get(e, 'ID')); return !!l && l.length > 0; }
        stuck(e) { const l = this.up(e), top = l[l.length - 1]; return !portable(e) || this.wired(e) || l.some(keepsInside) || (!!top && hidden(top)); }      // nobody can take it away as it is
        spot(key) { const no = /^LinkedSubmarine#(\d+)$/.exec(key); if (no) { return els(this.el, 'LinkedSubmarine')[no[1]] || null; } this.places = this.places || new Map([...els(this.el)].reverse().map(e => [spot(e), e])); const e = this.places.get(key); return e && spot(e) === key && this.el.k.includes(e) ? e : els(this.el).find(x => spot(x) === key) || null; }      // what is of this kind and in this place
        // plugs a wire into a socket, with the end that is still free
        plug(c, l, w) { const a = this.ends.get(w) || this.ends.set(w, []).get(w); let i = get(l, 'i') || '0'; if (a.includes(i)) { i = i === '0' ? '1' : '0'; } if (a.includes(i)) { return; } l = clone(l); set(l, 'w', w); if ((get(l, 'i') || '0') !== i) { set(l, 'i', i); } add(c, l); a.push(i); }
    }
    class Ship { constructor(name, doc) { this.name = name; this.doc = doc; this.no = null; this.decks = scopes(doc.root).map((el, no) => new Deck(this, el, no)); } numbers() { return this.no || (this.no = new Numbers(this)); } }
    const shipOf = (S, name) => { const doc = S.subs.get(name); if (!doc) { return null; } const s = S.ships.get(name); return s && s.doc === doc ? s : S.ships.set(name, new Ship(name, doc)).get(name); };
    const deckAt = (S, [name, no]) => { const s = shipOf(S, name); return s && s.decks[no] || null; };
    const decks = S => [...S.subs.keys()].flatMap(n => shipOf(S, n).decks);
    const inUse = S => shipOf(S, get(S.root, 'submarine')) || shipOf(S, [...S.subs.keys()][0]);

    // The first time the game loads a submarine it moves it, so that the middle of all its rooms is at 0,0 (Submarine.cs). outline: left, top, width and height of the rooms, to see by how much it has moved since it was switched off
    const outline = el => { const h = els(el, 'Hull').map(rect), x = Math.min(...h.map(r => r[0])), y = Math.max(...h.map(r => r[1])); return h.length ? [x, y, Math.max(...h.map(r => r[0] + r[2])) - x, y - Math.min(...h.map(r => r[1] - r[3]))] : null; };
    const centered = (S, P) => (P.mid || []).flatMap(([n, no, was]) => { const D = was && deckAt(S, [n, no]), now = D && outline(D.el); return now && now[2] === was[2] && now[3] === was[3] && (now[0] !== was[0] || now[1] !== was[1]) ? [{ D, x: now[0] - was[0], y: now[1] - was[1], old: new Set(D.el.k) }] : []; });
    // way -1: everything back to where it was, so that rooms and fixed parts are found by their place. 1: to where it is today, together with what has come out of the parcel
    function shift({ D, x, y, old }, way) {
        for (const e of els(D.el)) {
            if (has(e, 'rect')) { const r = rect(e); moveTo(e, [r[0] + way * x, r[1] + way * y]); } else if (has(e, 'x') && has(e, 'y')) { set(e, 'x', num(get(e, 'x')) + way * x); set(e, 'y', num(get(e, 'y')) + way * y); }
            if (way > 0 && !old.has(e)) { for (const w of els(e, 'Wire')) { const v = get(w, 'nodes'); if (v) { set(w, 'nodes', v.split(';').map((q, i) => +(num(q) + (i % 2 ? y : x)).toFixed(4)).join(';')); } } }
        }
    }
    function crateAt(root) {      // where new cargo is put down
        const w = els(root, 'WayPoint'), c = w.find(x => get(x, 'spawn') === 'Cargo') || w.find(x => get(x, 'spawn') === 'Human'); if (c) { return [Math.round(num(get(c, 'x'))), Math.round(num(get(c, 'y')))]; }
        const h = els(root, 'Hull').map(rect).sort((a, b) => b[2] * b[3] - a[2] * a[3])[0]; return h ? [Math.round(h[0] + h[2] / 2), Math.round(h[1] - h[3] / 2)] : [0, 0];
    }
    const crateEl = (n, xy, m) => one('<Item name="" identifier="metalcrate" ID="' + n + '" rect="' + (xy[0] - 40) + ',' + (xy[1] + 30) + ',80,60" conditionpercentage="100" Tags="crate' + (m ? ',' + m : '') + '"><Holdable Attached="False" /><ItemContainer contained="' + ','.repeat(19) + '" /></Item>');
    const beside = e => canPick(e) && !attached(e) && !fits(e);      // what the game throws out of a crate, also if only the crew may touch it (hidden)
    // Puts stacks of things down where cargo lands: into new crates, 20 stacks to a crate. What the game would throw out of a crate lies beside it. label: gives the crates their labels. Returns those, one for each crate
    function stow(D, piles, label) {
        const xy = crateAt(D.el), made = []; let c = null, n = 0;
        for (const pile of piles) {
            for (const e of pile) { D.take(e); moveTo(e, xy); }
            const l = pile.filter(e => !beside(e)); if (!l.length) { continue; }
            const most = (label && (T.less || {})[id(l[0])]) || (T.heap || {})[id(l[0])] || 8;      // a crate takes less in one slot than a cabinet, the game throws the rest out
            for (let i = 0; i < l.length; i += most) { if (!c || n === 20) { const m = label ? label() : null; c = D.add(crateEl(D.ship.numbers().free(), xy, m)); made.push(m); n = 0; } for (const e of l.slice(i, i + most)) { D.lay(c, 0, n, e); } n++; }
        }
        return made;
    }
    // still lies beside the crate: something somebody could carry away, but nobody has
    const besideCrate = (D, e, any) => { const c = crateAt(D.el), r = rect(e); return (any ? canPick(e) && !attached(e) : beside(e)) && Math.hypot(r[0] - c[0], r[1] - c[1]) < 600; };
    // takes a thing with everything inside it out of one part of a submarine and puts it down in another one. num: the number a thing has to get, if there is one. goes: what inside it comes along
    function carry(A, B, e, xy, num, goes) {
        const group = A.inside(e, goes), map = new Map(); A.take(e);
        for (const x of group) { map.set(get(x, 'ID'), (num && num(x)) || B.ship.numbers().free(get(x, 'ID'))); } for (const x of group) { A.pull(x); }
        for (const x of group) { for (const n of LINKS) { drop(x, n); } eachRef(x, y => map.has(y) ? map.get(y) : null); set(x, 'ID', map.get(get(x, 'ID'))); moveTo(x, xy); } for (const x of group) { B.add(x); }
        return e;
    }

    // ------------------------------------------------------------------ taking the DLC out of a submarine
    const MAINPART = ['Turret', 'Fabricator', 'Deconstructor', 'OxygenGenerator', 'Reactor'];
    const mainPart = e => MAINPART.find(k => els(e, k).length), mountOf = e => mainPart(e) || (/hardpoint$/.test(id(e)) ? 'Turret' : undefined);      // what kind of mount it stands on. Loaders and periscopes have none, they belong to their gun
    // DLC components on an ordinary thing: the game drops them when it saves without the DLC. What can move is found again by its label, what is fixed by its kind and place
    function partsOff(P, e, where, moves) {
        const l = els(e).filter(c => IS.part.has(low(c.n))); if (!l.length) { return; }
        P.parts.push([where, spot(e), l.map(c => { const i = e.k.indexOf(c); return { i: i > 0 && blank(e.k[i - 1]) ? i - 1 : i, w: i > 0 && blank(e.k[i - 1]) ? e.k[i - 1] : null, x: xml(c) }; }), ...(moves ? [mark(P, e)] : [])]);
    }
    function deckOff(S, P, R, D) {
        const where = [D.sub, D.no], items = D.items(), fate = new Map(), had = new Map([...D.ends].map(([w, l]) => [w, l.length])); D.ship.numbers();      // counted before anything is taken out, so no number is given twice
        const fateOf = e => {
            if (fate.has(e)) { return fate.get(e); } fate.set(e, 'keep'); const h = D.in(e); let f = null;
            if (h) { const q = fateOf(h.e); if (q === 'park' || q === 'along') { f = !isDlc(e) && q === 'park' && IS.store.has(id(h.e)) ? 'out' : 'along'; } }
            if (!f) { f = !isDlc(e) ? 'keep' : T.stand[id(e)] ? 'stand' : 'park'; } fate.set(e, f); return f;
        };
        items.forEach(fateOf);
        // who points at what: number -> [part, attribute]
        const refs = new Map(); for (const k of els(D.el)) { for (const [a, y] of pointers(k)) { if (POINTERS.includes(a)) { (refs.get(y) || refs.set(y, []).get(y)).push([k, a]); } } }
        // ordinary things that only lose a name
        for (const e of items) {
            const f = fate.get(e); if (f !== 'keep' && f !== 'out') { continue; } partsOff(P, e, where, !!D.in(e) || portable(e));
            const cut = (x, n, more) => { const i = at(x, n), was = look(x, i), m = mark(P, e), j = at(x, n); x.a.splice(j, 1); steps(P).push(Object.assign({ o: 'iattr', m, sc: where, at: spot(e), c: null }, was, { w: null }, more)); };
            const sw = words(e, 'availableswaps').filter(x => IS.item.has(low(x)));
            if (sw.length) { const was = look(e, at(e, 'availableswaps')), l = words(e, 'availableswaps').filter(x => !IS.item.has(low(x))), m = mark(P, e); if (l.length) { set(e, 'availableswaps', l.join(',')); } else { drop(e, 'availableswaps'); } const w = raw(e, 'availableswaps'); steps(P).push(Object.assign({ o: 'swaps', m, sc: where, at: spot(e), k: mountOf(e) }, was, { w: w === undefined ? null : w, g: sw })); }
            if (IS.item.has(low(get(e, 'pendingswap')))) { cut(e, 'pendingswap', { y: id(e), k: mountOf(e) }); }
            els(e, 'Fabricator').forEach((c, no) => { if (IS.item.has(low(get(c, 'fabricateditemidentifier')))) { for (const n of RECIPE) { if (has(c, n)) { cut(c, n, { c: ['Fabricator', no] }); } } } });
        }
        // a spawn point for a DLC job is for anybody until the DLC is back, the game would drop the name with an error (WayPoint.Load, JobPrefab.Get)
        for (const e of els(D.el, 'WayPoint')) { if (T.jobs[low(get(e, 'job'))]) { const i = at(e, 'job'), was = look(e, i), key = spot(e), z = els(D.el, 'WayPoint').filter(x => spot(x) === key).indexOf(e); e.a.splice(i, 1); steps(P).push(Object.assign({ o: 'iattr', m: null, sc: where, at: key, c: null }, z ? { z } : {}, was, { w: null })); } }      // z: not the first one in the very same place
        // things without a stand-in: out of the submarine and into the parcel, with everything inside them
        const crate = [], away = new Set();
        for (const e of items) {
            if (fate.get(e) !== 'park' || away.has(e)) { continue; }
            const outs = new Map(), group = D.inside(e, (k, x, c, s) => { if (fate.get(k) !== 'out') { return !away.has(k); } if (!outs.has(k)) { outs.set(k, [x, c, s]); } return false; });
            const ids = new Set(group.map(x => get(x, 'ID'))), out = new Set([...outs.keys()].map(x => get(x, 'ID'))), ext = {}, back = [], h = D.in(e); let home = null;
            for (const x of group) { for (const [, y] of pointers(x)) { if (!ids.has(y) && !out.has(y)) { const k = D.by.get(y) || D.ship.decks.map(q => q.by.get(y)).find(q => q); if (k) { ext[y] = (k.n === 'Item' && mark(P, k)) || spot(k); } } } }
            if (h && !group.includes(h.e)) { const m = mark(P, h.e), was = spot(h.e), q = D.take(e); home = { m, at: was, c: h.c, s: h.s, p: q.p }; }
            for (const y of ids) {      // whoever points at it
                for (const [k, a] of refs.get(y) || []) { if (away.has(k) || group.includes(k) || !has(k, a)) { continue; } const was = look(k, at(k, a)), l = get(k, a).split(','), keep = l.filter(z => !ids.has(z.trim())); if (keep.length === l.length) { continue; } const m = k.n === 'Item' ? mark(P, k) : null, p = k.n === 'LinkedSubmarine' ? k.n + '#' + els(D.el, k.n).indexOf(k) : spot(k); if (keep.length) { set(k, a, keep.join(',')); } else { drop(k, a); } back.push(Object.assign({ m, at: p }, was, { w: keep.length ? raw(k, a) : null })); }
            }
            for (const [k, [x, c, s]] of outs) { const b = slots(boxes(x)[c]); crate.push([get(k, 'ID'), { id: get(x, 'ID'), c, s, p: b[s].indexOf(get(k, 'ID')) }]); }
            const g = group.map(x => { away.add(x); return Object.assign(D.pull(x), { id: get(x, 'ID') }); }); steps(P).push({ o: 'park', sc: where, g, h: home, ext, back, t: id(e) });
            R.parked.push({ id: id(e), where: h ? 'sub' : IS.fixed.has(id(e)) ? 'fitted' : 'sub', inside: g.length - 1 });
        }
        // fitted parts, clothes, false limbs: the vanilla one in its place
        for (const e of items) {
            if (fate.get(e) !== 'stand') { continue; }
            const t = T.stand[id(e)], caps = capsOf(e) || [], n0 = get(e, 'ID'), m = mark(P, e), inBox = !!D.in(e);
            boxes(e).forEach((b, c) => slots(b).forEach((l, s) => { if (s >= (caps[c] || 0)) { l.forEach((y, p) => crate.push([y, { id: n0, c, s, p }])); } }));
            const full = xml(e), n = standIn(e); boxes(n).forEach((b, c) => { const l = slots(b); if (l.length > (caps[c] || 0)) { setSlots(b, l.slice(0, caps[c] || 0)); } });
            const pins = []; if (t.pins !== undefined) { const known = t.pins.split(','); for (const c of els(e, 'ConnectionPanel')) { for (const k of els(c)) { if (/^(in|out)put$/i.test(k.n) && !known.includes(low(k.n)[0] + ':' + get(k, 'name'))) { for (const l of els(k, 'link')) { const w = D.by.get(get(l, 'w')); if (w) { pins.push({ d: low(k.n), n: get(k, 'name'), m: mark(P, w), x: xml(l) }); } } } } } }
            D.swap(e, n); steps(P).push(Object.assign({ o: 'stand', m, sc: where, v: full, w: xml(n), t: id(e) }, pins.length ? { pins } : {})); R.stands.push({ id: id(e), to: t.to, where: inBox ? 'sub' : 'fitted' });
        }
        // Wires that lost an end: how many are still plugged in. One without any goes into the parcel with the DLC parts it connected, it would only lie around, and the crew's bots tidy up
        for (const e of items) {
            const n = get(e, 'ID'), m = fate.get(e) === 'keep' && had.get(n) && marksOf(e).find(x => !isOwn(x)), left = D.wired(e) ? D.ends.get(n).length : 0; if (!m) { continue; } P.ends[m] = left;
            if (!left && !D.in(e)) { const dw = D.items().filter(k => k !== e && els(k, 'ConnectionPanel').some(p => words(p, 'disconnectedwires').some(y => y.trim() === n))).map(k => ({ m: mark(P, k), at: spot(k) })); steps(P).push({ dw, o: 'park', sc: where, g: [Object.assign(D.pull(e), { id: n })], h: null, ext: {}, back: [], t: id(e) }); R.wires++; }
        }
        if (crate.length) { crateOff(S, P, R, D, crate); }
    }
    // ordinary things that lay in a parked DLC container, or in a slot its stand-in does not have, go into a crate
    function crateOff(S, P, R, D, list) {
        const piles = new Map(), moves = []; for (const [n, from] of list) { const e = D.by.get(n); if (!e) { continue; } const k = from.id + '/' + from.c + '/' + from.s; (piles.get(k) || piles.set(k, []).get(k)).push(e); moves.push({ m: mark(P, e), id: n, from, r: raw(e, 'rect') }); }
        const crates = stow(D, [...piles.values()], () => PRE + (++P.marks)); steps(P).push({ o: 'moved', sc: [D.sub, D.no], crates, l: moves }); R.crated += moves.length;
    }
    function subOff(S, P, R, name) { const before = P.marks, start = steps(P).length, parts = P.parts.length; for (const D of shipOf(S, name).decks) { deckOff(S, P, R, D); } return steps(P).length > start || P.marks > before || P.parts.length > parts; }

    // ------------------------------------------------------------------ on people: things lie inside each other in the file
    // The weapon of a DLC arm is in the wearer's hand while it is drawn, most of them always are (SwappableProsthetic.cs, ForceMode), and the game saves it there. Which arm is it from? The one on that side, slot 20 for hand 5 and 19 for hand 6
    function armOf(all, e) {
        const at = words(e, 'i').map(Number); if (!(num(get(e, 'ProstheticSwappableIndex')) >= 0) || !at.some(i => i === 5 || i === 6)) { return null; }
        const l = all.filter(k => slotOf(k) > 18 && (T.always[id(k)] || []).includes(id(e))); return l.find(k => at.includes(25 - slotOf(k))) || l[0] || null;
    }
    // home: the container it is about, asked for only when it is needed
    function invOff(S, P, R, inv, who, home) {
        const all = els(inv, 'Item'); for (const e of all) {
            const d = isDlc(e), t = d && T.stand[id(e)], caps = t ? capsOf(e) || [] : null;      // caps: what the game itself gives the stand-in. Pockets that a mod gives it are not in there, nobody knows whether they stay
            if (d && !t) { const a = home ? null : armOf(all, e); steps(P).push(Object.assign({ o: 'npark', who, h: home ? home() : null, s: get(e, 'i'), t: id(e) }, a ? { a: { m: mark(P, a), i: get(a, 'i'), s: num(get(e, 'ProstheticSwappableIndex')) } } : {}, pull(inv, e))); R.parked.push({ id: id(e), where: who.n }); continue; }
            if (!d) { partsOff(P, e, null, true); }
            els(e, 'inventory').forEach((x, c) => { if (!t || c < caps.length) { invOff(S, P, R, x, who, () => ({ m: mark(P, e), c })); } });      // the rest goes along inside it
            if (!t) { continue; }
            const m = mark(P, e), full = xml(e), n = standIn(e), over = [];
            // ordinary things that the stand-in has no slot for go into a crate on board
            if (S.over) { els(e, 'inventory').forEach((x, c) => els(x, 'Item').forEach((k, no) => { if (slotOf(k) >= (caps[c] || 0) && !isDlc(k)) { const y = clone(k); over.push([c, no]); S.over.push({ e: y, m: mark(P, y), h: m, c, s: slotOf(k) }); } })); }
            els(n, 'inventory').forEach((x, c) => { if (c >= caps.length) { pull(n, x); } else if (S.over) { for (const k of els(x, 'Item')) { if (slotOf(k) >= caps[c]) { pull(x, k); } } } });
            steps(P).push(Object.assign({ o: 'stand', m, who, v: full, w: xml(n), t: id(e) }, over.length ? { u: over } : {})); inv.k[inv.k.indexOf(e)] = n; R.stands.push({ id: id(e), to: t.to, where: who.n });
        }
    }
    function overOff(S, P, R, name) {
        if (!S.over || !S.over.length) { return; } const D = shipOf(S, name).decks[0], piles = new Map();
        for (const o of S.over) { const l = flat(o.e, D.ship.numbers()); for (const x of l) { moveTo(x, crateAt(D.el)); D.add(x); } const k = o.h + '/' + o.c + '/' + o.s; (piles.get(k) || piles.set(k, []).get(k)).push(l[0]); }
        const crates = stow(D, [...piles.values()], () => PRE + (++P.marks)); steps(P).push({ o: 'over', sc: [name, 0], crates, l: S.over.map(o => ({ m: o.m, h: o.h, c: o.c, s: o.s })) }); R.crated += S.over.length;
    }
    // Whoever dies starts to count their missions from zero (Character.Kill) and loses some of their skills (RespawnManager.ReduceCharacterSkillsOnDeath). Nothing else in the game does that
    const life = i => [num(get(i, 'missionscompletedsincedeath')) || 0, els(i, 'job').flatMap(j => els(j, 'skill')).reduce((n, x) => n + (num(get(x, 'level')) || 0), 0)];
    function healthOff(S, P, who, hl, R, z) {
        for (const [box, l] of [[hl, null], ...els(hl, 'LimbHealth').map(x => [x, get(x, 'i')])]) { for (const a of els(box, 'Affliction')) { if (IS.condition.has(low(get(a, 'identifier')))) { steps(P).push(Object.assign({ o: 'pel', who, c: ['health', l], d: 'condition' }, z ? { z } : {}, pull(box, a))); R.conditions++; } } }
    }
    function personOff(S, P, R, who, box, info) {      // box holds inventory, health and orders; info is the character itself
        for (const x of els(box, 'inventory')) { invOff(S, P, R, x, who, null); } for (const x of els(box, 'health')) { healthOff(S, P, who, x, R, info && life(info)); }
        for (const x of els(box, 'orders')) {      // orders of the DLC, and those about a part that is parked. t: which part, a parked submarine keeps its numbers
            for (const o of els(x, 'order')) {
                const a = aim(S, o), t = a && a.t, item = t && t.n === 'Item'; if (!(a && S.lent) && !(item && isDlc(t) && !T.stand[id(t)]) && !IS.order.has(low(get(o, 'id')))) { continue; }
                steps(P).push(Object.assign({ o: 'pel', who, c: ['orders', null], d: 'order' }, t && !S.lent ? { t: item ? mark(P, t) : spot(t) } : {}, pull(x, o)));
            }
        }
        if (!info) { return; } const job = child(info, 'job'), j = job && T.jobs[low(get(job, 'identifier'))];
        if (j) { const v = raw(job, 'identifier'); set(job, 'identifier', j); steps(P).push({ o: 'job', who, v, w: raw(job, 'identifier') }); R.jobs.push({ who: who.n, from: dec(v), to: j }); }
        for (const n of ['npcid', 'npcsetid']) { if (IS.npcset.has(low(get(info, 'npcsetid'))) && has(info, n)) { const i = at(info, n); steps(P).push(Object.assign({ o: 'pattr', who }, look(info, i))); info.a.splice(i, 1); } }
        if (IS.faction.has(low(get(info, 'factionid')))) { for (const n of ['minreputation', 'factionid']) { if (has(info, n)) { const i = at(info, n); steps(P).push(Object.assign({ o: 'pattr', who }, look(info, i))); info.a.splice(i, 1); } } }      // hired from the Descendants (HireManager.cs)
    }
    // what an order is about (CharacterInfo.SaveOrders): a part, a room or a wall, on the crew's submarine or one of its shuttles. e, n: where its number stands in the order. t: the part itself
    const AIM = [[null, 'targetid'], ['ordertarget', 'hullid'], [null, 'structureid']];
    function aim(S, o) {
        const [c, n] = AIM[num(get(o, 'targettype')) || 0] || AIM[0], e = c ? child(o, c) : o, v = e && get(e, n), main = low(get(o, 'onmainsub')) === 'true'; if (!v || v === '0' || !(main || has(o, 'linkedsubindex')) || !S.subs.size) { return null; }
        const l = inUse(S).decks, x = main ? l[0].el : els(l[0].el, 'LinkedSubmarine')[num(get(o, 'linkedsubindex'))], D = l.find(q => q.el === x) || null; return { e, n, D, t: D && D.by.get(v) || null };
    }
    // Who is who: players by their account, without accounts by address and name. Hired crew and animals by what never changes about them.
    // face: to tell a player's new character from the one that died. old: the key that version 1.0 used. as: the key somebody would have as hired crew
    function people(S) {
        const r = [], seen = bare(), once = k => { seen[k] = (seen[k] || 0) + 1; return seen[k] > 1 ? k + '|' + seen[k] : k; }, job = c => { const j = child(c, 'job'), n = j ? get(j, 'identifier') || '' : ''; return T.jobs[low(n)] || n; };
        const looks = c => (get(c, 'originalname') || get(c, 'name')) + '|' + (get(c, 'tags') || '').split(',').sort().join() + '|' + (get(c, 'skincolor') || '');
        for (const c of els(S.chars.root, 'CharacterCampaignData')) { const i = child(c, 'Character') || child(c, 'CharacterInfo'), n = get(c, 'name') || '', a = get(c, 'accountid'); r.push({ key: once('p|' + (a || (get(c, 'address') || '') + '|' + n)), old: 'p|' + (a || get(c, 'address') || get(c, 'name')), n, box: c, info: i, face: i ? (get(i, 'originalname') || get(i, 'name') || '') + '|' + (get(i, 'skincolor') || '') : '', as: i ? 'b|' + looks(i) + '|' + job(i) : '' }); }
        const b = child(S.camp, 'bots'); if (b) { for (const c of els(b, 'Character')) { r.push({ key: once('b|' + looks(c) + '|' + job(c)), old: once('old b|' + looks(c)).slice(4), n: get(c, 'name') || '', box: c, info: c, bot: true }); } }
        for (const n of ['creatures', 'pets']) { const s = child(S.camp, n); if (s) { for (const c of els(s)) { const k = once('c|' + low(get(c, 'speciesname')) + '|' + get(c, 'seed')); r.push({ key: k, old: k, n: get(c, 'speciesname') || '', box: c, info: null }); } } } return r;
    }

    // ------------------------------------------------------------------ a submarine built from DLC walls cannot be turned into anything: the crew borrows another one
    const needsLoan = doc => scopes(doc.root).some(s => els(s, 'Structure').some(e => IS.wall.has(low(get(e, 'identifier')))));

    // ------------------------------------------------------------------ taking the DLC out
    function state(S) {
        const cur = get(S.root, 'submarine'), subs = [...S.subs].map(([name, d]) => ({ name, dlc: needsLoan(d), current: name === cur, tier: tier(d) }));
        return { dlc: dlcOn(S), parked: !!parcelEl(S), had: !dlcOn(S) && !parcelEl(S) && traces(S), version: get(S.root, 'version'), newer: newer(get(S.root, 'version'), T.game), when: num(get(S.root, 'savetime')), sub: cur, subs, players: els(S.chars.root, 'CharacterCampaignData').map(c => get(c, 'name')), packs: packs(S),
            bank: num(get(child(S.camp, 'Wallet') || S.camp, 'balance')), place: (() => { const l = S.map && base(S, 'loc:' + get(S.map, 'currentlocation')); return l ? get(l, 'name') : ''; })(), seed: get(S.root, 'mapseed'), needsLoan: subs.some(s => s.current && s.dlc) };
    }
    // Has the DLC been on in this campaign, although nothing of it can be switched here? The game leaves traces when it saves without it: the standing with the Descendants, recipes, what is on submarines not in use or with players who were away. Or our own labels are there and the parcel is not
    const traces = S => (!!S.meta && els(S.meta, 'Data').some(d => IS.faction.has(low(get(d, 'key')).split('.').pop()))) || els(S.camp, 'unlockedrecipe').some(isDlc) || things(S).some(e => isDlc(e) || marksOf(e).some(m => !isOwn(m)));
    const newer = (a, b) => { const x = (a || '').split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) { if ((x[i] || 0) !== (y[i] || 0)) { return (x[i] || 0) > (y[i] || 0); } } return false; };
    const inPockets = S => { const r = [], go = inv => { for (const e of els(inv, 'Item')) { r.push(e); els(e, 'inventory').forEach(go); } }; for (const w of people(S)) { els(w.box, 'inventory').forEach(go); } return r; };      // all things anybody carries, always in the same order
    const notOnePair = why => new Problem('mixed', 'These two files do not belong together. ' + why);
    // A DLC thing in the character file although the DLC is off: is that the file from before the switch? Then the same person still has what the parcel has taken from them. Anything else is from a day with the DLC on by mistake: the game keeps the pockets of somebody who is away as they are (CharacterCampaignData.Save)
    const before1 = (S, P) => { const took = new Set(P.steps.filter(s => s.who && (s.o === 'npark' || s.o === 'stand')).map(s => s.who.k + '|' + id(one(s.v || s.x)))); return people({ chars: S.chars, camp: new El('') }).flatMap(w => { const r = [], go = v => { for (const e of els(v, 'Item')) { if (isDlc(e) && [w.key, w.old, veil(w.key)].some(k => took.has(k + '|' + id(e)))) { r.push(e); } els(e, 'inventory').forEach(go); } }; els(w.box, 'inventory').forEach(go); return r; })[0]; };

    async function off(input, opt) {
        opt = opt || {}; const S = await open(input); if (parcelEl(S)) { throw new Problem('already', 'This save already carries parked Home & Harbor things. Switch it back first.'); }
        if (!dlcOn(S)) { throw new Problem('nodlc', 'Home & Harbor is not switched on in this save, so there is nothing to take out.'); } needMap(S);
        const P = { v: 4, tool: T.version, game: get(S.root, 'version'), seed: get(S.root, 'mapseed'), marks: 0, steps: [], parts: [], extra: [], ends: {}, old: [], loops: loopsOf(S), step: num(get(S.map, 'worldstepcount')) }, R = { parked: [], stands: [], conditions: 0, wires: 0, jobs: [], cargo: 0, creatures: 0, hires: 0, subs: [], crated: 0, notes: [] };
        // labels that are there already, for example in a submarine that was copied out of a switched-off campaign: they come off, and go on again if nobody plays in between
        for (const D of decks(S)) { D.items().forEach((e, i) => { if (marksOf(e).length) { P.old.push([D.sub, D.no, i, look(e, at(e, 'Tags'))]); D.forget(e); unmark(e); D.note(e); } }); }
        inPockets(S).forEach((e, i) => { if (marksOf(e).length) { if (!P.old.some(x => x[0] !== null)) { throw notOnePair('The character file comes from a save where Home & Harbor is already switched off. Take the one that was saved together with this save.'); } P.old.push([null, 0, i, look(e, at(e, 'Tags'))]); unmark(e); } });
        // header: the package list, the colour the save has in the list, where it says the crew is
        const l = splitPacks(get(S.root, 'selectedcontentpackagenames')), was = raw(S.root, 'selectedcontentpackagenames'); P.pack = l.map((p, i) => [i, p]).filter(x => isPack(x[1])); set(S.root, 'selectedcontentpackagenames', l.filter(p => !isPack(p)).join('|')); steps(P).push({ o: 'packs', v: was, w: raw(S.root, 'selectedcontentpackagenames') }); R.mods = l.filter(p => p && !isPack(p) && low(p) !== 'vanilla').length;
        if (get(S.root, 'accentcolor') === T.accent) { takeAttr(S, P, ['root'], S.root, 'accentcolor'); }
        if (IS.place.has(low(get(S.root, 'locationtype')))) { changeAttr(S, P, ['root'], S.root, 'locationtype', T.standplace); }
        // the campaign's own DLC notes; anything this tool has never heard of is copied as well, in case a later version of the DLC adds to them
        for (const n of T.campaign) { if (has(S.camp, n)) { takeAttr(S, P, ['camp'], S.camp, n); } }
        for (const a of S.camp.a) { if (!KNOWN.a.has(low(a[0]))) { P.extra.push(['a', a[0], a[1]]); } }
        for (const x of els(S.camp)) { if (T.sections.some(n => low(n) === low(x.n))) { takeEl(S, P, ['camp'], S.camp, x, 'section'); } else if (!KNOWN.e.has(low(x.n))) { P.extra.push(['e', x.n, xml(x)]); } }
        const em = child(S.camp, 'eventmanager'); if (em) { takeNames(S, P, ['camp', 'eventmanager'], em, 'QueuedEventsForNextRound', x => IS.event.has(x)); }
        const cg = child(S.camp, 'cargo'); if (cg) { for (const x of els(cg, 'item')) { if (IS.item.has(low(get(x, 'id')))) { takeEl(S, P, ['camp', 'cargo'], cg, x, 'cargo'); if (low(get(x, 'deliverimmediately')) !== 'true') { R.cargo += num(get(x, 'qty')) || 1; } } } }
        S.diary = await readDiary(S); mapOff(S, P, R);
        // An ordinary monster that sits in a cage of the DLC goes with it. Without the cage the game would put it down loose among the crew (CampaignMode.LoadCreatures). A pet does no harm and stays
        const cages = new Set(things(S).filter(e => isDlc(e) && !T.stand[id(e)]).flatMap(seats));
        for (const n of ['creatures', 'pets']) { const s = child(S.camp, n); if (s) { for (const c of els(s)) { const no = get(c, 'controllerid'), caged = cages.has(no) && !child(c, 'petbehavior'); if (caged || IS.creature.has(low(get(c, 'speciesname')))) { takeEl(S, P, ['camp', n], s, c, 'creature'); R.creatures++; if (caged) { steps(P)[steps(P).length - 1].c = no; } } } } }
        // One of the DLC's own people who is hired but has not come on board yet is given their things the first time they do (CrewManager.InitializeCharacter). Without the DLC those would be what their job brings, once and for all. So they wait until the DLC is back
        const bots = child(S.camp, 'bots'); if (bots) { for (const c of els(bots, 'Character')) { if (IS.npcset.has(low(get(c, 'npcsetid'))) && low(get(c, 'startitemsgiven')) === 'false' && !child(c, 'inventory')) { takeEl(S, P, ['camp', 'bots'], bots, c, 'hire'); R.hires++; } } }
        const cur = get(S.root, 'submarine'), loaned = S.lent = S.subs.has(cur) && needsLoan(S.subs.get(cur)); S.over = S.subs.has(cur) ? [] : null;
        for (const w of people(S)) { personOff(S, P, R, /^p/.test(w.key) ? Object.defineProperty(Object.assign({ k: veil(w.key) }, w.info ? { f: veil(w.face) } : {}), 'n', { value: w.n }) : { k: w.key, n: w.n }, w.box, w.info); }
        // submarines
        S.clean = new Set(); let last = null; if (!loaned) { overOff(S, P, R, cur); }
        for (const [name, doc] of [...S.subs]) { if (needsLoan(doc)) { if (name !== cur) { parkSub(S, P, name, doc); R.subs.push({ name, how: 'parked' }); } } else if (loaned && opt.loan && !opt.loan.data && opt.loan.name === name) { last = name; } else if (!subOff(S, P, R, name) && !(name === cur && S.over && S.over.length) && !P.old.some(x => x[0] === name)) { S.clean.add(name); } }
        const sails = S.subs.get(cur); if (sails && !loaned && S.subs.size === 1 && R.subs.length && low(get(sails.root, 'initialsuppliesspawned')) !== 'true') { steps(P).push({ o: 'attr', p: ['sub:' + cur], n: 'initialsuppliesspawned', v: raw(sails.root, 'initialsuppliesspawned'), w: 'true' }); setRaw(sails.root, 'initialsuppliesspawned', 'true'); S.clean.delete(cur); }      // the DLC one is parked and only this one is left: the game would take them for a new crew and put supplies on board (AutoItemPlacer.cs)
        if (loaned) { last = await loan(S, P, R, cur, opt.loan); overOff(S, P, R, last); subOff(S, P, R, last); }      // after the crew's things have moved over: there may be DLC things among them
        P.bare = S.meta.s; P.mid = decks(S).map(D => [D.sub, D.no, outline(D.el)]); P.sum = sum(S); R.parcel = await writeParcel(S, P); R.state = state(S); R.left = leftovers(S);
        const out = await close(S); return Object.assign(out, { report: R, parcel: P });
    }
    const PAID = ['purchasedlostshuttles', 'purchasedhullrepairs', 'purchaseditemrepairs'];      // repairs somebody has paid for: the game does them on the submarine the next round starts with (CampaignMode.Start)
    const KNOWN = { a: setOf(['purchasedlostshuttles', 'purchasedhullrepairs', 'purchaseditemrepairs', 'cheatsenabled', 'money', ...T.campaign]),
        e: setOf(['campaignsettings', 'stats', 'traitormanager', 'wallet', 'eventmanager', 'eventlog', 'unlockedrecipe', 'metadata', 'map', 'cargo', 'upgrademanager', 'pendingupgrades', 'creatures', 'pets', 'bots', 'savedexperiencepoints', 'crewwideorders', 'activeorders', ...T.sections]) };

    const fileOf = (S, name) => S.files.findIndex(x => low(x.name) === low(name + '.sub'));
    const dropSub = (S, name) => { const f = fileOf(S, name); if (f >= 0) { S.files.splice(f, 1); } S.subs.delete(name); S.ships.delete(name); };
    function parkSub(S, P, name, doc) {
        const f = fileOf(S, name), own = child(S.root, 'ownedsubmarines'), e = own && els(own, 'sub').find(x => get(x, 'name') === name);
        steps(P).push({ o: 'sub', n: S.files[f].name, i: f, x: docText(doc), e: e ? pull(own, e) : null }); dropSub(S, name);
    }

    // a submarine's class: written down, or by its price (SubmarineInfo.GetDefaultTier)
    const tier = d => num(get(d.root, 'tier')) || ((num(get(d.root, 'price')) || 0) > 20000 ? 3 : num(get(d.root, 'price')) > 10000 ? 2 : 1);
    // how many things that are screwed to the wall and wired belong to the borrowed submarine: they could be taken off and sold
    const loosens = e => els(e, 'ConnectionPanel').length > 0 && els(e, 'Holdable').length > 0, fitted = l => l.flatMap(D => D.items()).filter(e => marksOf(e).some(isOwn) && loosens(e)).length;
    // What lies about in a submarine file, on the floor or in a cabinet, stays out: otherwise one that somebody has packed in the editor would bring all of it along for nothing. What a device or a rack is loaded with comes along, but only if it is of the kinds
    // that the game's own submarines are loaded with (LOADED, with the most of each kind: about twice of what the best loaded one has), or for a device a mod's own kind that counts as its fuel or ammunition. Not an ordinary kind: Tags is a text field in the submarine editor. Batteries and oxygen tanks are few because a dock
    // or a generator fills them up again, and then a shop takes them. None of the game's own has more than 45 loose things, nearly all of that in circuit boxes and loaders. Whatever another part points at stays as well
    const LOOSE = 100, LOADED = bare({ batterycell: 4, oxygentank: 4, fuelrod: 4, divingmask: 4, divingsuit: 4, extinguisher: 16, chaingunammobox: 12, coilgunammobox: 12, pulselaserammobox: 12, flakcannonammobox: 12, railgunshell: 24, depthchargeshell: 24, depthdecoyshell: 24 }), REFILL = /(^|,)\s*(mobilebattery|oxygensource)\s*(,|$)/i, ordinary = i => i in T.label || (T.also || []).includes(i), FUEL = /(^|,)\s*(\w+ammo|reactorfuel|mobilebattery|oxygensource)\s*(,|$)/i;
    const cabinet = e => els(e, 'Fabricator').length || els(e, 'Deconstructor').length || (!els(e, 'ConnectionPanel').length && boxes(e).reduce((n, b) => n + slots(b).length, 0) > 8), built = (h, x) => (T.always[id(h)] || []).includes(id(x));      // built: what the game itself puts into every such thing
    const load = (D, x) => { const h = D.in(x).e; return !isDlc(x) && (id(x) in LOADED || built(h, x) || (els(h, 'ConnectionPanel').length > 0 && !ordinary(id(x)) && FUEL.test(get(x, 'Tags') || ''))); };
    const most = x => id(x) in LOADED ? LOADED[id(x)] : ordinary(id(x)) ? LOOSE : REFILL.test(get(x, 'Tags') || '') ? 4 : 24;
    function bringNot(decks) {
        let kept = 0, out = 0; const many = new Map(), fits = x => { const n = (many.get(id(x)) || 0) + 1; many.set(id(x), n); return n <= most(x); }, taken = (D, e) => canPick(e) && !attached(e) && !D.wired(e) && !D.up(e).some(h => els(h, 'CircuitBox').length > 0 || (els(h, 'Planter').length > 0 && els(e, 'Growable').length > 0)) && (!!D.in(e) || !['NonInteractable', 'NonPlayerTeamInteractable'].some(q => low(get(e, q)) === 'true'));      // taken: also hidden things, a shop buys them from the submarine (CargoManager.FindAllSellableItems), and what is in a locked cabinet: a device that is linked to it uses that
        const l = decks.flatMap(D => { const aimed = new Set(els(D.el).flatMap(e => pointers(e).filter(p => p[0] !== 'contained').map(p => p[1]))); return D.items().filter(e => taken(D, e) && !D.inside(e).some(x => aimed.has(get(x, 'ID')))).map(e => ({ D, e, h: D.in(e) })); });
        const device = r => !!r.h && els(r.h.e, 'ConnectionPanel').length > 0;      // first what the devices need, then the racks
        for (const { D, e, h } of [...l.filter(device), ...l.filter(r => !device(r))]) { if (D.by.get(get(e, 'ID')) !== e) { continue; } const all = D.inside(e); if (h && !cabinet(h.e) && all.every(x => load(D, x)) && fits(e) && ++kept <= LOOSE) { continue; } D.take(e); for (const x of all) { D.pull(x); out++; } }
        return out;
    }
    // everything the crew could carry over goes into crates on the borrowed submarine and is labelled, so it can go back to its old place
    async function loan(S, P, R, cur, pick) {
        const others = [...S.subs.keys()].filter(n => n !== cur && !needsLoan(S.subs.get(n)));
        if (!pick) { throw new Problem('loan', 'The crew\'s submarine "' + cur + '" is built from Home & Harbor parts, so it needs a stand-in while the DLC is off.', { sub: cur, own: others }); }
        let name = pick.name; const bought = !!pick.data, dlc = () => new Problem('loandlc', 'That submarine needs Home & Harbor too. Pick one that does not.');
        if (bought) {      // the name in the file counts, not the name of the file
            let doc = null; try { doc = parse(text(await gunzip(pick.data))); } catch (e) { if (!(e instanceof Problem)) { throw e; } if (e.code === 'big') { throw e; } } if (!doc || low(doc.root.n) !== 'submarine') { throw new Problem('notsub', 'That file is not a Barotrauma submarine, or it is damaged.'); }
            if (needsLoan(doc) || (get(doc.root, 'requiredcontentpackages') || '').split(/[,\uFF0C]/).some(isPack)) { throw dlc(); } if (low(get(doc.root, 'type') || 'player') !== 'player') { throw new Problem('notsub', 'That file is not a submarine a crew can use.'); }
            name = get(doc.root, 'name') || name; if (name.length > 100 || /[\p{Cc}<>:"/\\|?*]/u.test(name)) { throw new Problem('notsub', 'The name inside that submarine file can\'t be used as a file name, so the game would refuse the save. Pick another one.'); }      // SaveUtil.cs
            const mine = tier(S.subs.get(cur)), other = tier(doc);
            if (other > mine) { throw new Problem('notsub', 'That is a tier ' + other + ' submarine. The crew\'s own one is tier ' + mine + ', so the one to borrow can be tier ' + mine + (mine > 1 ? ' or lower' : '') + '. Pick another one.', { tier: mine }); }
            if (low(name) === low(cur)) { throw new Problem('notsub', 'That submarine has the same name as the crew\'s own one, so the game could not tell them apart. Pick another one.'); }
            if ([...S.subs.keys()].some(x => low(x) === low(name))) { throw new Problem('notsub', 'The crew already owns a submarine with that name. Pick it from the list instead.'); }
            for (const s of scopes(doc.root)) { for (const e of els(s, 'Item')) { unmark(e); } } S.subs.set(name, doc);
        } else if (!S.subs.has(name)) { throw new Problem('notsub', 'The crew does not own a submarine called "' + name + '".'); } else if (needsLoan(S.subs.get(name))) { throw dlc(); }
        const big = shipOf(S, cur), small = shipOf(S, name), root = small.doc.root, step = { o: 'loan', from: cur, to: name, bought, f: fileOf(S, cur), l: [], w: [], r: [], crates: [] };
        for (const n of PAID) { if (low(get(S.camp, n)) === 'true') { changeAttr(S, P, ['camp'], S.camp, n, 'false'); } }      // those for the crew's own one wait until it is back
        step.x = docText(big.doc); step.s = raw(root, 'initialsuppliesspawned'); setRaw(root, 'initialsuppliesspawned', 'true');      // no free supplies: the crew brings its own
        const own = child(S.root, 'ownedsubmarines'); step.a = raw(S.root, 'submarine'); set(S.root, 'submarine', name);
        if (own) { const e = els(own, 'sub').find(x => get(x, 'name') === cur); if (e) { step.e = pull(own, e); } if (bought) { add(own, one('<sub name="' + enc(name) + '" />')); } }
        // what belongs to the borrowed submarine is marked as its own: everything in one from a file, which leaves again, otherwise what somebody could take away
        let left = 0; if (bought) { step.all = 1; left = bringNot(small.decks); } for (const D of small.decks) { for (const e of D.items()) { if (bought || canPick(e)) { addMarks(e, [OWN + (has(e, 'Tags') ? '' : 'x')]); } if (bought && canPick(e)) { wear(e); } } }      // nobody has paid for what lies in a file: the shops don't buy it either
        if (bought) { step.fit = fitted(small.decks); }
        const to = small.decks[0], xy = crateAt(root), piles = new Map();
        for (const D of big.decks) {
            if (D.no && has(D.el, 'location')) { continue; }      // a shuttle that was left behind in some level: nobody gets at what is on board, and the game leaves it there as well (TransferItemsBetweenSubs: only docked submarines)
            const way = new Map(), aimed = new Set(els(D.el).flatMap(e => pointers(e).map(p => p[1])));
            // 1: taken along by itself, 2: comes along in what it lies in, 0: stays with the parked submarine. Loose DLC things with a vanilla relative come along like ordinary ones, unless they lie in a DLC container that is parked itself.
            const goes = e => {
                if (way.has(e)) { return way.get(e); } way.set(e, 0); const h = D.in(e); let f = 0;
                if (h && goes(h.e)) { f = isDlc(h.e) && !portable(e) ? 0 : 2; }
                else if (!D.stuck(e) && (!isDlc(e) || T.stand[id(e)]) && !D.up(e).some(q => isDlc(q) && (isDlc(e) ? !T.stand[id(q)] : !IS.fixed.has(id(q))))) { f = 1; }
                way.set(e, f); return f;
            };
            for (const e of D.items()) { if (goes(e) === 1) { const h = D.in(e), k = h ? D.no + '/' + get(h.e, 'ID') + '/' + h.c + '/' + h.s : D.no + '/loose/' + get(e, 'ID'); (piles.get(k) || piles.set(k, []).get(k)).push({ D, e, h, goes, aimed }); } }
        }
        const stacks = []; for (const pile of piles.values()) {
            stacks.push(pile.map(({ D, e, h, goes, aimed }) => {
                step.l.push({ m: mark(P, e), id: get(e, 'ID'), no: D.no, h: h ? { id: get(h.e, 'ID'), c: h.c, s: h.s } : null });
                const comes = (k, x, c, s) => { if (goes(k)) { return true; } step.r.push({ id: get(k, 'ID'), no: D.no, m: mark(P, x), c, s }); return false; };      // stays behind in the parked picture
                const group = D.inside(e, comes); for (const x of group.slice(1)) { if (aimed.has(get(x, 'ID')) || pointers(x).length || !canPick(x)) { step.w.push({ m: mark(P, x), id: get(x, 'ID'), no: D.no }); } }      // has a wire or a link to something outside, or nobody could carry it back
                const set0 = new Set(group); return carry(D, to, e, xy, null, k => set0.has(k));
            }));
        }
        step.crates = stow(to, stacks, () => PRE + (++P.marks)); steps(P).push(step); dropSub(S, cur); S.clean.delete(name);
        R.subs.push({ name: cur, how: 'loan', to: name, crates: step.crates.length, moved: step.l.length, left }); return name;
    }

    // anything of the DLC still standing somewhere it could trip the game. Names that people give and seeds may be anything
    const FREE = setOf(['name', 'currentlocation', 'originalname', 'rawname', 'submarine', 'text', 'tags', 'description', 'exhaustedeventsets', 'takenitems', 'ownername', 'writtenname', 'labels', 'signals', 'output', 'factionid', 'merchantfaction', 'soldbyfaction', 'seed', 'mapseed', 'selectedcontentpackagenames',
        'value', 'value1', 'value2', 'targetsignal', 'falseoutput', 'expression', 'containablerestrictions', 'activatingitems', 'targetcharacters', 'welcomemessage', 'statidentifier', 'savesubmarine',
        'roomname', 'layer', 'layerhiddenbydefault', 'idcarddesc', 'idcardtags', 'separator', 'msg', 'msgwhendropped', 'linestartsymbol', 'sonarlabel', 'linkwithotherventsidortag', 'autointeractwithcontainedtags', 'disallowattachingovertags', 'friendlytag', 'ownertags', 'ownernamelocalized', 'specialtag', 'disallowedupgrades']);      // what a player types into a device, and what a mod's device is told to look for: only compared, never looked up
    function leftovers(S) {
        const typed = /^(msg\d+|header|body)$/i, bad = [], all = new Set([...IS.item, ...IS.place, ...IS.faction, ...IS.mission, ...IS.condition, ...IS.order, ...IS.creature, ...IS.wall]), SAFE = setOf(['eventlog', 'unlockedrecipe', 'metadata', 'lifetimestock']);
        // What a code mod keeps in the save may name anything: its values at the campaign and at a place, and its components. Of the game's own components only these names matter, all others are shown or compared, or do no more than an error line in the console (EntitySpawnerComponent)
        const LOOKED = setOf(['identifier', 'fabricateditemidentifier', 'usedresource', 'prefab']), SPOT = setOf(['type', 'originaltype', ...FACTIONS]), mods = (e, n, part) => part ? !LOOKED.has(n) : e === S.camp ? !KNOWN.a.has(n) : e.n === 'location' && !SPOT.has(n);
        const go = (e, path, part) => { for (const a of e.a) { if (FREE.has(low(a[0])) || mods(e, low(a[0]), part) || typed.test(a[0]) || a[1].length > 4000) { continue; } for (const v of dec(a[1]).split(/[,;|]/)) { if (all.has(low(v.trim()))) { bad.push(path + '/' + e.n + '@' + a[0] + '=' + v); } } }
            for (const k of e.k) { if (isEl(k) && !(e === S.camp && !KNOWN.e.has(low(k.n))) && !SAFE.has(low(k.n)) && low(k.n) !== 'requireditem' && !IS.part.has(low(k.n)) && low(k.n) !== 'previousswapstate' && !(e.n === 'location' && !PLACE.has(low(k.n)))) { go(k, path + '/' + e.n, e.n === 'Item' ? !['inventory', 'upgrade', 'itemstats'].includes(low(k.n)) : part && k.n !== 'Item'); } } };
        go(S.root, ''); go(S.chars.root, 'people'); for (const [n, d] of S.subs) { go(d.root, n); } return bad;
    }

    // ------------------------------------------------------------------ putting the DLC back
    // opt.sold: what happens to a DLC thing whose stand-in the crew has sold, used up or lost. "stay", the normal way: it is gone as well, the report names it. "back": it comes back all the same, and the crew keeps the money.
    // "back" is also what a save gets that version 1.0 or 1.1 has switched off: there nothing in the game has told the crew
    // Either way built-in devices come back: nobody can sell those, and guns that a shipyard has replaced are offered at their mounts
    async function on(input, opt) {
        opt = opt || {}; const S = await open(input); let P = await readParcel(S);
        const R = { back: 0, stands: 0, places: 0, homeless: [], lost: [], traded: [], subs: [], dropped: [], changed: 0, claimed: [], replaced: [], ended: [], older: false, wires: 0, fresh: false }; const e = parcelEl(S);
        if (e || opt.old) { needMap(S); }
        if (e) { pull(S.meta, e); if (P.bare && !els(S.meta).length) { S.meta.k = []; S.meta.s = true; } S.fresh = R.fresh = sum(S) === P.sum; }
        else if (opt.old) { const o = await off(opt.old, opt); P = o.parcel; S.old = true; if (P.seed !== get(S.root, 'mapseed')) { throw new Problem('othermap', 'The two saves are from different campaigns: their maps do not match.'); } }
        else { throw new Problem(dlcOn(S) ? 'on' : 'noparcel', dlcOn(S) ? 'Home & Harbor is already switched on in this save.' : 'There are no parked Home & Harbor things in this save.'); }
        if (!S.subs.size) { throw new Problem('nosub', 'There is no submarine in this save.'); }
        const theirs = inPockets({ chars: S.chars, camp: new El('') }), odd = dlcOn(S) ? null : before1(S, P);      // only what the character file says: hired crew and animals are in the .save. Somebody still has one of the stand-ins: it is the right file, and a mod has a thing with the same id
        const kinds = new Map(P.steps.filter(s => s.o === 'stand').map(s => [s.m, id(one(s.w))])); const alien = theirs.find(e => marksOf(e).some(m => kinds.has(m) && !sameKind(kinds.get(m), id(e)))); if (alien) { throw notOnePair('The character file comes from another round of this campaign. Take the one that was saved together with this save. (Somebody carries ' + id(alien) + ' with a mark of this tool. If a mod has made that, put it down, save and try again.)'); }
        if (odd && !theirs.some(e => marksOf(e).some(m => kinds.has(m)))) { throw notOnePair('The character file comes from a save where Home & Harbor is switched on. Take the one that was saved together with this save. (Somebody carries ' + id(odd) + '. If that is from a mod, put it down, save and try again.)'); }
        Object.assign(S, { P, R, sold: opt.sold || (/^1\.[01]$/.test(P.tool || '1.0') ? 'back' : 'stay'), crew: people(S).map(w => Object.assign(w, { sign: veil(w.key) })), given: new Set(), homeless: [], now: new Map(), came: new Map(), told: new Map(), late: [], rest: [], home: new Set(), strays: new Map(), sailed: get(S.root, 'submarine'), own: new Map(), mine: new Map(), ours: new Map(), stands: new Set(P.steps.filter(s => s.o === 'stand').map(s => s.m)), spill: [], drawn: [], turned: [], waits: [], kin: new Map(), shut: new Set(), gone: new Set(), gave: new Map(), freed: new Set(), back0: 0, back1: 0 });
        const own = new Set(P.steps.flatMap(s => s.crates || [])), here = things(S), had0 = S.fresh ? [] : here.filter(e => !isDlc(e) && !marksOf(e).some(m => S.stands.has(m) || own.has(m))); S.here = new Set(here);      // every ordinary thing the crew has now. here: what comes out of the parcel later was in no shop's reach
        if (!S.fresh && !S.old) {
            const both = new Set(theirs.flatMap(marksOf).filter(m => !isOwn(m))); R.older = (!dlcOn(S) && theirs.some(isDlc)) || decks(S).some(D => [...both].some(m => D.tag.has(m)));      // somebody still has a DLC thing, or one thing is in two places: one of the two files may be older than the other. No reason to refuse it, the game can do that by itself in rare cases (MultiPlayerCampaign.SavePlayers)
            R.wires = Object.keys(P.ends || {}).filter(m => P.ends[m] > 0 && !where(S, m)).length;      // left hanging where a DLC part was, and taken away since
        }
        const had = new Set(els(S.camp).map(x => low(x.n))), astray = new Map(); if (!S.fresh) { for (const n of S.subs.keys()) { astray.set(n, danglers(shipOf(S, n))); } }
        S.looped = !S.fresh && P.loops !== undefined && loopsOf(S) > P.loops; if (!S.fresh) { renamed(S, P); strangers(S, P); if (P.v < 3) { recall(P); } }
        const diary = toDiary(S, P), sailed = S.fresh ? [] : centered(S, P); for (const m of sailed) { shift(m, -1); } const hired = P.v > 3 && !S.fresh && P.steps.find(s => s.o === 'loan' && s.bought); if (hired) { S.back0 = giveBack(S, hired); }
        for (let i = P.steps.length - 1; i >= 0; i--) { const s = P.steps[i]; if (!S.looped || !before(s, R)) { BACK[s.o](S, s, R, P, astray); } }
        if (!S.fresh) { for (const s of S.drawn) { drawn(S, s, R); } apart(S); crateBack(S, R); late(S, R); caged(S, P, R); }
        for (const [where0, at0, l, m0] of P.parts) { const m = m0 || (MARK.test(at0) && at0), D = where0 && deckAt(S, where0), f = m ? where(S, m) : null, e = f ? f.e : !m && D ? D.spot(at0) : null; if (e && !isDlc(e)) { for (const r of l) { const x = one(r.x); if (!els(e, x.n).length) { put(e, r, x); } } } }
        for (const [k, n, v] of P.extra) { if (k === 'a') { if (!has(S.camp, n) && !(S.looped && ROUND.has(low(n)))) { setRaw(S.camp, n, v); } } else if (!had.has(low(n))) { add(S.camp, one(v)); } }
        if (!S.fresh) {
            if (S.looped) { forget(S); for (const s of P.steps) { if (s.o === 'attr' && low(s.n) === 'originaltype') { reborn(find(S, s.p), R); } } } for (const m of sailed) { shift(m, 1); } const em = child(S.camp, 'eventmanager'), q = em && get(em, 'QueuedEventsForNextRound'); if (q) { const l = q.split(',').filter(x => !IS.gone.has(low(x.trim()))); if (l.join() !== q) { set(em, 'QueuedEventsForNextRound', l.join(',')); } }
            for (const l of els(S.map, 'location')) { for (const m of els(l, 'missions')) { for (const x of els(m, 'mission')) { if (IS.gonemission.has(low(get(x, 'prefabid')))) { pull(m, x); R.dropped.push(get(x, 'prefabid')); } } } }      // picked up without the DLC, empty shells with it
            const here = base(S, 'loc:' + get(S.map, 'currentlocation')); if (here && has(S.root, 'locationtype')) { set(S.root, 'locationtype', get(here, 'type')); }      // the list of backups shows it
            if (here && IS.place.has(low(get(here, 'type'))) && !els(here, 'store').length) { add(here, one('<store />')); }      // a DLC place they have come to only since: shops, see mapOff
        }
        for (const D of decks(S)) { for (const x of D.items()) { unmark(x); } } for (const x of inPockets(S)) { unmark(x); }
        if (S.fresh) { let pocket = null; for (const [n, no, i, t] of P.old || []) { const x = n === null ? (pocket = pocket || inPockets(S))[i] : deckAt(S, [n, no]).items()[i]; if (x) { setRaw(x, 'Tags', t.v, t.i, t.q); } } }
        if (!S.fresh) { await writeDiary(S, diary); } R.state = state(S); R.checks = selfCheck(S, astray); if (!S.fresh) { const now = new Set(things(S)); for (const e of had0) { if (!now.has(e) && !S.gone.has(e)) { R.checks.push('lost: ' + id(e)); } } }      // whatever a mod has changed: if anything of theirs were missing now, there is no download
        const out = await close(S); return Object.assign(out, { report: R, parcel: P });
    }

    // What 1.0 and 1.1 have not noted, although the rest of their parcel shows it: which worn arm a weapon in somebody's hand belongs to (a), what kind of place a mission was given out at (y), and that a monster sat in a cage of the DLC (c)
    function recall(P) {
        const arms = P.steps.filter(s => s.o === 'stand' && s.who && T.always[s.t]).map(s => ({ s, e: one(s.v) })), kinds = new Map(P.steps.filter(s => s.o === 'data' || s.o === 'place').map(s => [s.p[0], s.y || get(one(s.v), 'type')])); let cages = null;
        const caught = no => { cages = cages || new Set(P.steps.flatMap(s => s.o === 'park' ? s.g.map(r => one(r.x)) : s.o === 'loan' || s.o === 'sub' ? scopes(parse(s.x).root).flatMap(r => els(r, 'Item')) : []).filter(e => isDlc(e) && !T.stand[id(e)]).flatMap(seats)); return cages.has(no); };
        for (const s of P.steps) {
            if (s.d === 'mission' && !s.y) { s.y = kinds.get(s.p[0]); } if (s.d === 'creature' && !s.c) { const x = one(s.x), no = get(x, 'controllerid'); if (no && no !== '0' && !child(x, 'petbehavior') && caught(no)) { s.c = no; } }
            if (s.o === 'npark' && !s.h && !s.a) { const x = one(s.x), l = arms.filter(q => q.s.who.k === s.who.k), a = armOf(l.map(q => q.e), x); if (a) { s.a = { m: l.find(q => q.e === a).s.m, i: get(a, 'i'), s: num(get(x, 'ProstheticSwappableIndex')) }; } }
        }
    }
    // A submarine that was not there when the DLC went off and has labels of its own: a copy of the crew's, or one out of somebody else's switched-off campaign. They are not ours, except on what the crew has carried there
    function strangers(S, P) {
        const home = new Set([...(P.mid || []).map(x => x[0]), ...P.parts.map(x => x[0] && x[0][0]), ...P.steps.flatMap(s => [s.sc && s.sc[0], s.o === 'loan' && s.to])]), all = decks(S), pockets = new Set(S.crew.flatMap(w => [...labels(w)]));
        for (const D of all.filter(q => !home.has(q.sub))) { const fixed = D.ship.decks.flatMap(q => q.items()).filter(e => !canPick(e)), copy = fixed.filter(e => marksOf(e).some(isOwn)).length * 2 > fixed.length;      // copy: of a borrowed submarine, theirs or somebody else's. They have paid for this one
            for (const e of D.items()) { const l = marksOf(e).filter(m => !isOwn(m)); if ((copy && l.length < marksOf(e).length) || l.length && (!canPick(e) || l.some(m => pockets.has(m) || all.some(q => home.has(q.sub) && q.tag.has(m))))) { D.forget(e); unmark(e); D.note(e); } } }
    }
    // somebody has given a submarine another name with an editor: the labels on its built-in parts show which one it was
    function renamed(S, P) {
        for (const n of new Set(P.steps.flatMap(s => [s.sc && s.sc[0], s.o === 'loan' && s.to]).filter(x => x && !S.subs.has(x)))) {
            const mine = new Set(P.steps.filter(s => s.sc && s.sc[0] === n && s.m).map(s => s.m)), lent = P.steps.some(s => s.o === 'loan' && s.bought && s.to === n);
            const best = [...S.subs.keys()].map(k => [k, shipOf(S, k).decks.flatMap(D => D.items()).filter(e => !canPick(e) && marksOf(e).some(m => mine.has(m) || (lent && isOwn(m)))).length]).sort((a, b) => b[1] - a[1])[0]; if (!best || !best[1]) { continue; }
            for (const s of P.steps) { if (s.sc && s.sc[0] === n) { s.sc[0] = best[0]; } if (s.o === 'loan' && s.to === n) { s.to = best[0]; } if (s.o === 'attr' && s.p[0] === 'sub:' + n) { s.p[0] = 'sub:' + best[0]; } } for (const x of P.parts) { if (x[0] && x[0][0] === n) { x[0][0] = best[0]; } } for (const x of P.mid || []) { if (x[0] === n) { x[0] = best[0]; } }
        }
    }

    // where is the thing with this label now? On board (D), in somebody's pockets (inv), or gone
    const seek = (inv, test) => { for (const e of els(inv, 'Item')) { if (test(e)) { return { e, inv }; } for (const x of els(e, 'inventory')) { const r = seek(x, test); if (r) { return r; } } } return null; };
    const pocketed = (S, test, m) => { for (const w of S.crew) { if (m && !labels(w).has(m)) { continue; } for (const x of els(w.box, 'inventory')) { const r = seek(x, test); if (r) { return Object.assign(r, { who: w }); } } } return null; };
    // the labels in somebody's pockets, so the pockets of all others need no search. Whoever gets something new is looked at again (tags = null)
    function labels(w) { if (!w.tags) { w.tags = new Set(); const go = v => { for (const e of els(v, 'Item')) { for (const m of marksOf(e)) { w.tags.add(m); } els(e, 'inventory').forEach(go); } }; els(w.box, 'inventory').forEach(go); } return w.tags; }
    function where(S, m) { if (!m) { return null; } for (const D of decks(S)) { const e = D.tag.get(m); if (e) { return { e, D }; } } return pocketed(S, e => marksOf(e).includes(m), m); }
    function locate(S, e) { for (const D of decks(S)) { if (D.by.get(get(e, 'ID')) === e) { return { e, D }; } } return pocketed(S, x => x === e); }
    // a mod has put our label on a thing of its own as well: the one of the right kind is the stand-in
    function twinOf(S, m, kind) { const same = e => marksOf(e).includes(m) && sameKind(kind, id(e)); for (const D of decks(S)) { const e = D.items().find(same); if (e) { return { e, D }; } } return pocketed(S, same); }
    const again = (S, m) => where(S, m) || (S.came.has(m) ? locate(S, S.came.get(m)) : null);      // or, if its stand-in was gone, the DLC thing that has come back without it
    function target(S, s) { const f = where(S, s.m); if (f || !s.at || !s.sc) { return f; } const D = deckAt(S, s.sc), e = D && (s.z ? els(D.el, 'WayPoint').filter(x => spot(x) === s.at)[s.z] : D.spot(s.at)); return e ? { e, D } : null; }
    // who.k and who.f: the short checksum (veil) of a player's key and face, older parcels have the text itself. Should two players have the same one, the face tells them apart
    const person = (S, who) => (l => l.find(w => same1(w, who)) || l[0])(S.crew.filter(w => S.P.v < 2 ? w.old === who.k : w.key === who.k || w.sign === who.k)) || S.crew.find(w => !w.bot && w.as && w.as === who.k) || null;      // a player may have taken over somebody from the hired crew
    // conditions, orders and a job belong to one character, not to the player's next one
    const same1 = (w, who) => w && (who.f === undefined || who.f === w.face || who.f === veil(w.face));
    const nameOf = (w, who) => (w && w.n) || who.n || 'a player who is gone';
    const mid = e => { const [x, y, w, h] = rect(e); return [x + w / 2, y - h / 2]; };
    // the gun or device at this mount today: another one may have been fitted at a shipyard
    const DEVICE = ['Fabricator', 'Deconstructor', 'OxygenGenerator'];      // the shipyard puts any of these where another one was (swapdevice)
    function mount(S, sc, xy, kind) { const D = deckAt(S, sc), kinds = DEVICE.includes(kind) ? DEVICE : [kind], near = D && kind ? D.items().filter(e => kinds.some(k => els(e, k).length) || /hardpoint$/.test(id(e))).map(e => [Math.hypot(mid(e)[0] - xy[0], mid(e)[1] - xy[1]), e]).sort((a, b) => a[0] - b[0])[0] : null; return near && near[0] < 260 ? near[1] : null; }
    const offer = (e, l) => { const old = words(e, 'availableswaps'); set(e, 'availableswaps', old.concat(l.filter((x, i) => !old.includes(x) && l.indexOf(x) === i)).join(',')); };      // to be fitted there for free
    function elsewhere(S, s, l) { if (S.P.steps.some(x => x.o === 'loan' && x.bought && x.to === s.sc[0])) { return; } const r = /\|(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/.exec(s.at || ''); regain(S, r && mount(S, s.sc, [+r[1] + r[3] / 2, r[2] - r[4] / 2], s.k || (S.P.v < 2 ? 'Turret' : null)), l); }
    // g: the mount, null if there is none. Each gun is named once per mount, also if it was in stock there and ordered as well
    function regain(S, g, l) { const told = (g && S.told.get(g)) || new Set(); if (g) { offer(g, l); S.told.set(g, told); } for (const x of l) { if (!told.has(x)) { told.add(x); S.R.lost.push({ id: x, how: g ? 'shipyard' : 'part' }); } } }
    const peer = (e, c, s) => { const r = c ? null : (T.rows || {})[id(e)], k = i => { let j = 0; while (j < r.length && i >= r[j]) { i -= r[j++]; } return j; }; return i => !r || k(i) === k(s); };      // battery or flashlight slots, those for toolboxes: is slot i of the same kind as s?
    // a free slot in a container: its old one if possible, any other if not. own: what came out of the same slot and is back already, a stack shares its slot again
    function room(l, s, own, like) { if (s < l.length && (!l[s].length || l[s].every(x => own.has(x)))) { return s; } const i = l.findIndex(x => x.length && x.every(y => own.has(y))); return i >= 0 ? i : l.findIndex((x, j) => !x.length && like(j)); }
    const pileOf = (S, key) => S.own.get(key) || S.own.set(key, new Set()).get(key);
    const nameKey = (sc, n) => sc.join('/') + '/' + n;
    // May this wire be plugged in again? Yes if as many of its ends are plugged in as when the DLC was switched off, and it is not in a box. The crew may have used it for something else.
    // e: older parcels have that number in the step, one if it is missing
    function hangs(S, D, w, e) { const n = D.wired(w) ? D.ends.get(get(w, 'ID')).length : 0; return !D.in(w) && n < 2 && (S.P.v < 2 ? n === (e === undefined ? 1 : e) : n - (S.ours.get(w) || 0) === (S.P.ends[marksOf(w).find(x => !isOwn(x))] || 0)); }
    const plugIn = (S, D, c, l, w) => { D.plug(c, l, get(w, 'ID')); S.ours.set(w, (S.ours.get(w) || 0) + 1); };
    const socket = (e, d, n) => els(e, 'ConnectionPanel').flatMap(k => els(k, d)).find(k => get(k, 'name') === n);

    // One entry per kind of step. S.fresh: nobody touched the save in between, everything goes back exactly as it was.
    // Otherwise no old part number is trusted: things are found by their label or by kind and place.
    const BACK = {
        packs(S, s, R, P) {
            if (raw(S.root, 'selectedcontentpackagenames') === s.w) { setRaw(S.root, 'selectedcontentpackagenames', s.v); return; }
            // behind whatever still stands there of what it stood behind
            const l = packs(S), old = splitPacks(dec(s.v)); if (!l.some(isPack)) { for (const [i, p] of Array.isArray(P.pack[0]) ? P.pack : [P.pack]) { let k = -1; for (let j = i - 1; j >= 0 && k < 0; j--) { k = l.indexOf(old[j]); } l.splice(!old.some((x, j) => j > i && !isPack(x) && l.includes(x)) ? l.length : k < 0 ? Math.min(i, l.length) : k + 1, 0, p); } set(S.root, 'selectedcontentpackagenames', l.join('|')); }
        },
        attr(S, s) { undo(S, s); }, names(S, s) { undo(S, s); }, el(S, s) { undo(S, s); },
        place(S, s, R) { placeBack(S, s, R); }, data(S, s, R) { dataBack(S, s, R); },
        // people
        pel(S, s, R) {
            const w = person(S, s.who), x = one(s.x), none = () => { R.lost.push({ id: get(x, 'identifier') || get(x, 'id'), how: 'person', who: nameOf(w, s.who) }); }; if (!same1(w, s.who)) { none(); return; }
            if (s.z && !S.fresh && w.info) { const z = life(w.info); if (z[0] < s.z[0] || z[1] < s.z[1] - 0.01) { none(); return; } }      // they have died since, and the condition with their old body
            let b = child(w.box, s.c[0]); if (b && s.c[1] !== null) { b = els(b, 'LimbHealth').find(q => get(q, 'i') === s.c[1]); } if (!b) { none(); return; } if (!S.fresh && els(b, x.n).some(y => twin[s.d](y, x))) { return; }
            if (s.d === 'order' && !S.fresh) {      // it has to be about the same part, whatever number that has now, and nobody has given it again
                if (els(b, 'order').some(y => low(get(y, 'id')) === low(get(x, 'id')) && get(y, 'option') === get(x, 'option'))) { return; }
                const a = aim(S, x); if (a && s.t) { const f = MARK.test(s.t) ? where(S, s.t) : a.D && { D: a.D, e: a.D.spot(s.t) }; if (!f || !f.e || f.D !== a.D) { return; } set(a.e, a.n, get(f.e, 'ID')); } else if (a && !(a.t && S.home.has(get(S.root, 'submarine')))) { return; }
            }
            put(b, s, x);
        },
        pattr(S, s) { const w = person(S, s.who); if (same1(w, s.who) && w.info && !has(w.info, s.n)) { setRaw(w.info, s.n, s.v, s.i, s.q); } },
        job(S, s, R) { const w = person(S, s.who), j = same1(w, s.who) && w.info && child(w.info, 'job'); if (j && raw(j, 'identifier') === s.w) { setRaw(j, 'identifier', s.v); } else { R.lost.push({ id: dec(s.v), how: 'person', who: nameOf(w, s.who) }); } },
        npark(S, s, R) {
            if (s.a && !S.fresh) { S.drawn.push(s); return; }
            const x = one(s.x), w = person(S, s.who), key = s.who.k + '/' + (s.h ? s.h.m + '/' + s.h.c : '') + '/' + (s.s || '').split(',').pop(), lost = () => along(S, s.h, [x], undefined, R) || loose(S, x, s.h && s.h.m, key); let inv = null, box = null, like = null, whose = w;
            if (s.h) { const f = where(S, s.h.m); whose = f && f.who; if (f && f.D) { boardIn(S, f, s.h.c, parseInt(s.s, 10) || 0, x, key, R); return; } if (f) { inv = els(f.e, 'inventory')[s.h.c] || null; box = boxes(f.e)[s.h.c]; like = peer(f.e, s.h.c, slotOf(x)); } } else if (w) { inv = child(w.box, 'inventory'); }
            if (!inv) { lost(); return; }
            const busy = new Map(); for (const k of els(inv, 'Item')) { for (const i of (get(k, 'i') || '').split(',').map(Number)) { (busy.get(i) || busy.set(i, []).get(i)).push(k); } }
            const free = i => !(busy.get(i) || []).some(k => S.mine.get(k) !== key + '|' + id(x));      // a stack shares its slot
            const all = (s.s || '0').split(',').map(Number), pocket = s.h ? [] : all.filter(i => i > 7 && i < 18 && free(i)); if (!S.fresh && !all.every(free) && pocket.length) { set(x, 'i', pocket.join()); } else if (!S.fresh && !all.every(free)) { let i = -1; const cap = box ? slots(box).length : 0; for (const [j, l] of busy) { if (j < cap && i < 0 && l.every(k => S.mine.get(k) === key + '|' + id(x))) { i = j; } } for (let j = 0; j < cap && i < 0; j++) { if (!busy.has(j) && like(j)) { i = j; } } if (i < 0) { lost(); return; } set(x, 'i', i); }
            put(inv, s, x); whose.tags = null; S.mine.set(x, key + '|' + id(x)); R.back++;
        },
        // on board
        iattr(S, s) {
            // an order is for the very gun it was given for. Has the crew changed that one, its label is gone, also if it is the same kind again: then the DLC gun is offered there, and nobody orders only its loader
            const order = s.n === 'pendingswap', f = order ? where(S, s.m) : target(S, s), e = f && f.e; if (order && (!e || (s.y && id(e) !== s.y))) { if (!S.fresh) { elsewhere(S, s, [dec(s.v)]); } return; } if (!e || (s.y && id(e) !== s.y)) { return; }
            const c = s.c ? els(e, s.c[0])[s.c[1]] : e; if (c && !has(c, s.n)) { setRaw(c, s.n, s.v, s.i, s.q); }
        },
        swaps(S, s) { const f = target(S, s), e = f && f.e; if (!e) { elsewhere(S, s, s.g); return; } const now = raw(e, s.n); if (now === undefined ? s.w === null : now === s.w) { setRaw(e, s.n, s.v, s.i, s.q); return; } offer(e, s.g); },
        stand(S, s, R) {
            let f = where(S, s.m); const was = get(one(s.v), 'ID'); if (f && !S.fresh && !sameKind(id(one(s.w)), id(f.e)) && (!f.D || portable(f.e) || sellable(one(s.v), T.stand[s.t] || {}))) { f = twinOf(S, s.m, id(one(s.w))); }      // the label is on something else. Only what is fixed may have another name by now: the game itself makes a loose vent out of a vent
            if (!f && !S.fresh && !S.old) { f = blinded(S, s); if (f) { S.gone.add(f.e); s = Object.assign({}, s, { w: xml(f.e), other: true }); } }
            if (!f && !S.fresh && !S.old && borrowed(S, one(s.v))) { return; }      // has left already (giveBack), or is used up: it was never theirs, so none of theirs takes its place and the report has nothing to name
            if (!f && !S.fresh && !S.old && S.sold === 'stay') { f = another(S, s, R); if (f) { s = Object.assign({}, s, { w: f.w, other: true }); } }
            if (f) {
                if (f.D && !S.fresh) { spill(S, f.e, s, f.D); }
                const [n, more] = unstand(S, f.e, s, f.D || null); if (f.D) { f.D.swap(f.e, n); for (const x of more) { f.D.add(x); } } else { f.inv.k[f.inv.k.indexOf(f.e)] = n; f.who.tags = null; }
                S.turned.push(n); if (s.sc) { S.now.set(nameKey(s.sc, was), n); }
                if (s.pins && !S.fresh && f.D) { for (const q of s.pins) { const w = where(S, q.m), c = socket(n, q.d, q.n); if (w && w.D === f.D && c && hangs(S, f.D, w.e, q.e)) { plugIn(S, f.D, c, one(q.x), w.e); } } }      // sockets the stand-in did not have
                R.stands++; return;
            }
            const x = parked(s, true), t = T.stand[s.t] || {}, kind = mainPart(x); unmark(x); plain(x);
            if (t.swap && s.sc && !S.old) {      // the crew had it replaced at a shipyard: the DLC part is theirs and can be fitted again for free, and so can what was in stock there
                const g = mount(S, s.sc, mid(x), kind); if (g && !words(x, 'availableswaps').some(y => low(y) === low(t.to))) { const now = words(g, 'availableswaps'), l = now.filter(y => low(y) !== low(t.to)); if (l.length < now.length) { if (l.length) { set(g, 'availableswaps', l.join(',')); } else { drop(g, 'availableswaps'); } } }      // the one that only stood in was never paid for
                if (g) { const l = words(x, 'availableswaps').concat(words(x, 'pendingswap')).filter(y => IS.item.has(low(y)) && low(y) !== s.t); regain(S, g, [s.t, ...l]); return; }
                if (!kind) { R.lost.push({ id: s.t, how: 'part' }); return; }      // loaders and periscopes come with their gun
            }
            if (S.sold === 'stay' && !S.old && sellable(x, t)) { R.lost.push({ id: s.t, how: 'sold' }); S.gave.set(s.m, s.t); for (const v of els(x, 'inventory')) { for (const k of els(v, 'Item')) { loose(S, k, s.m, s.m); } } return; }
            const D = s.sc && !t.worn ? deckAt(S, s.sc) : null;
            if (D && !portable(x)) { set(x, 'ID', D.ship.numbers().free(get(x, 'ID'))); eachRef(x, () => null); D.add(x); S.now.set(nameKey(s.sc, was), x); R.back++; return; }
            if (s.sc) { S.now.set(nameKey(s.sc, was), x); } S.came.set(s.m, x); S.homeless.push({ l: [x], nested: !s.sc, key: s.m });
        },
        park(S, s, R) {
            const D0 = deckAt(S, s.sc), list = s.g.map(r => one(r.x)), back = s.back.slice().reverse();
            if (S.fresh) {
                const h = s.h && where(S, s.h.m).e; s.g.map((r, i) => [r, list[i]]).reverse().forEach(([r, x]) => D0.put(r, x)); if (h) { D0.lay(h, s.h.c, s.h.s, list[0], s.h.p); }
                for (const b of back) { setRaw(target(S, Object.assign({ sc: s.sc }, b)).e, b.n || 'linkedto', b.v, b.i, b.q); } if (IS.item.has(s.t)) { R.back++; } return;      // a wire that went along doesn't count
            }
            const known = () => s.g.forEach((r, i) => S.now.set(nameKey(s.sc, r.id), list[i])), key = JSON.stringify([s.sc, s.h && [s.h.m, s.h.c, s.h.s]]), lost = () => { known(); if (borrowed(S, list[0])) { return; } if (s.h && along(S, s.h, list, s.h.s, R)) { return; } if (s.h && S.gave.has(s.h.m)) { loose(S, nest(list), s.h.m, key); } else { S.homeless.push({ l: list, key }); } }; let f = null, slot = -1;
            if (s.h) {
                f = where(S, s.h.m); if (!f && D0) { const e = D0.spot(s.h.at); if (e && !portable(e) && !marksOf(e).length) { f = { e, D: D0 }; } }      // a built-in container that has lost its label
                if (!f) { lost(); return; } if (!f.D) { known(); nestedIn(S, f, s, list, key, R); return; }
                const b = boxes(f.e)[s.h.c]; slot = b ? room(slots(b), s.h.s, pileOf(S, key), peer(f.e, s.h.c, s.h.s)) : -1; if (slot < 0) { lost(); return; }
            }
            const D = f ? f.D : D0; if (!D) { lost(); return; } const map = new Map(), wires = new Map(), numbers = D.ship.numbers();
            for (const [k, v] of Object.entries(s.ext)) { const w = MARK.test(v) ? where(S, v) : D.spot(v) && { e: D.spot(v), D }; if (!w || !w.D || w.D.ship !== D.ship) { continue; } if (els(w.e, 'Wire').length && w.D === D) { wires.set(k, w.e); } if (!els(w.e, 'Wire').length || (w.D === D && hangs(S, D, w.e, s.e && s.e[k]))) { map.set(k, get(w.e, 'ID')); } }      // a wire that has been used for something else meanwhile stays there
            known(); s.g.forEach(r => map.set(r.id, numbers.free(r.id)));
            for (const x of list) {
                plain(x); for (const c of els(x, 'ConnectionPanel').flatMap(p => els(p))) { for (const l of els(c, 'link')) { const w = wires.get(get(l, 'w')); if (w) { pull(c, l); if (map.has(get(l, 'w'))) { (x.todo = x.todo || []).push([c, l, w]); } } } }
                eachRef(x, y => map.has(y) ? map.get(y) : null); set(x, 'ID', map.get(get(x, 'ID')));
            }
            for (const x of list.slice().reverse()) { D.add(x); } for (const x of list) { for (const [c, l, w] of x.todo || []) { plugIn(S, D, c, l, w); } delete x.todo; }
            for (const b of s.dw || []) { const t = target(S, Object.assign({ sc: s.sc }, b)), p = t && t.D === D && child(t.e, 'ConnectionPanel'), n = map.get(s.g[0].id); if (p && !words(p, 'disconnectedwires').includes(n)) { set(p, 'disconnectedwires', words(p, 'disconnectedwires').concat(n).join(',')); } }      // its other end hung there loose (ConnectionPanel.DisconnectedWires)
            if (s.h) { D.lay(f.e, s.h.c, slot, list[0], slot === s.h.s ? s.h.p : undefined); pileOf(S, key).add(get(list[0], 'ID')); }
            for (const b of back) {      // whatever pointed at it points at it again
                const t = target(S, Object.assign({ sc: s.sc }, b)), n = b.n || 'linkedto'; if (!t || !t.D || t.D.ship !== D.ship) { continue; } const old = dec(b.v).split(',').map(y => y.trim()), l = words(t.e, n), more = s.g.filter(r => old.includes(r.id)).map(r => map.get(r.id)).filter(y => !l.includes(y));
                if (more.length && (LINKS.includes(n) || !l.length)) { set(t.e, n, l.concat(more).join(',')); }
            }
            if (IS.item.has(s.t)) { R.back++; }
        },
        moved(S, s) {      // ordinary things out of the switch's crate and back into their DLC container
            const D = deckAt(S, s.sc); if (S.fresh) { for (const m of s.l) { const e = D.tag.get(m.m); D.take(e); setRaw(e, 'rect', m.r); } for (const m of s.crates) { D.pull(D.tag.get(m)); } return; }
            for (const m of s.l) { S.late.push({ m: m.m, still: untouched(S, s, m.m), crates: s.crates, c: m.from.c, s: m.from.s, key: [nameKey(s.sc, m.from.id), m.from.c, m.from.s].join('/'), to: () => { const e = S.now.get(nameKey(s.sc, m.from.id)); return e ? locate(S, e) : null; } }); }
        },
        over(S, s) {      // the same for what was in the pockets of clothes and false limbs that somebody carries
            const D = deckAt(S, s.sc); if (S.fresh) { for (const m of s.l.map(x => x.m).concat(s.crates)) { const e = D.tag.get(m); if (e) { for (const x of D.inside(e)) { D.pull(x); } } } return; }
            for (const m of s.l) { S.late.push({ m: m.m, still: untouched(S, s, m.m), crates: s.crates, c: m.c, s: m.s, key: [m.h, m.c, m.s].join('/'), to: () => { const f = again(S, m.h); return f && isDlc(f.e) ? f : null; } }); }
        },
        sub(S, s, R, P, astray) {
            const own = child(S.root, 'ownedsubmarines'), was = s.n.replace(/\.sub$/i, ''), n = freeName(S, was), doc = parse(s.x); if (n !== was) { set(doc.root, 'name', n); }
            S.subs.set(n, doc); if (!S.fresh) { astray.set(n, danglers(shipOf(S, n))); } S.files.splice(Math.min(s.i, S.files.length), 0, { name: n === was ? s.n : n + '.sub', data: new Uint8Array(0) }); if (s.e && own) { set(put(own, s.e), 'name', n); } R.subs.push(Object.assign({ name: n, how: 'back' }, n === was ? {} : { was }));
        },
        // the crew's own DLC submarine takes over from the borrowed one again
        loan(S, s, R, P, astray) {
            const big = parse(s.x), small = shipOf(S, s.to), own = child(S.root, 'ownedsubmarines'), name = freeName(S, s.from), info = { name, how: 'back', to: s.to, moved: 0, crates: 0 }; if (name !== s.from) { set(big.root, 'name', name); info.was = s.from; }
            if (small) {
                const root = small.doc.root; if (s.s === undefined) { drop(root, 'initialsuppliesspawned'); } else { setRaw(root, 'initialsuppliesspawned', s.s); }
                if (S.fresh) { const ours = new Set([...s.l.map(r => r.m), ...s.crates]); for (const D of small.decks) { for (const e of D.items().filter(x => marksOf(x).some(m => ours.has(m)))) { if (D.by.get(get(e, 'ID')) === e) { for (const x of D.inside(e)) { D.pull(x); } } } } }
            }
            if (get(S.root, 'submarine') === s.to && !S.fresh) { for (const w of S.crew) { for (const x of els(w.box, 'orders')) { for (const o of els(x, 'order')) { if (aim(S, o)) { pull(x, o); } } } } }      // orders about a part of the borrowed one mean nothing on their own
            if (s.bought && get(S.root, 'submarine') === s.to && !S.fresh) { let n = 0; for (const a of PAID) { if (low(get(S.camp, a)) === 'true') { set(S.camp, a, 'false'); n++; } } if (n) { R.lost.push({ id: 'paid repairs', how: 'borrowed' }); } } if (S.back0) { info.returned = S.back0; }      // for the borrowed one, which leaves
            const leave = () => { if (!s.bought) { return; } if (small) { for (const D of small.decks) { for (const e of D.items()) { const l = marksOf(e); if (!l.length || l.some(isOwn)) { S.gone.add(e); } } } } dropSub(S, s.to); const e = own && els(own, 'sub').find(x => get(x, 'name') === s.to); if (e) { pull(own, e); } };
            S.subs.set(name, big); S.files.splice(Math.min(Math.max(s.f, 0), S.files.length), 0, { name: name + '.sub', data: new Uint8Array(0) });
            if (!S.fresh) { const ship = shipOf(S, name); for (const D of ship.decks) { for (const e of D.items()) { S.shut.add(e); } } astray.set(name, danglers(ship)); homeward(S, P, s, ship, small, info); const n = (s.fit || 0) - fitted(small ? small.decks : []) - S.back1; if (n > 0) { info.stripped = n; } } leave();
            if (own && s.e) { const e = put(own, s.e); if (name !== s.from) { set(e, 'name', name); } } if (get(S.root, 'submarine') === s.to) { if (name === s.from) { setRaw(S.root, 'submarine', s.a); } else { set(S.root, 'submarine', name); } }
            info.current = get(S.root, 'submarine') === name; S.home.add(name); R.subs.push(info);
        },
    };
    // The shop sells by kind: which one of several equal things goes is up to the game, not to the player (CargoManager.SellItems takes the first of that kind). So if a stand-in is gone but the crew has another
    // one of its kind that the shop could have taken just as well, that one turns back into the DLC thing. The number of things is right either way: nobody gains and nobody loses. The report names it (traded)
    // Takes somebody a gun out at a shipyard, the game puts a blank periscope in place of the one it is wired to, without our label (SwappableItem.ConnectedItemsToSwap, Submarine.SaveToXElement). It leaves the DLC's gunnery station alone, so that one takes its place again
    const isStation = t => (T.stand[t] || {}).to === 'periscope';
    function blinded(S, s) {
        const D = isStation(s.t) && s.sc && deckAt(S, s.sc); if (!D) { return null; } const c = mid(one(s.w)), l = D.items().filter(e => /periscope$/.test(id(e)) && !canPick(e) && !marksOf(e).length).map(e => [Math.hypot(mid(e)[0] - c[0], mid(e)[1] - c[1]), e]).sort((a, b) => a[0] - b[0])[0]; return l && l[0] < 60 ? { e: l[1], D } : null;
    }
    const HANDY = e => (get(e, 'i') || '').split(',').every(i => i !== '' && +i >= 5 && +i <= 17);      // hands, bag and pockets (Human.xml, Slots). The shop doesn't take what somebody wears
    function another(S, s, R) {
        const n = one(s.w), kind = id(n), lent = S.P.steps.some(x => x.o === 'loan' && x.bought), same = e => id(e) === kind && !S.shut.has(e) && S.here.has(e) && !marksOf(e).some(m => S.stands.has(m) || (lent && isOwn(m)));      // lent: only what came with a file is not theirs
        if (!sellable(one(s.v), T.stand[s.t] || {})) { return null; } let f = null;
        for (const D of new Set([inUse(S), shipOf(S, S.sailed), s.sc && shipOf(S, s.sc[0])].filter(x => x).flatMap(x => x.decks))) { const e = f ? null : D.items().find(x => same(x) && !D.stuck(x)); if (e) { f = { e, D }; } }
        for (const w of S.crew) { if (f || w.bot || w.key[0] !== 'p') { continue; } for (const v of els(w.box, 'inventory')) { for (const k of els(v, 'Item')) { if (f || !HANDY(k)) { continue; } f = same(k) ? { e: k, inv: v, who: w } : els(k, 'inventory').map(x => seek(x, same)).find(x => x) || null; if (f) { f.who = w; } } } }
        if (!f) { return null; }
        // compared with itself (w), so nothing of it counts but its place, its wear and what is in it. The DLC thing keeps its own quality
        const w = clone(f.e); for (const a of ['rect', 'conditionpercentage']) { if (has(n, a)) { setRaw(w, a, raw(n, a)); } else { drop(w, a); } } els(w, 'Holdable').forEach((h, i) => { const q = els(n, 'Holdable')[i]; if (q && has(q, 'Attached')) { set(h, 'Attached', get(q, 'Attached')); } }); addMarks(f.e, [s.m]); if (f.D) { f.D.note(f.e); } else { f.who.tags = null; } S.gone.add(f.e);
        R.traded.push({ id: s.t, as: kind }); f.w = xml(w); return f;
    }
    // is an ordinary thing still where the switch has put it, in its crate (s) or, if it doesn't fit into one, beside it?
    function untouched(S, s, m) { const a = where(S, m); if (!a || !a.D) { return false; } const h = a.D.in(a.e); return h ? marksOf(h.e).some(x => s.crates.includes(x)) : a.D === deckAt(S, s.sc) && besideCrate(a.D, a.e, S.P.v < 3); }      // before 1.2 whole stacks went into one slot of a crate, and the game has thrown out what was too much
    function freeName(S, n) { let r = n; for (let i = 2; S.subs.has(r) || fileOf(S, r) >= 0; i++) { r = n + ' ' + i; } return r; }

    // What came with a submarine from a file leaves with it, also out of pockets, bags and the crew's other submarines. Otherwise every switch would give them what was in the file. What they have put into such a thing themselves stays theirs. What is wired up with something of theirs on another submarine by now stays there.
    // Up to 1.2 the crew kept what they had with them, and a save from there still does. Returns how many things that were
    const lent = e => marksOf(e).some(isOwn), borrowed = (S, e) => lent(e) && S.P.steps.some(x => x.o === 'loan' && x.bought);
    function giveBack(S, s) {
        const small = shipOf(S, s.to), kept = [], to = inUse(S), root = to.decks[0]; let n = 0;
        const comb = v => { for (const k of els(v, 'Item')) { if (lent(k)) { pull(v, k); leave(k); } else { els(k, 'inventory').forEach(comb); } } };
        const leave = e => { S.gone.add(e); n++; if (loosens(e)) { S.back1++; } for (const v of els(e, 'inventory')) { for (const k of els(v, 'Item')) { if (lent(k) || (!marksOf(k).length && built(e, k))) { leave(k); } else { pull(v, k); els(k, 'inventory').forEach(comb); kept.push(k); } } } };
        for (const w of S.crew) { els(w.box, 'inventory').forEach(comb); w.tags = null; }
        for (const k of kept) { for (const x of flat(k, to.numbers())) { moveTo(x, crateAt(root.el)); root.add(x); } S.freed.add(k); S.spill.push([root, [get(k, 'ID')]]); }      // on the borrowed one they go home with everything else (homeward)
        for (const D of decks(S)) {
            if (small && D.ship === small) { continue; } const go = new Set(D.items().filter(lent)), on = D.items().flatMap(e => plugs(e).map(l => [e, D.by.get(get(l, 'w'))]).filter(x => x[1])); for (let n0 = -1; n0 !== go.size;) { n0 = go.size; for (const [e, w] of on) { if (go.has(e) !== go.has(w)) { go.delete(e); go.delete(w); } } }
            for (const e of go) { for (const x of D.inside(e)) { if (!marksOf(x).length && D.in(x) && go.has(D.in(x).e) && built(D.in(x).e, x)) { go.add(x); } } } if (!go.size) { continue; }
            for (const e of D.items()) { const h = !go.has(e) && D.in(e); if (h && go.has(h.e)) { D.take(e); moveTo(e, crateAt(D.el)); S.spill.push([D, [get(e, 'ID')]]); } }
            const no = new Set([...go].map(e => get(e, 'ID'))); for (const e of go) { D.take(e); D.pull(e); S.gone.add(e); n++; if (loosens(e)) { S.back1++; } } for (const e of els(D.el)) { if (e.n !== 'LinkedSubmarine' && pointers(e).some(p => no.has(p[1]))) { D.forget(e); eachRef(e, y => no.has(y) ? null : y); D.note(e); } }
        } return n;
    }
    // Everything of the crew leaves the borrowed submarine and goes home. ship: their own one as it was parked. small: the borrowed one, missing if somebody has taken it out of the save
    function homeward(S, P, s, ship, small, info) {
        const numbers = ship.numbers(), nth = (no, i) => no + '/' + i, left = new Set((s.r || []).map(r => nth(r.no, r.id))), first = new Map(s.l.map(r => [r.m, r])), recs = new Map([...s.l, ...(s.w || [])].map(r => [r.m, r])), was = new Map(), away = new Set(), given = new Set();      // nth: a submarine that has never been played may use a number twice, once in itself and once in its shuttle
        for (const [m, r] of recs) { const D = ship.decks[r.no], e = D && D.by.get(r.id); if (e) { was.set(m, e); } }
        // what moved out is taken from where it is today, not from the old picture
        for (const r of s.l) { const e = was.get(r.m), D = ship.decks[r.no]; if (!e || (!small && !where(S, r.m))) { continue; } D.take(e); for (const x of D.inside(e, k => !left.has(nth(r.no, get(k, 'ID'))))) { away.add(nth(r.no, get(x, 'ID'))); D.pull(x); } }
        const there = P.steps.filter(x => (x.o === 'moved' || x.o === 'over') && x.sc[0] === s.to), late = new Set(there.flatMap(x => x.l.map(r => r.m))), made = new Set(s.crates.concat(...there.map(x => x.crates))), piles = new Map(), root = ship.decks[0], cargo = crateAt(root.el);
        for (const A of small ? small.decks : []) {
            if (s.bought && P.v > 3) { for (const e of A.items()) { const h = lent(e) && A.in(e); if (h && !lent(h.e)) { A.take(e); info.returned = (info.returned || 0) + (marksOf(h.e).some(m => made.has(m)) ? 0 : 1); } } }      // out of what goes home, see giveBack
            const crate = e => marksOf(e).some(m => made.has(m)), ours = e => marksOf(e).some(m => recs.has(m) || late.has(m)), theirs = e => { if (marksOf(e).length) { return marksOf(e).some(isOwn) && !marksOf(e).some(m => first.has(m) && S.stands.has(m)); } const h = A.in(e); return !!h && (T.always[id(h.e)] || []).includes(id(e)) && theirs(h.e); };      // or what the game itself puts into every such thing
            // Everything that is not part of the borrowed submarine leaves. If it stays with the crew, what they have fixed to it stays there too. all: it is known what it had with it, version 1.0 did not mark that.
            // With a label it is the crew's in any case, and what nobody can pick up is still where the switch has put it
            const goes = e => {
                if (theirs(e) || crate(e)) { return false; } if (S.freed.has(e)) { return true; } if (marksOf(e).some(m => first.has(m))) { return s.bought || !(attached(e) || A.wired(e) || A.up(e).some(keepsInside)); }
                if ((s.all && marksOf(e).length) || (ours(e) && (s.bought || !canPick(e)))) { return true; } return s.all ? (canPick(e) || !!A.in(e) || (fits(e) && !els(e, 'Door').length)) && !hidden(e) : !A.stuck(e);      // in a container or with the tag for a crate: a code mod may have a class of its own for things to carry
               
            };
            const leaves = new Map(A.items().map(e => [e, goes(e)])); if (s.all) { for (const [e, y] of leaves) { const o = !y && mountOf(e) && low(get(e, 'pendingswap')); if (o && o !== id(e) && !IS.item.has(o) && !/hardpoint$/.test(o)) { S.R.lost.push({ id: o, how: 'borrowed' }); } if (!y && !theirs(e) && !crate(e) && !A.up(e).some(h => leaves.get(h))) { S.R.lost.push({ id: id(e), how: 'borrowed' }); } } }      // a gun from the shipyard for example
            const had = new Set(A.by.keys());
            for (const e of A.items().filter(x => leaves.get(x) && !A.up(x).some(h => leaves.get(h)))) {
                const m = marksOf(e).find(x => first.has(x)), r = m && first.get(m), h = A.in(e), loose = A.wired(e), D = r && ship.decks[r.no];
                const num = no => x => { const q = recs.get(marksOf(x).find(y => recs.has(y))); if (!q || q.no !== no || !away.has(nth(no, q.id)) || given.has(nth(no, q.id))) { return null; } given.add(nth(no, q.id)); return q.id; };
                const pile = id(e) + '/' + (h ? h.c + '/' + h.s + '/' + get(h.e, 'ID') : get(e, 'ID')), box = D && r.h && D.by.get(r.h.id), b = box && boxes(box)[r.h.c], key = D && r.h && name3(r), slot = b ? room(slots(b), r.h.s, pileOf(S, key), peer(box, r.h.c, r.h.s)) : -1; info.moved++;
                if (D && (!r.h || slot >= 0) && was.has(m)) {      // back in its container, or to where it lay
                    const o = was.get(m); carry(A, D, e, rect(r.h ? box : o), num(r.no)); if (r.h) { D.lay(box, r.h.c, slot, e); pileOf(S, key).add(get(e, 'ID')); } else { setRaw(e, 'rect', raw(o, 'rect')); }
                } else { carry(A, root, e, cargo, num(-1)); if (late.has(marksOf(e).find(x => late.has(x)))) { S.strays.set(e, root); } else { (piles.get(pile) || piles.set(pile, []).get(pile)).push(e); } }
                for (const x of els(e)) { if (low(get(x, 'Attached')) === 'true') { set(x, 'Attached', 'False'); } } if (loose) { for (const w of els(e, 'Wire')) { drop(w, 'nodes'); } }      // taken off the wall, unplugged
            }
            for (const e of A.items()) { if (crate(e)) { clear(A, e); } }
            for (const p of A.items().flatMap(e => els(e, 'ConnectionPanel'))) { const l = words(p, 'disconnectedwires'), k = l.filter(y => !had.has(y.trim()) || A.by.has(y.trim())); if (k.length < l.length) { if (k.length) { set(p, 'disconnectedwires', k.join(',')); } else { drop(p, 'disconnectedwires'); } } }      // a wire that only hung loose there has gone home
        }
        info.crates = stow(root, [...piles.values()]).length;
        // links and wires as before, as far as the other end is there and free
        const all = new Set(ship.decks.flatMap(D => [...D.by.keys()]));
        for (const [m, o] of was) {
            const r = recs.get(m), D = ship.decks[r.no], e = given.has(nth(r.no, r.id)) && D.by.get(r.id); if (!e || e === o) { continue; } const l = words(o, 'linked').filter(y => all.has(y.trim())); if (l.length) { set(e, 'linked', l.join(',')); }
            els(o, 'ConnectionPanel').forEach((p, i) => { const q = els(e, 'ConnectionPanel')[i], n = bare(); if (!q) { return; } for (const c of els(p)) { const k = low(c.n) + ':' + get(c, 'name'), d = els(q, c.n).filter(x => get(x, 'name') === get(c, 'name'))[n[k] = n[k] === undefined ? 0 : n[k] + 1]; if (!d) { continue; } for (const x of els(c, 'link')) { const w = D.by.get(get(x, 'w')); if (w && els(w, 'Wire').length && !D.in(w) && (D.ends.get(get(x, 'w')) || []).length < 2 && !els(d, 'link').some(y => get(y, 'w') === get(x, 'w'))) { D.plug(d, x, get(x, 'w')); } } } });
        }
        for (const D of ship.decks) { const gone = y => away.has(nth(D.no, y)) && !given.has(nth(D.no, y)); for (const e of els(D.el)) { if (e.n !== 'LinkedSubmarine' && pointers(e).some(p => gone(p[1]))) { D.forget(e); eachRef(e, y => gone(y) ? null : y); D.note(e); } } }      // whatever pointed at something that is gone
        for (const r of s.r || []) { const D = ship.decks[r.no], e = D && D.by.get(r.id); if (e && !D.in(e)) { S.rest.push({ e, m: r.m, c: r.c, s: r.s }); } }
    }
    const name3 = r => 'loan/' + r.no + '/' + r.h.id + '/' + r.h.c + '/' + r.h.s;
    // takes one of the switch's crates away if nothing is in it any more, also from a shelf
    const bare1 = e => boxes(e).every(b => slots(b).every(x => !x.length)) && els(e, 'inventory').every(v => !els(v, 'Item').length);
    function clear(D, e) { if (bare1(e)) { D.take(e); D.pull(e); } }

    // from a pocket into a container that is on board now
    function boardIn(S, f, c, s, x, key, R) {
        const box = boxes(f.e)[c], l = box && slots(box), own = pileOf(S, key), i = l ? room(l, s, own, peer(f.e, c, s)) : -1; if (i < 0) { S.homeless.push({ l: [x], nested: true, key }); return; }
        const all = flat(x, f.D.ship.numbers()); for (const y of all) { f.D.add(y); } f.D.lay(f.e, c, i, all[0]); own.add(get(all[0], 'ID')); R.back++;
    }
    // a free slot in a container that somebody carries, -1 if there is none
    function pouch(S, f, c, s, key) {
        const inv = els(f.e, 'inventory')[c], box = boxes(f.e)[c], taken = new Map(); if (!inv) { return -1; }
        for (const k of els(inv, 'Item')) { for (const i of (get(k, 'i') || '').split(',')) { (taken.get(Number(i)) || taken.set(Number(i), []).get(Number(i))).push(k); } }
        if (!(taken.get(s) || []).some(k => S.mine.get(k) !== key)) { return s; } const cap = box ? slots(box).length : 0; for (const [j, l] of taken) { if (j < cap && l.every(k => S.mine.get(k) === key)) { return j; } } const like = peer(f.e, c, s); for (let j = 0; j < cap; j++) { if (!taken.has(j) && like(j)) { return j; } } return -1;
    }
    // from the floor into a container that somebody carries now
    function nestedIn(S, f, s, list, key, R) {
        const x = nest(list), i = pouch(S, f, s.h.c, s.h.s, key); if (i < 0) { S.homeless.push({ l: [x], nested: true, key }); return; }
        plain(x); set(x, 'i', i); add(els(f.e, 'inventory')[s.h.c], x); f.who.tags = null; S.mine.set(x, key); R.back++;
    }
    // something that lies on board (a) goes into a container, on board or in a pocket (t)
    function layIn(S, a, t, c, s, key) {
        const box = boxes(t.e)[c]; if (!box) { return false; }
        if (t.D) {
            const i = room(slots(box), s, pileOf(S, key), peer(t.e, c, s)); if (i < 0) { return false; } if (t.D !== a.D) { carry(a.D, t.D, a.e, rect(t.e)); } else { a.D.take(a.e); moveTo(a.e, rect(t.e)); }
            t.D.lay(t.e, c, i, a.e); pileOf(S, key).add(get(a.e, 'ID')); return true;
        }
        const i = pouch(S, t, c, s, key); if (i < 0) { return false; } const list = a.D.inside(a.e); a.D.take(a.e); for (const x of list) { a.D.pull(x); } const x = nest(list); set(x, 'i', i); add(els(t.e, 'inventory')[c], x); t.who.tags = null; S.mine.set(x, key); return true;
    }
    // Ordinary things whose DLC container is back by now. They go in again if nobody has touched them, or if the submarine they were on has left. What the crew has taken along to another submarine stays there
    function late(S, R) {
        for (const r of S.rest) { const f = again(S, r.m), a = locate(S, r.e);
            if (a && a.D && !f && (T.always[S.gave.get(r.m)] || []).includes(id(r.e))) { for (const x of a.D.inside(r.e).slice(1).filter(x => a.D.in(x).e === r.e)) { a.D.take(x); moveTo(x, crateAt(a.D.el)); R.homeless.push(id(x)); } a.D.pull(r.e); continue; }      // built into something that is sold: gone with it, only what was in it is the crew's
            if (a && a.D && !(f && layIn(S, a, f, r.c, r.s, ['rest', r.m, r.c, r.s].join('/')))) { moveTo(r.e, crateAt(a.D.el)); R.homeless.push(id(r.e)); } }
        const crates = new Set();
        for (const r of S.late) {
            for (const m of r.crates) { crates.add(m); } const a = where(S, r.m), stray = !!a && S.strays.has(a.e); if (!a || !a.D || !(r.still || stray)) { continue; } const t = r.to(); if (t && (!t.D || t.D.ship === a.D.ship || stray) && layIn(S, a, t, r.c, r.s, S.turned.includes(a.e) ? r.key + '|' + id(a.e) : r.key)) { S.strays.delete(a.e); }
        }
        for (const D of new Set(S.strays.values())) { const n = stow(D, [...S.strays].filter(x => x[1] === D && D.by.get(get(x[0], 'ID')) === x[0]).map(x => [x[0]])).length, i = R.subs.find(x => x.how === 'back' && x.to); if (i) { i.crates += n; } } for (const m of crates) { const f = where(S, m); if (f && f.D) { clear(f.D, f.e); } }
        for (const m of new Set(S.P.steps.flatMap(s => s.crates || []))) { const f = where(S, m); if (f && f.inv && bare1(f.e)) { f.inv.k.splice(f.inv.k.indexOf(f.e), 1); f.who.tags = null; } }      // somebody carries one of the switch's crates about, empty
    }
    // The weapon of a DLC arm. Same arm, same side, hand free: in the hand as before. Otherwise into the arm, wherever that is now, and the game draws it from there. An arm that was sold has taken it along (loose)
    function drawn(S, s, R) {
        const a = s.a, x = one(s.x), f = where(S, a.m), w = person(S, s.who), at = (s.s || '').split(','), h = { m: a.m, c: 0 }; if (f && !isDlc(f.e)) { S.homeless.push({ l: [x], nested: true, key: a.m }); return; }
        if (f && !f.D && w && f.inv === child(w.box, 'inventory') && get(f.e, 'i') === a.i && !els(f.inv, 'Item').some(k => words(k, 'i').some(i => at.includes(i)))) { put(f.inv, s, x); f.who.tags = null; R.back++; return; }
        set(x, 'i', a.s); BACK.npark(S, { who: s.who, h, s: String(a.s), x: xml(x) }, R);
    }
    // A stand-in that lies on a stack of ordinary ones (buttons stack) is another kind of thing again by now. One slot holds one kind, the game throws the rest out when it loads (Inventory.CanBePut).
    // So it moves to a free slot of the same container, several of them together, and if there is none to where cargo is put down
    function apart(S) {
        for (const e of S.turned) {
            const a = locate(S, e); if (!a) { continue; } const h = a.D && a.D.in(e), at = words(e, 'i'), mates = a.D ? h ? slots(boxes(h.e)[h.c])[h.s].map(y => a.D.by.get(y)) : [] : els(a.inv, 'Item').filter(k => words(k, 'i').some(i => at.includes(i))); if (mates.every(k => !k || id(k) === id(e))) { continue; }
            if (a.D) {
                const own = pileOf(S, ['apart', a.D.sub, a.D.no, get(h.e, 'ID'), h.c, h.s, id(e)].join('/')); a.D.take(e); const i = room(slots(boxes(h.e)[h.c]), h.s, own, peer(h.e, h.c, h.s));
                if (i >= 0) { a.D.lay(h.e, h.c, i, e); own.add(get(e, 'ID')); } else { S.spill.push([a.D, [get(e, 'ID')]]); } continue;
            }
            const top = child(a.who.box, 'inventory'), holder = v => { for (const k of els(v, 'Item')) { const l = els(k, 'inventory'), c = l.indexOf(a.inv), r = c >= 0 ? [k, c] : l.map(holder).find(x => x); if (r) { return r; } } return null; }, b = a.inv === top ? null : holder(top), box = b && boxes(b[0])[b[1]], like = b ? peer(b[0], b[1], +at[0] || 0) : () => true;
            const free = b ? (box ? slots(box) : []).map((x, i) => i) : [8, 9, 10, 11, 12, 13, 14, 15, 16, 17], full = new Set(els(a.inv, 'Item').flatMap(k => words(k, 'i')).map(Number)), key = ['apart', a.who.key, inPockets(S).indexOf(b && b[0]), b ? b[1] : '', at.join(), id(e)].join('/'), own = pileOf(S, key), j = own.size ? [...own][0] : free.find(i => !full.has(i) && like(i));
            if (j !== undefined) { set(e, 'i', j); own.add(j); } else { pull(a.inv, e); S.homeless.push({ l: [e], nested: true, key }); } a.who.tags = null;
        }
    }
    // whatever has no place any more ends up in crates where cargo is delivered
    function crateBack(S, R) {
        for (const [f, v, key] of S.waits) { pull(f, v); for (const k of els(v, 'Item')) { S.homeless.push({ l: [k], nested: true, key: key + '/' + slotOf(k) }); } }
        const here = new Set(decks(S)); for (const D of new Set(S.spill.map(x => x[0]))) { if (!here.has(D)) { continue; } const l = S.spill.filter(x => x[0] === D).map(x => x[1].map(n => D.by.get(n)).filter(e => e && !D.in(e))).filter(p => p.length); R.homeless.push(...l.flat().map(id)); R.crates = (R.crates || 0) + stow(D, l).length; }      // what left with a borrowed submarine or came home from there is not in these crates
        if (!S.homeless.length) { return; } const D = inUse(S).decks[0], piles = new Map(), numbers = D.ship.numbers();
        for (const h of S.homeless) {
            let list = h.l; if (h.nested) { list = flat(h.l[0], numbers); } else { const m = new Map(list.map(x => [get(x, 'ID'), numbers.free()])); for (const x of list) { eachRef(x, y => m.has(y) ? m.get(y) : null); set(x, 'ID', m.get(get(x, 'ID'))); } }
            for (const x of list) { plain(x); moveTo(x, crateAt(D.el)); D.add(x); } const k = h.key + '|' + id(list[0]); (piles.get(k) || piles.set(k, []).get(k)).push(list[0]); R.homeless.push(id(list[0]));
        }
        R.crates = (R.crates || 0) + stow(D, [...piles.values()]).length;
    }

    // numbers that stand for parts which are not there. The game leaves those out, but none may come from the switch
    function danglers(ship) {
        const all = new Set(ship.decks.flatMap(D => [...D.by.keys()])), r = new Set();
        for (const D of ship.decks) { for (const e of els(D.el)) { for (const p of pointers(e)) { if (!all.has(p[1])) { r.add(p[1]); } } if (e.n === 'Item') { for (const b of boxes(e)) { for (const x of slots(b).flat()) { if (!D.by.has(x)) { r.add(x); } } } } } } return r;
    }
    // numbers unique, everything pointing at something, nothing in two places, no labels left. The submarine and its shuttles each count for themselves, that is how the game reads them (IdRemap)
    const seats = e => els(e, 'Controller').map(c => get(c, 'PermanentSaveId')).filter(x => x && x !== '0');      // what a creature notes about the seat or cage it is in (controllerid)
    // A monster whose cage is not on the crew's submarine now stays out, for the same reason: the game would set it down loose
    function caged(S, P, R) {
        const l = P.steps.filter(s => s.d === 'creature' && s.c); if (!l.length) { return; } const here = new Set(inUse(S).decks.flatMap(D => D.items()).flatMap(seats));
        for (const s of l) { const p = here.has(s.c) ? null : find(S, s.p), x = one(s.x), c = p && els(p).find(y => S.given.has(y) && twin.creature(x, y)); if (c) { pull(p, c); R.lost.push({ id: get(c, 'speciesname'), how: 'cage' }); } }
    }
    const things = S => decks(S).flatMap(D => D.items()).concat(inPockets(S));      // everything on board and in pockets
    function selfCheck(S, astray) {
        const bad = []; for (const n of S.subs.keys()) {
            const ship = new Ship(n, S.subs.get(n)), old = astray.get(n) || new Set(); for (const D of ship.decks) {
                const seen = new Set(), inside = new Set(); for (const e of els(D.el)) { const i = get(e, 'ID'); if (i !== undefined) { if (seen.has(i) && num(i) > 0) { bad.push(n + ': number ' + i + ' used twice'); } seen.add(i); } if (!S.fresh && marksOf(e).length) { bad.push(n + ': label left on ' + id(e)); } }
                for (const e of D.items()) { for (const x of boxes(e).flatMap(slots).flat()) { if (inside.has(x) && num(x) > 0) { bad.push(n + ': ' + x + ' is in two places'); } inside.add(x); } }
            }
            if (!S.fresh) { for (const x of danglers(ship)) { if (!old.has(x)) { bad.push(n + ': something points at ' + x + ', which is not there'); } } }
        }
        return bad;
    }

    // the self-test for the visitor's own file: switched off and straight back on it has to be the very same save. Returns what differs, normally nothing.
    async function prove(input, out) {
        const all = async d => { const r = new Map(); for (const f of await unpack(d.save)) { r.set(f.name, /\.sub$/i.test(f.name) ? await gunzip(f.data) : f.data); } r.set('characters', typeof d.chars === 'string' ? bytes(d.chars) : d.chars); return r; };
        const a = await all(input), b = await all(await on(out)), bad = []; if ([...a.keys()].join('/') !== [...b.keys()].join('/')) { bad.push('list of files'); }
        for (const [n, x] of a) { const y = b.get(n); if (!y || x.length !== y.length || x.some((v, i) => v !== y[i])) { bad.push(n); } } return bad;
    }
    async function inspect(input) { const S = await open(input), P = parcelEl(S) ? await readParcel(S) : null; return Object.assign(state(S), P ? { loan: P.steps.filter(s => s.o === 'loan').map(s => ({ from: s.from, to: s.to }))[0] || null } : {}); }

    // whatever goes wrong unexpectedly becomes a message for the visitor. why: the original, for the bug report
    const safe = f => async (...a) => { try { return await f(...a); } catch (e) { if (e instanceof Problem) { throw e; } throw new Problem('internal', 'There is something in this save that the tool can\'t handle. Nothing was changed. Please report it.', { why: String((e && e.stack) || e) }); } };
    const api = { off: safe(off), on: safe(on), prove: safe(prove), inspect: safe(inspect), Problem, _: { parse, xml, docText, unpack, pack, gzip, gunzip, text, bytes, open, get, els, child, scopes, slots, boxes, standIn, one, needsLoan } };
    return api;
});
