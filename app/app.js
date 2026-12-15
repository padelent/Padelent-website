/* Padelent app. Plain JavaScript, no build step. Talks to Supabase over its REST APIs. */
(function () {
  'use strict';

  var C = window.PADELENT_CONFIG || {};
  var SB = String(C.supabaseUrl || '').replace(/\/$/, '');
  var KEY = C.supabaseKey || '';
  var MAX_MB = C.maxVideoMB || 50;
  var $app = document.getElementById('app');

  /* ================================================================ utils */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(p) { p = Number(p) || 0; return '£' + (p % 100 ? (p / 100).toFixed(2) : String(p / 100)); }

  // ---------- Local prices ----------
  // Lessons are priced in pounds. Players abroad also see roughly what that is in their own money.
  var CURS = [['GBP','British pound'],['EUR','Euro'],['USD','US dollar'],['AED','UAE dirham'],['KWD','Kuwaiti dinar'],['QAR','Qatari riyal'],
    ['SAR','Saudi riyal'],['BHD','Bahraini dinar'],['OMR','Omani rial'],['THB','Thai baht'],['MYR','Malaysian ringgit'],['SGD','Singapore dollar'],
    ['IDR','Indonesian rupiah'],['PHP','Philippine peso'],['HKD','Hong Kong dollar'],['JPY','Japanese yen'],['INR','Indian rupee'],['AUD','Australian dollar'],
    ['NZD','New Zealand dollar'],['CAD','Canadian dollar'],['CHF','Swiss franc'],['SEK','Swedish krona'],['NOK','Norwegian krone'],['DKK','Danish krone'],
    ['PLN','Polish zloty'],['CZK','Czech koruna'],['TRY','Turkish lira'],['EGP','Egyptian pound'],['MAD','Moroccan dirham'],['ZAR','South African rand'],
    ['MXN','Mexican peso'],['ARS','Argentine peso'],['BRL','Brazilian real'],['CLP','Chilean peso']];
  var REGION_CUR = { GB: 'GBP', IM: 'GBP', JE: 'GBP', GG: 'GBP', GI: 'GBP', US: 'USD', AE: 'AED', KW: 'KWD', QA: 'QAR', SA: 'SAR', BH: 'BHD', OM: 'OMR',
    TH: 'THB', MY: 'MYR', SG: 'SGD', ID: 'IDR', PH: 'PHP', HK: 'HKD', JP: 'JPY', IN: 'INR', AU: 'AUD', NZ: 'NZD', CA: 'CAD', CH: 'CHF', LI: 'CHF',
    SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', TR: 'TRY', EG: 'EGP', MA: 'MAD', ZA: 'ZAR', MX: 'MXN', AR: 'ARS', BR: 'BRL', CL: 'CLP' };
  'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MC MT NL PT SI SK SM AD VA ME XK'.split(' ').forEach(function (r) { REGION_CUR[r] = 'EUR'; });
  var TZ_REGION = { 'Europe/London': 'GB', 'Europe/Guernsey': 'GG', 'Europe/Jersey': 'JE', 'Europe/Isle_of_Man': 'IM', 'Europe/Gibraltar': 'GI',
    'Europe/Dublin': 'IE', 'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Europe/Lisbon': 'PT', 'Atlantic/Madeira': 'PT', 'Atlantic/Azores': 'PT',
    'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Vienna': 'AT',
    'Europe/Luxembourg': 'LU', 'Europe/Monaco': 'MC', 'Europe/Malta': 'MT', 'Europe/Helsinki': 'FI', 'Europe/Athens': 'GR', 'Europe/Tallinn': 'EE',
    'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT', 'Europe/Bratislava': 'SK', 'Europe/Ljubljana': 'SI', 'Europe/Zagreb': 'HR', 'Asia/Nicosia': 'CY',
    'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Zurich': 'CH', 'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ',
    'Europe/Istanbul': 'TR', 'Asia/Dubai': 'AE', 'Asia/Kuwait': 'KW', 'Asia/Qatar': 'QA', 'Asia/Riyadh': 'SA', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM',
    'Asia/Bangkok': 'TH', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Kuching': 'MY', 'Asia/Singapore': 'SG', 'Asia/Jakarta': 'ID', 'Asia/Makassar': 'ID',
    'Asia/Manila': 'PH', 'Asia/Hong_Kong': 'HK', 'Asia/Tokyo': 'JP', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Africa/Cairo': 'EG',
    'Africa/Casablanca': 'MA', 'Africa/Johannesburg': 'ZA', 'Pacific/Auckland': 'NZ', 'America/Mexico_City': 'MX', 'America/Cancun': 'MX',
    'America/Monterrey': 'MX', 'America/Tijuana': 'MX', 'America/Sao_Paulo': 'BR', 'America/Santiago': 'CL', 'America/Toronto': 'CA',
    'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA', 'America/St_Johns': 'CA',
    'America/Regina': 'CA', 'Pacific/Honolulu': 'US' };
  function fxStore(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function guessCurrency() {
    var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    var r = TZ_REGION[tz];
    if (!r && /^Australia\//.test(tz)) r = 'AU';
    if (!r && /^America\/Argentina\//.test(tz)) r = 'AR';
    if (!r && /^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana|Kentucky)/.test(tz)) r = 'US';
    if (r && REGION_CUR[r]) return REGION_CUR[r];
    var langs = navigator.languages || [navigator.language || ''];
    for (var i = 0; i < langs.length; i++) { var m = /[-_]([A-Za-z]{2})\b/.exec(langs[i] || ''); if (m && REGION_CUR[m[1].toUpperCase()]) return REGION_CUR[m[1].toUpperCase()]; }
    return 'GBP';
  }
  function chosenCurrency() { var c = fxStore('pd_cur'); return c && c !== 'auto' ? c : guessCurrency(); }
  var fxRates = null;
  (function () { try { var j = JSON.parse(fxStore('pd_fx') || 'null'); if (j && j.rates) fxRates = j; } catch (e) {} })();
  function loadRates() {
    if (chosenCurrency() === 'GBP') return;
    if (fxRates && Date.now() - fxRates.t < 12 * 3600 * 1000) return;
    fetch('https://open.er-api.com/v6/latest/GBP').then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.rates) return;
      fxRates = { t: Date.now(), rates: j.rates }; fxStore('pd_fx', JSON.stringify(fxRates)); fillFx();
    }).catch(function () {});
  }
  function fxText(p) {
    var cur = chosenCurrency(), rate = fxRates && fxRates.rates && fxRates.rates[cur];
    p = Number(p) || 0;
    if (cur === 'GBP' || !rate || !p) return '';
    var v = p / 100 * rate;
    var d = v < 100 && /^(KWD|BHD|OMR)$/.test(cur) ? 1 : 0;  // it's a guide, so keep it round
    if (v >= 1000) v = Math.round(v / 10) * 10;
    var o = { style: 'currency', currency: cur, minimumFractionDigits: d, maximumFractionDigits: d };
    try { return '≈ ' + new Intl.NumberFormat(undefined, Object.assign({ currencyDisplay: 'narrowSymbol' }, o)).format(v); } catch (e) {}
    try { return '≈ ' + new Intl.NumberFormat(undefined, o).format(v); } catch (e) { return '≈ ' + cur + ' ' + v.toFixed(d); }
  }
  // A price in pounds, plus the local amount next to it (filled in once the exchange rate is known).
  function price(p) { return money(p) + '<span class="fx" data-fx="' + (Number(p) || 0) + '"></span>'; }
  function fillFx(root) {
    $$('[data-fx]', root).forEach(function (el) { var t = fxText(el.getAttribute('data-fx')); el.textContent = t ? ' ' + t : ''; });
  }
  function currencyPanel() {
    var saved = fxStore('pd_cur') || 'auto', g = guessCurrency();
    var name = function (c) { var x = CURS.filter(function (k) { return k[0] === c; })[0]; return x ? x[1] + ' (' + c + ')' : c; };
    return '<div class="panel" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><b>Show prices in</b>' +
      '<div class="muted small">Lessons are charged in pounds. We also show roughly what that is in your money. <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates by Exchange Rate API</a></div></div>' +
      '<select class="in" id="cur" style="max-width:260px"><option value="auto"' + (saved === 'auto' ? ' selected' : '') + '>Automatic: ' + esc(name(g)) + '</option>' +
      CURS.map(function (k) { return '<option value="' + k[0] + '"' + (saved === k[0] ? ' selected' : '') + '>' + esc(k[1] + ' (' + k[0] + ')') + '</option>'; }).join('') + '</select></div>';
  }
  function wireCurrency() {
    var sel = $('#cur'); if (!sel) return;
    sel.onchange = function () { fxStore('pd_cur', sel.value === 'auto' ? null : sel.value); loadRates(); fillFx(); toast('Prices will show in ' + chosenCurrency()); };
  }

  // The 3 numbers that matter most each week: new players, free-to-paid conversion, players on monthly plans.
  function growthPanel(g) {
    if (!g) return '';
    var diff = g.new_7d - g.new_prev_7d;
    var trend = diff > 0 ? '<span class="gup">▲ ' + diff + ' vs last week</span>' : diff < 0 ? '<span class="gdown">▼ ' + (-diff) + ' vs last week</span>' : '<span class="muted">same as last week</span>';
    var weeks = g.weeks || [], max = Math.max.apply(null, weeks.concat([1]));
    var bars = '<div class="gbars" title="New players per week, last 8 weeks">' + weeks.map(function (n) {
      return '<i style="height:' + Math.max(6, Math.round(n / max * 100)) + '%"></i>'; }).join('') + '</div>';
    var conv = g.trials ? Math.round(g.converted / g.trials * 100) + '%' : '–';
    return '<section class="section"><h2>Growth</h2><p class="muted small" style="margin:-6px 0 10px">The 3 numbers to grow every week.</p><div class="stats growth">' +
      '<div class="stat"><div class="muted small">New players this week</div><div class="v">' + g.new_7d + '</div><div class="small">' + trend + '</div>' + bars + '</div>' +
      '<div class="stat"><div class="muted small">Free → paid</div><div class="v">' + conv + '</div><div class="small muted">' +
        (g.trials ? g.converted + ' of ' + g.trials + ' free-lesson players went on to pay' : 'No free lessons yet') + '</div>' +
        '<div class="small muted" style="margin-top:4px">' + g.paying + ' paying player' + (g.paying == 1 ? '' : 's') + ' in total</div></div>' +
      '<div class="stat"><div class="muted small">On monthly plans</div><div class="v">' + g.on_plans + '</div><div class="small muted">' +
        money(g.plans_mrr_pence) + ' a month in plans' + (g.plans_new_7d ? ' · ' + g.plans_new_7d + ' new this week' : '') + '</div>' +
        (g.circle_members != null ? '<div class="small muted" style="margin-top:4px">' + g.circle_members + ' in Inner Circles · ' + money(g.circle_mrr_pence) + ' a month</div>' : '') +
        '<div class="small muted" style="margin-top:4px">Padelent keeps ' + money(Math.round(((g.plans_mrr_pence || 0) + (g.circle_mrr_pence || 0)) * 0.2)) + ' a month</div></div>' +
      '</div></section>';
  }
  function initials(n) {
    var w = String(n || '').trim().split(/\s+/).filter(Boolean);
    return (w.length ? w.slice(0, 2).map(function (x) { return x[0]; }).join('') : '?').toUpperCase();
  }
  function firstName(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var toastTimer;
  function toast(msg, bad) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = ''; }, bad ? 5000 : 3000);
  }
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function when(ts) {
    if (!ts) return '';
    var d = new Date(ts), now = new Date();
    var day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var diff = Math.floor((day0 - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    var hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (diff <= 0) return 'Today, ' + hm;
    if (diff === 1) return 'Yesterday, ' + hm;
    if (diff < 7) return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : '');
  }
  function shortDate(ts) { var d = new Date(ts); return d.getDate() + ' ' + MONTHS[d.getMonth()]; }

  var GRADS = [['#2E5A88', '#0E2238'], ['#3E6B4F', '#10261A'], ['#7A4A2A', '#2A170B'], ['#5B3E7A', '#1C1230'],
    ['#8A2E3B', '#2A0C12'], ['#2B6F73', '#0B2426'], ['#6E6A2A', '#22200A'], ['#2E4A88', '#0C1630']];
  function grad(id) {
    var h = 0, s = String(id || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    var g = GRADS[h % GRADS.length]; return 'linear-gradient(160deg,' + g[0] + ',' + g[1] + ')';
  }
  var SIDE = { drive: 'Drive (right)', reves: 'Revés (left)', both: 'Both sides' };
  var HAND = { right: 'Right-handed', left: 'Left-handed' };
  var SPECIALITIES = ['Beginners', 'Bandeja', 'Víbora', 'Smash', 'Lob', 'Off the glass', 'Net play', 'Serve & return',
    'Footwork', 'Tactics', 'Left-handed players', 'Juniors'];
  var WORK_ON = ['Bandeja', 'Víbora', 'Smash', 'Lob', 'Off the glass', 'Net play', 'Serve & return', 'Footwork', 'Tactics', 'Volleys', 'Chiquita'];
  var LEVELS = ['0.5', '1.0', '1.5', '2.0', '2.5', '3.0', '3.5', '4.0', '4.5', '5.0', '5.5', '6.0', '7.0'];
  var STAR_WORDS = ['', 'Poor', 'Not great', 'Good', 'Great', 'Excellent'];
  var REVIEW_TAGS = ['Clear explanation', 'Great drills', 'Really detailed', 'Spotted my problem', 'Friendly', 'Worth the price'];

  /* ================================================================ icons */
  var I = {
    logo: '<svg aria-hidden="true" width="28" height="28" viewBox="0 0 28 28" fill="none"><circle cx="14" cy="14" r="12" fill="#D7F23A"/><path d="M4 9c5 2 7 8 5 15M24 19c-5-2-7-8-5-15" stroke="#0A1420" stroke-width="1.8" stroke-linecap="round"/></svg>',
    star: function (on, size) { size = size || 16; return '<svg aria-hidden="true" width="' + size + '" height="' + size + '" viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6 6 20.9l1.3-6.7-5-4.7 6.8-.8z" fill="' + (on === false ? 'none' : '#D7F23A') + '" stroke="' + (on === false ? '#4A5A6B' : '#D7F23A') + '" stroke-width="1.4" stroke-linejoin="round"/></svg>'; },
    tick: '<svg aria-label="Verified coach" role="img" width="18" height="18" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#D7F23A"/><path d="M7 12.5l3.2 3.2L17 9" stroke="#0A1420" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12"><path d="M3 1.5v9l7.5-4.5z" fill="#0A1420"/></svg>',
    lock: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D7F23A" stroke-width="2.2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
    info: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFB547" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M12 8h.01M11 12h1v5h1"/></svg>',
    court: '<svg class="court-bg" aria-hidden="true" viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" fill="none"><path d="M110 60H290M110 60L-60 520M290 60L460 520M98 84H302M-40 470H440M200 84V470" stroke="#fff" stroke-width="2"/><path d="M55 190H345" stroke="#fff" stroke-width="5"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    lessons: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5" width="13" height="14" rx="2"/><path d="M16 10l5-3v10l-5-3"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/></svg>',
    money: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>'
  };

  /* ================================================================ Supabase */

  var session = store.get('padelent.session');
  var me = null;
  var state = { newCount: 0 };

  function saveSession(s) { session = s; if (s) store.set('padelent.session', s); else store.del('padelent.session'); }
  function fromAuth(d) {
    return { access_token: d.access_token, refresh_token: d.refresh_token,
      expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (Number(d.expires_in) || 3600), user: d.user || null };
  }
  function appUrl() { return location.origin + '/app/'; }

  function errMsg(d, status) {
    var m = d && typeof d === 'object' ? (d.message || d.msg || d.error_description || d.error) : (typeof d === 'string' ? d : '');
    m = String(m || '');
    if (/invalid login credentials/i.test(m)) return 'That email and password do not match.';
    if (/already registered|already been registered|already exists/i.test(m)) return 'There is already an account with that email. Try logging in.';
    if (/email not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox for our link.';
    if (/password should be at least/i.test(m)) return 'Your password needs at least 8 characters.';
    if (/rate limit|too many/i.test(m)) return 'Too many tries. Please wait a minute and try again.';
    if (/payload too large|maximum allowed size|exceeded the maximum/i.test(m)) return 'That file is too big. Keep videos under ' + MAX_MB + 'MB.';
    if (/mime type|invalid_mime/i.test(m)) return 'That file type is not supported. Use an MP4 or MOV video.';
    if (status === 401 || /jwt/i.test(m)) return 'Please log in again.';
    return m || 'Something went wrong. Please try again.';
  }

  function raw(method, path, body, useSession, headers) {
    var h = { apikey: KEY };
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (useSession && session) h.Authorization = 'Bearer ' + session.access_token;
    else if (KEY.indexOf('sb_') !== 0) h.Authorization = 'Bearer ' + KEY;
    if (headers) for (var k in headers) h[k] = headers[k];
    return fetch(SB + path, { method: method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined })
      .catch(function () { throw new Error('No connection. Check your signal and try again.'); })
      .then(function (r) {
        return r.text().then(function (t) {
          var d = null;
          if (t) { try { d = JSON.parse(t); } catch (e) { d = t; } }
          if (!r.ok) {
            if (r.status === 401 && useSession) { saveSession(null); me = null; }
            throw new Error(errMsg(d, r.status));
          }
          return d;
        });
      });
  }

  var refreshing = null;
  function fresh() {
    if (!session) return Promise.resolve();
    if (session.expires_at - 90 > Date.now() / 1000) return Promise.resolve();
    if (!refreshing) {
      refreshing = raw('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token }, false)
        .then(function (d) { saveSession(fromAuth(d)); })
        .catch(function () { saveSession(null); me = null; })
        .then(function () { refreshing = null; });
    }
    return refreshing;
  }
  function api(method, path, body) { return fresh().then(function () { return raw(method, path, body, true); }); }
  function rpc(fn, args) { return api('POST', '/rest/v1/rpc/' + fn, args || {}); }
  function rest(path) { return api('GET', '/rest/v1/' + path); }

  function encPath(p) { return p.split('/').map(encodeURIComponent).join('/'); }
  function publicUrl(path) { return SB + '/storage/v1/object/public/coach-media/' + encPath(path); }
  var VTYPES = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp' };
  function extOf(f) { var m = /\.([a-z0-9]+)$/i.exec(f.name || ''); return m ? m[1].toLowerCase() : ''; }
  function typeOf(f) { return f.type || VTYPES[extOf(f)] || 'video/mp4'; }
  function rand() { return Math.random().toString(36).slice(2, 10); }

  function upload(bucket, path, blob, type, onProgress) {
    return fresh().then(function () {
      return new Promise(function (resolve, reject) {
        if (!session) return reject(new Error('Please log in again.'));
        var x = new XMLHttpRequest();
        x.open('POST', SB + '/storage/v1/object/' + bucket + '/' + encPath(path));
        x.setRequestHeader('apikey', KEY);
        x.setRequestHeader('Authorization', 'Bearer ' + session.access_token);
        x.setRequestHeader('Content-Type', type);
        x.setRequestHeader('x-upsert', 'false');
        x.setRequestHeader('cache-control', '3600');
        if (x.upload && onProgress) x.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded / e.total); };
        x.onload = function () {
          if (x.status >= 200 && x.status < 300) { if (onProgress) onProgress(1); resolve(path); }
          else { var d; try { d = JSON.parse(x.responseText); } catch (e) { d = x.responseText; } reject(new Error(errMsg(d, x.status))); }
        };
        x.onerror = function () { reject(new Error('Upload failed. Check your connection and try again.')); };
        x.send(blob);
      });
    });
  }

  var signCache = {};
  function signedUrl(path, bucket) {
    bucket = bucket || 'lesson-videos';
    var key = bucket + ':' + path, c = signCache[key];
    if (c && c.exp > Date.now()) return Promise.resolve(c.url);
    return api('POST', '/storage/v1/object/sign/' + bucket + '/' + encPath(path), { expiresIn: 3600 }).then(function (d) {
      var u = d && (d.signedURL || d.signedUrl);
      if (!u) throw new Error('Not available.');
      if (u.indexOf('http') !== 0) u = SB + '/storage/v1' + (u.charAt(0) === '/' ? '' : '/') + u;
      signCache[key] = { url: u, exp: Date.now() + 50 * 60 * 1000 };
      return u;
    });
  }
  function hydrateAudio(root) {
    $$('audio[data-voice]', root).forEach(function (a) {
      signedUrl(a.getAttribute('data-voice'), 'voice-notes').then(function (u) { a.src = u; })
        .catch(function () { a.outerHTML = '<div class="file small muted">This voice note could not be loaded.</div>'; });
    });
  }

  /* Voice notes: hold-free recorder (tap to start, tap to stop), up to 2 minutes */
  var VOICE_MAX = 120;
  function voiceSupported() { return !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  function voiceMime() {
    var opts = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < opts.length; i++) { try { if (MediaRecorder.isTypeSupported(opts[i])) return opts[i]; } catch (e) {} }
    return '';
  }
  function voiceRecorder(box) {
    var st = { blob: null, rec: null, stream: null, timer: null, secs: 0, url: null };
    function fmt(n) { return Math.floor(n / 60) + ':' + ('0' + (n % 60)).slice(-2); }
    function idle() {
      if (st.url) { URL.revokeObjectURL(st.url); st.url = null; }
      st.blob = null;
      box.innerHTML = voiceSupported() ? '<button type="button" class="btn sm vbtn" data-v="rec">🎙️ Record a voice note</button>' : '';
      bind();
    }
    function recording() {
      box.innerHTML = '<div class="vlive"><span class="vdot"></span><b data-v="t">0:00</b><span class="muted small">Recording… up to 2 minutes</span><button type="button" class="btn sm acc" data-v="stop">Stop</button><button type="button" class="btn sm" data-v="cancel">Cancel</button></div>';
      bind();
    }
    function review() {
      st.url = URL.createObjectURL(st.blob);
      box.innerHTML = '<div class="vlive"><audio controls src="' + st.url + '"></audio><span class="muted small">' + fmt(st.secs) + '</span><button type="button" class="btn sm" data-v="del">Delete</button></div>';
      bind();
    }
    function stopAll() {
      clearInterval(st.timer);
      if (st.stream) st.stream.getTracks().forEach(function (t) { t.stop(); });
      st.stream = null;
    }
    function start() {
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        st.stream = stream; st.secs = 0;
        var mime = voiceMime(), chunks = [];
        var rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }) : new MediaRecorder(stream);
        st.rec = rec; rec.cancelled = false;
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          stopAll();
          if (rec.cancelled || !chunks.length) return idle();
          st.blob = new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] });
          review();
        };
        rec.start(1000);
        recording();
        st.timer = setInterval(function () {
          st.secs++;
          var t = $('[data-v=t]', box); if (t) t.textContent = fmt(st.secs);
          if (st.secs >= VOICE_MAX && rec.state === 'recording') rec.stop();
        }, 1000);
      }).catch(function () { toast('Allow microphone access to record a voice note.', true); idle(); });
    }
    function bind() {
      $$('[data-v]', box).forEach(function (b) {
        var a = b.getAttribute('data-v');
        if (a === 'rec') b.onclick = start;
        if (a === 'stop') b.onclick = function () { if (st.rec && st.rec.state === 'recording') st.rec.stop(); };
        if (a === 'cancel') b.onclick = function () { if (st.rec) { st.rec.cancelled = true; if (st.rec.state === 'recording') st.rec.stop(); else idle(); } };
        if (a === 'del') b.onclick = idle;
      });
    }
    idle();
    return {
      blob: function () { return st.blob; },
      busy: function () { return !!(st.rec && st.rec.state === 'recording'); },
      // Uploads the note (if any) and resolves to its storage path, or null.
      upload: function () {
        if (!st.blob) return Promise.resolve(null);
        var ext = /mp4|aac|m4a/.test(st.blob.type) ? 'm4a' : /ogg/.test(st.blob.type) ? 'ogg' : 'webm';
        var type = ext === 'm4a' ? 'audio/mp4' : st.blob.type || 'audio/webm';
        return upload('voice-notes', me.id + '/' + Date.now() + '-' + rand() + '.' + ext, st.blob, type);
      }
    };
  }
  function withAudio(o, audio, media) {
    if (audio) o.p_audio = audio;
    if (media) { o.p_media = media.path; o.p_media_type = media.kind; }
    return o;
  }
  /* Photo or video attached to a message: picked from the phone, photos made smaller, big videos shrunk. */
  function mediaPicker(box) {
    var st = { file: null, kind: null, url: null };
    function idle() {
      if (st.url) { URL.revokeObjectURL(st.url); st.url = null; }
      st.file = null; st.kind = null;
      box.innerHTML = '<button type="button" class="btn sm vbtn" data-m="pick">📷 Add a photo or video</button>' +
        '<input type="file" accept="image/*,video/*" hidden>';
      $('[data-m=pick]', box).onclick = function () { $('input', box).click(); };
      $('input', box).onchange = function (ev) {
        var f = ev.target.files[0]; if (!f) return;
        var kind = /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic)$/i.test(f.name || '') ? 'image' : 'video';
        if (kind === 'image' && f.size > 30 * 1048576) { toast('That photo is too big.', true); return idle(); }
        if (kind === 'video' && f.size > (canShrink() ? MAX_IN_MB : MAX_MB) * 1048576) { toast('That video is too big. Trim it to under 2 minutes, or film at 1080p instead of 4K.', true); return idle(); }
        if (kind === 'video') primeAudio();
        st.file = f; st.kind = kind; st.url = URL.createObjectURL(f);
        box.innerHTML = '<div class="vlive mprev">' + (kind === 'image' ? '<img src="' + st.url + '" alt="">' : '<video src="' + st.url + '#t=0.1" muted playsinline preload="metadata"></video>') +
          '<span class="muted small">' + (kind === 'image' ? 'Photo' : 'Video') + ' ready to send</span><button type="button" class="btn sm" data-m="del">Remove</button></div>';
        $('[data-m=del]', box).onclick = idle;
      };
    }
    idle();
    return {
      has: function () { return !!st.file; },
      kind: function () { return st.kind; },
      // Uploads the photo or video (if any) and resolves to { path, kind }, or null.
      upload: function (onStatus) {
        if (!st.file) return Promise.resolve(null);
        var f = st.file, kind = st.kind, base = me.id + '/' + Date.now() + '-' + rand();
        var prog = function (r) { onStatus('Uploading… ' + Math.round(r * 100) + '%'); };
        if (kind === 'image') {
          onStatus('Sending photo…');
          var p = /gif$/i.test(f.type) && f.size < 8 * 1048576 ? upload('chat-media', base + '.gif', f, 'image/gif', prog)
            : toJpeg(f, 1600).then(function (b) { return upload('chat-media', base + '.jpg', b, 'image/jpeg', prog); });
          return p.then(function (path) { return { path: path, kind: 'image' }; });
        }
        onStatus('Preparing video…');
        return prepareVideo(f, function (r) { onStatus('Shrinking video… ' + Math.round(r * 100) + '%'); })
          .then(function (v) { return upload('chat-media', base + '.' + v.ext, v.blob, v.type, prog); })
          .then(function (path) { return { path: path, kind: 'video' }; });
      }
    };
  }
  // Wires a text + voice + photo/video composer form to an RPC sender: send(body, audio, media).
  function wireComposer(form, send, done) {
    var box = $('.vrec', form), vr = box ? voiceRecorder(box) : null;
    var mbox = document.createElement('div'); mbox.className = 'vrec mpick';
    if (box) box.parentNode.insertBefore(mbox, box.nextSibling); else form.insertBefore(mbox, $('.err', form));
    var mp = mediaPicker(mbox);
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var body = (form.body.value || '').trim(), e = $('.err', form); e.hidden = true;
      if (vr && vr.busy()) { e.textContent = 'Stop the recording first.'; e.hidden = false; return; }
      if (!body && !(vr && vr.blob()) && !mp.has()) { e.textContent = 'Write a message, record a voice note or add a photo or video first.'; e.hidden = false; return; }
      var btn = $('button[type=submit]', form);
      if (btn.getAttribute('data-confirm') && !confirm(btn.getAttribute('data-confirm'))) return;
      primeAudio(); btn.disabled = true; var label = btn.textContent;
      var status = function (t) { btn.textContent = t; };
      status(vr && vr.blob() ? 'Sending voice note…' : 'Sending…');
      var audio = null;
      (vr ? vr.upload() : Promise.resolve(null))
        .then(function (a) { audio = a; return mp.upload(status); })
        .then(function (media) { status('Sending…'); return send(body, audio, media); }).then(done)
        .catch(function (err) { e.textContent = err.message; e.hidden = false; btn.disabled = false; btn.textContent = label; });
    };
  }
  // "Save video": on a phone this opens the share sheet, where "Save Video" puts it in the camera roll.
  // Elsewhere it downloads the file. The video is fetched on the first tap; if the phone then needs
  // a fresh tap before it will open the share sheet, the button says so.
  function addSave(v, url) {
    if (!v || !v.parentNode || v.getAttribute('data-save')) return;
    v.setAttribute('data-save', '1');
    var wrap = document.createElement('div');
    wrap.className = 'vsave-wrap';
    v.parentNode.insertBefore(wrap, v); wrap.appendChild(v);
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn sm vsave'; b.textContent = 'Save video';
    wrap.appendChild(b);
    var file = null;
    function share() {
      if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file] }).then(function () { b.textContent = 'Save video'; }, function (err) {
          if (err && err.name === 'NotAllowedError') { b.textContent = 'Tap again to save'; return; }
          b.textContent = 'Save video';   // they closed the share sheet
        });
      }
      var a = document.createElement('a'), u = URL.createObjectURL(file);
      a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
      b.textContent = 'Saved to downloads';
      return Promise.resolve();
    }
    b.onclick = function () {
      if (file) { share(); return; }
      b.disabled = true; b.textContent = 'Getting video…';
      fetch(url).then(function (r) { if (!r.ok) throw new Error('fetch'); return r.blob(); }).then(function (blob) {
        var type = blob.type && /^video\//.test(blob.type) ? blob.type : 'video/mp4';
        var name = (url.split('?')[0].split('/').pop() || 'padelent-video').replace(/[^\w.-]+/g, '-');
        if (!/\.(mp4|mov|webm|m4v)$/i.test(name)) name += type === 'video/quicktime' ? '.mov' : type === 'video/webm' ? '.webm' : '.mp4';
        file = new File([blob], name, { type: type });
        b.disabled = false;
        return share();
      }).catch(function () { b.disabled = false; b.textContent = 'Save video'; toast('The video could not be saved. Check your connection and try again.', true); });
    };
  }
  function hydrateMedia(root) {
    $$('[data-media]', root).forEach(function (el) {
      signedUrl(el.getAttribute('data-media'), 'chat-media').then(function (u) {
        if (el.tagName === 'VIDEO') { el.src = u + '#t=0.1'; addSave(el, u); return; }
        var img = $('img', el); if (img) img.src = u; el.href = u;
      }).catch(function () { el.outerHTML = '<div class="file small muted">This ' + (el.tagName === 'VIDEO' ? 'video' : 'photo') + ' could not be loaded.</div>'; });
    });
  }
  function hydrateVideos(root) {
    $$('video[data-path]', root).forEach(function (v) {
      signedUrl(v.getAttribute('data-path')).then(function (u) { v.src = u + '#t=0.1'; addSave(v, u); })
        .catch(function () { v.outerHTML = '<div class="file small muted">This video could not be loaded.</div>'; });
    });
  }

  function loadMe() {
    if (!session) { me = null; return Promise.resolve(null); }
    return rpc('my_profile').then(function (p) { me = p || null; if (!me) saveSession(null); return me; })
      .catch(function (e) { if (!session) me = null; throw e; });
  }
  function refreshNewCount() {
    if (!me || me.role !== 'coach') return Promise.resolve();
    return rpc('coach_feed').then(function (f) { state.newCount = (f || []).filter(function (l) { return l.status === 'new' || l.needs_coach; }).length; updateBadges(); }).catch(function () {});
  }
  function refreshInbox() {
    if (!me) return Promise.resolve();
    var p = me.is_admin ? rpc('admin_conversations').then(function (a) { return a ? a.unread : 0; }) : rpc('inbox_unread');
    return p.then(function (n) { state.inbox = Number(n) || 0; updateBadges(); }).catch(function () {});
  }
  function updateBadges() {
    $$('[data-inbox]').forEach(function (b) { b.textContent = state.inbox || ''; b.style.display = state.inbox ? '' : 'none'; });
    $$('[data-badge]').forEach(function (b) { b.textContent = state.newCount; b.style.display = state.newCount ? '' : 'none'; });
  }

  /* ================================================================ shell */

  var navToken = 0;
  function navItems() {
    if (!me) return [['#/home', 'Coaches', 'search', 'home']];
    var a = me.role === 'coach'
      ? [['#/lessons', 'Lessons', 'lessons', 'lessons', true], ['#/home', 'Coaches', 'search', 'home'], ['#/profile', 'My profile', 'user', 'profile'], ['#/earnings', 'Earnings', 'money', 'earnings']]
      : [['#/home', 'Home', 'home', 'home'], ['#/coaches', 'Coaches', 'search', 'coaches'], ['#/lessons', 'My lessons', 'lessons', 'lessons'], ['#/profile', 'Profile', 'user', 'profile']];
    if (me.is_admin) a.push(['#/admin', 'Admin', 'shield', 'admin']);
    return a;
  }
  function shell(active, inner, opts) {
    opts = opts || {};
    var items = navItems();
    var nav = items.map(function (n) {
      return '<a href="' + n[0] + '" class="' + (n[3] === active ? 'on' : '') + '">' + n[1] +
        (n[4] ? '<span class="count" data-badge style="display:none"></span>' : '') + '</a>';
    }).join('');
    var right = me
      ? '<a class="inbox-btn" href="' + (me.is_admin ? '#/admin/messages' : '#/inbox') + '" aria-label="Messages from Padelent">' +
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>' +
        '<span class="count" data-inbox style="display:none"></span></a>' +
        '<a class="avatar acc" href="#/profile" aria-label="My profile">' + esc(initials(me.full_name)) + '</a>'
      : '<a class="btn sm" href="#/login">Log in</a><a class="btn sm acc" href="#/signup">Sign up</a>';
    var tabs = me ? '<nav class="tabbar" aria-label="App">' + items.map(function (n) {
      return '<a href="' + n[0] + '" class="' + (n[3] === active ? 'on' : '') + '">' + I[n[2]] + '<span>' + n[1] + '</span>' +
        (n[4] ? '<span class="dot" data-badge style="display:none"></span>' : '') + '</a>';
    }).join('') + '</nav>' : '';
    return '<div class="shell"><div class="scroller" id="scroller"><header class="top"><div class="top-in">' +
      '<a class="logo" href="#/">' + I.logo + 'Padelent</a>' +
      (me ? '<span class="pill-tag">' + (me.role === 'coach' ? 'Coach' : 'Player') + '</span>' : '') +
      '<nav class="nav" aria-label="Main">' + nav + '</nav>' +
      '<div style="display:flex;gap:10px;align-items:center;' + (me ? '' : 'margin-left:auto') + '">' + right + '</div>' +
      '</div></header>' +
      '<main class="page' + (opts.narrow ? ' narrow' : '') + '" id="main">' + inner + '</main></div>' + tabs + '</div>';
  }
  function render(html) {
    document.body.classList.remove('kb'); $app.innerHTML = html;
    document.body.classList.toggle('appshell', !!$app.querySelector('.shell'));
    updateBadges(); wirePushPrompt(); fillFx(); window.scrollTo(0, 0);
  }
  // The page scrolls inside the app frame, not the whole window.
  function scroller() { return document.getElementById('scroller') || document.scrollingElement; }
  function loading(active) { render(shell(active, '<div class="boot" style="min-height:40vh"><span class="spinner"></span></div>')); }
  function failed(active, e) {
    render(shell(active, '<div class="empty"><h2>Something went wrong</h2><p class="muted">' + esc(e && e.message) +
      '</p><button class="btn acc" onclick="location.reload()">Try again</button></div>'));
  }
  function go(h) { if (location.hash === h) route(); else location.hash = h; }

  /* ================================================================ pieces */

  function photoBox(name, id, url, ratio, video) {
    return '<div class="ph" style="background:' + grad(id) + ';aspect-ratio:' + (ratio || '4 / 5') + '">' + I.court.replace('court-bg', 'court-bg" style="opacity:.18') +
      (url ? '<img src="' + esc(url) + '" alt="" loading="lazy">' : '<span class="ini">' + esc(initials(name)) + '</span>') +
      (video ? '<span class="badge">' + I.play + 'Intro video</span>' : '') + '</div>';
  }
  function ratingHtml(c) {
    return c.review_count > 0
      ? '<span class="star">' + I.star() + fmtRating(c.avg_rating) + ' <span class="muted">(' + c.review_count + ')</span></span>'
      : '<span class="muted" style="font-weight:700">New coach</span>';
  }
  function profileUrl(id) { return location.origin + '/app/#/coach/' + id; }
  function shareProfile(id, name) {
    var url = profileUrl(id);
    if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      navigator.share({ title: name + ' on Padelent', text: 'Book an online padel lesson with me on Padelent', url: url }).catch(function () {});
      return;
    }
    var done = function () { toast('Profile link copied. Paste it into your Instagram bio or stories.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy your profile link:', url); });
    else window.prompt('Copy your profile link:', url);
  }
  function copyLink(url, what) {
    var done = function () { toast((what || 'Link') + ' copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy this link:', url); });
    else window.prompt('Copy this link:', url);
  }
  function priceLabel(c) {
    if (c.offers_single) return price(c.price_pence) + '<span class="muted"> / lesson</span>';
    if (c.offers_free) return 'Free trial';
    if (c.offers_monthly && c.monthly_price_pence) return price(c.monthly_price_pence) + '<span class="muted"> / month</span>';
    return '';
  }
  function fmtRating(x) { var r = Math.round(Number(x) * 100) / 100; return r % 1 === 0 ? r.toFixed(1) : String(r); }
  function playLine(c) {
    return [SIDE[c.side] ? SIDE[c.side].replace(/ \(.*\)/, '') : '', HAND[c.hand] || ''].filter(Boolean).join(' · ');
  }
  function coachCard(c) {
    var where = [c.club, c.city].filter(Boolean).join(', ');
    return '<a class="ccard" href="#/coach/' + c.id + '">' + photoBox(c.full_name, c.id, c.photo_url, null, !!c.intro_video_url) +
      '<div style="display:flex;flex-direction:column;gap:3px;min-width:0">' +
      '<div class="cname"><span>' + esc(c.full_name) + '</span>' + I.tick + '</div>' +
      (c.founding_number ? '<div><span class="founder">★ Founding 25</span></div>' : '') +
      (where ? '<div class="muted small">' + esc(where) + '</div>' : '') +
      (playLine(c) ? '<div class="small" style="color:#D5DEE6">' + esc(playLine(c)) + '</div>' : '') + '</div>' +
      '<div class="meta">' + ratingHtml(c) + '<span>' + priceLabel(c) + '</span>' + (c.offers_free ? '<span class="freetag">Free trial</span>' : '') + '</div>' +
      (c.lessons_done ? '<div class="muted small">' + c.lessons_done + ' lesson' + (c.lessons_done === 1 ? '' : 's') + ' given</div>' : '') + '</a>';
  }
  // Blue = still open or needs the coach. Green = done (follow-up chat still open). Grey = closed.
  function statusPill(s, forRole, l) {
    l = l || {};
    var cls, label;
    if (s === 'done' && l.closed_at) { cls = 'closed'; label = 'Closed'; }
    else if (s === 'done' && forRole === 'coach' && l.needs_coach) { cls = 'open fresh'; label = 'New message'; }
    else if (s === 'done') { cls = 'done'; label = 'Done'; }
    else if (forRole === 'coach') { cls = 'open' + (s === 'new' ? ' fresh' : ''); label = s === 'new' ? 'New' : 'Awaiting your reply'; }
    else { cls = 'open'; label = 'Open'; }
    return '<span class="st ' + cls + '"><i></i>' + label + '</span>';
  }

  /* ---------- Video shrinking ----------
     Big phone videos are re-saved at up to 720p before upload (like WhatsApp does),
     so long coach replies fit and storage lasts. If the browser cannot do it, the
     original file is used when it is small enough. */
  var SHRINK_OVER = (C.shrinkOverMB != null ? C.shrinkOverMB : 20) * 1048576;
  var MAX_IN_MB = 500;
  var audioCtx = null;
  function primeAudio() {   // call straight from a tap, so phones allow the sound to be copied
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {}
  }
  function recorderType() {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return '';
    var list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) { try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {} }
    return '';
  }
  function canShrink() { return !!recorderType(); }
  // Loudest sample in a decoded sound track (0 = silent).
  function peakOf(ab) {
    var m = 0;
    for (var c = 0; c < ab.numberOfChannels; c++) {
      var d = ab.getChannelData(c), step = Math.max(1, Math.floor(d.length / 200000));
      for (var i = 0; i < d.length; i += step) { var x = d[i] < 0 ? -d[i] : d[i]; if (x > m) m = x; }
    }
    return m;
  }
  // Does this video file have sound we can hear? true / false, or null if the phone cannot tell.
  function hasSound(blob) {
    if (!audioCtx) return Promise.resolve(null);
    return blob.arrayBuffer()
      .then(function (buf) { return new Promise(function (res, rej) { audioCtx.decodeAudioData(buf, res, rej); }); })
      .then(function (ab) { return peakOf(ab) > 0.003; })
      .catch(function () { return false; });
  }
  function audioFor(file) {
    if (!audioCtx || file.size > 300 * 1048576) return Promise.resolve(null);
    var ready = audioCtx.state === 'running' ? Promise.resolve() :
      Promise.race([audioCtx.resume().catch(function () {}), new Promise(function (r) { setTimeout(r, 1500); })]);
    return ready.then(function () {
      if (audioCtx.state !== 'running') throw new Error('audio-off');   // sound could not be copied
      return file.arrayBuffer();
    })
      .then(function (buf) { return new Promise(function (res, rej) { audioCtx.decodeAudioData(buf, res, rej); }); })
      .then(function (ab) {
        var dest = audioCtx.createMediaStreamDestination();
        return { track: dest.stream.getAudioTracks()[0], loud: peakOf(ab) > 0.003, start: function () {
          var src = audioCtx.createBufferSource(); src.buffer = ab; src.connect(dest); src.start(); return src; } };
      })
      .catch(function () { return null; });   // no sound track, or the phone cannot read it
  }
  function shrinkVideo(file, onProgress) {
    return new Promise(function (resolve, reject) {
      var mime = recorderType();
      if (!mime) return reject(new Error('cannot-shrink'));
      var url = URL.createObjectURL(file), v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
      v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0';
      document.body.appendChild(v);
      var done = false, raf = 0, timer = 0, rec = null, src = null;
      function cleanup() {
        cancelAnimationFrame(raf); clearTimeout(timer);
        try { if (src) src.stop(); } catch (e) {}
        try { v.pause(); } catch (e) {}
        v.removeAttribute('src'); v.remove(); URL.revokeObjectURL(url);
      }
      function fail(e) { if (done) return; done = true; try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (x) {} cleanup(); reject(e instanceof Error ? e : new Error('shrink-failed')); }
      v.onerror = function () { fail(new Error('read-failed')); };
      v.onloadedmetadata = function () {
        var dur = v.duration, w = v.videoWidth, h = v.videoHeight;
        if (!isFinite(dur) || dur <= 0 || !w || !h) return fail(new Error('no-video'));
        var scale = Math.min(1, 1280 / Math.max(w, h));
        var cw = Math.round(w * scale / 2) * 2, ch = Math.round(h * scale / 2) * 2;
        var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
        var g = cv.getContext('2d');
        var stream = cv.captureStream(30);
        audioFor(file).then(function (a) {
          if (done) return;
          if (a && a.track) stream.addTrack(a.track);
          var chunks = [];
          try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1200000, audioBitsPerSecond: 96000 }); }
          catch (e) { return fail(e); }
          rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onstop = function () {
            if (done) return; done = true;
            var type = mime.split(';')[0];
            var blob = new Blob(chunks, { type: type });
            cleanup();
            if (!blob.size) return reject(new Error('empty'));
            var r = { blob: blob, type: type, ext: type === 'video/mp4' ? 'mp4' : 'webm', origSound: a ? a.loud : null };
            // Check the smaller copy really kept its sound (some phones drop it without saying).
            hasSound(blob).then(function (yes) { r.sound = yes; resolve(r); });
          };
          function draw() {
            g.drawImage(v, 0, 0, cw, ch);
            if (onProgress) onProgress(Math.min(0.99, v.currentTime / dur));
            if (!v.ended && !done) raf = requestAnimationFrame(draw);
          }
          v.onended = function () { g.drawImage(v, 0, 0, cw, ch); setTimeout(function () { try { rec.stop(); } catch (e) { fail(e); } }, 200); };
          rec.start(1000);
          v.play().then(function () { if (a) src = a.start(); draw(); }).catch(fail);
          timer = setTimeout(function () { fail(new Error('timeout')); }, dur * 3000 + 30000);
        });
      };
      v.src = url;
    });
  }
  // Returns { blob, type, ext } ready to upload, shrinking when the file is big.
  // quietOk: a player's clip of their game, where sound doesn't matter, so never stop to ask about it.
  function prepareVideo(f, onShrink, quietOk) {
    var orig = { blob: f, type: typeOf(f), ext: extOf(f) || (typeOf(f) === 'video/quicktime' ? 'mov' : 'mp4') };
    var p = (f.size > SHRINK_OVER && canShrink())
      ? shrinkVideo(f, onShrink).then(function (r) {
          if (r.blob.size >= f.size) return orig;
          if (r.sound === false && r.origSound !== false) {         // the smaller copy lost its sound
            if (f.size <= MAX_MB * 1048576) return orig;              // the original fits, so send that
            if (quietOk) return r;                                     // players' game clips are fine without sound
            // Maybe the video never had sound (screen recordings, some edited clips). Let them decide.
            if (confirm('We couldn\u2019t find any sound in this video once it was made smaller.\n\nIf it should have sound, press Cancel, then trim it shorter or film at 720p and try again.\n\nPress OK to post it without sound.')) return r;
            throw new Error('Not posted. Trim the video shorter, or film at 720p (iPhone: Settings \u203a Camera \u203a Record Video \u203a 720p HD at 30 fps), and try again.');
          }
          return r;
        }, function () { return orig; })
      : Promise.resolve(orig);
    return p.then(function (r) {
      if (r.blob.size > MAX_MB * 1048576) throw new Error((f.name || 'That video') + ' is too long to send. Trim it to under 4 minutes and try again.');
      return r;
    });
  }

  function fileRow(f, i) {
    return '<div class="file" data-i="' + i + '"><span class="nm">' + esc(f.name || 'Video') + '</span><span class="muted small">' +
      (f.size / 1048576).toFixed(f.size > 10485760 ? 0 : 1) + 'MB</span><span class="muted small stage"></span><span class="prog"><b></b></span>' +
      '<button type="button" class="x" aria-label="Remove ' + esc(f.name) + '">×</button></div>';
  }
  // Single-video buttons (profile intro, tips): say we're waiting while the phone gets the video ready.
  function waitLabel(btn, inp) {
    var label = btn.textContent, gone = false;
    function back() { if (gone) return; gone = true; if (btn.textContent === 'Getting your video ready…') btn.textContent = label; }
    setTimeout(function () { if (!gone) btn.textContent = 'Getting your video ready…'; }, 1200);
    inp.addEventListener('cancel', back, { once: true });
    inp.addEventListener('change', back, { once: true });
    setTimeout(back, 120000);
  }
  function pickVideos(listEl, files, max, quietOk) {
    // returns a small controller that keeps a list of chosen video files
    var ctl = { files: files || [], max: max || 3 };
    // After "+ Add video", iPhones can take a while to hand the video over once Done is tapped,
    // with nothing on screen. Show that we're waiting, so nobody taps Done again and again.
    ctl.waitFor = function (inp) {
      if (ctl._hide) ctl._hide();
      var gone = false, row = null;
      function hide() { if (gone) return; gone = true; if (row) row.remove(); ctl._hide = null; }
      ctl._hide = hide;
      setTimeout(function () {
        if (gone) return;
        listEl.insertAdjacentHTML('beforeend', '<div class="file vwait"><span class="nm">Getting your video ready…</span><span class="muted small">After tapping Done it can take up to a minute to appear here. No need to tap again.</span><button type="button" class="x" aria-label="Hide">×</button></div>');
        row = listEl.lastElementChild; $('.x', row).onclick = hide;
      }, 1200);
      if (inp) inp.addEventListener('cancel', hide, { once: true });
      setTimeout(hide, 120000);
    };
    ctl.add = function (list) {
      if (ctl._hide) ctl._hide();
      Array.prototype.forEach.call(list, function (f) {
        if (ctl.files.some(function (g) { return g.name === f.name && g.size === f.size && g.lastModified === f.lastModified; })) return;   // same video twice
        if (ctl.files.length >= ctl.max) { toast('You can add up to ' + ctl.max + ' videos.', true); return; }
        if (!/^video\//.test(typeOf(f))) { toast(f.name + ' is not a video.', true); return; }
        var limit = canShrink() ? MAX_IN_MB : MAX_MB;
        if (f.size > limit * 1048576) { toast(f.name + ' is too big. Trim it to under 4 minutes, or film at 1080p instead of 4K.', true); return; }
        ctl.files.push(f);
      });
      ctl.draw();
    };
    ctl.draw = function () {
      listEl.innerHTML = ctl.files.map(fileRow).join('');
      $$('.x', listEl).forEach(function (b, i) { b.onclick = function () { ctl.files.splice(i, 1); ctl.draw(); }; });
      if (ctl.onchange) ctl.onchange();
    };
    ctl.uploadAll = function () {
      var paths = [];
      return ctl.files.reduce(function (p, f, i) {
        return p.then(function () {
          var row = $('.file[data-i="' + i + '"]', listEl);
          var bar = row && $('.prog b', row), stage = row && $('.stage', row);
          function show(t, r) { if (stage) stage.textContent = t; if (bar) bar.style.width = Math.round(r * 100) + '%'; }
          $$('.x', listEl).forEach(function (b) { b.disabled = true; });
          return prepareVideo(f, function (r) { show('Shrinking', r); }, quietOk).then(function (v) {
            var path = me.id + '/' + Date.now() + '-' + rand() + '.' + v.ext;
            show('Uploading', 0);
            return upload('lesson-videos', path, v.blob, v.type, function (r) { show(r >= 1 ? 'Done' : 'Uploading', r); });
          }).then(function (pth) { paths.push(pth); });
        });
      }, Promise.resolve()).then(function () { return paths; }, function (err) {
        // Something went wrong: let them remove or change the videos and try again.
        $$('.x', listEl).forEach(function (b) { b.disabled = false; });
        $$('.stage', listEl).forEach(function (s) { s.textContent = ''; });
        $$('.prog b', listEl).forEach(function (b) { b.style.width = '0%'; });
        throw err;
      });
    };
    return ctl;
  }
  function videoTags(paths) {
    if (!paths || !paths.length) return '';
    return '<div class="vids">' + paths.map(function (p) {
      return '<video controls playsinline preload="metadata" data-path="' + esc(p) + '"></video>';
    }).join('') + '</div>';
  }
  function needPlayer(active) {
    if (!me) { go('#/login?next=' + encodeURIComponent(location.hash)); return false; }
    return true;
  }

  /* ================================================================ auth pages */

  function authFrame(inner) {
    return '<div class="auth">' + I.court.replace('court-bg', 'court-bg" style="opacity:.1') +
      '<a class="logo" href="/" style="position:relative;font-size:28px">' + I.logo + 'Padelent</a>' +
      '<div class="box">' + inner + '</div>' +
      '<p class="small muted" style="position:relative">Padel plus talent · <a href="/terms.html">Terms</a> · <a href="/privacy.html">Privacy</a></p></div>';
  }
  function qs(name) {
    var q = (location.hash.split('?')[1] || '');
    var m = new RegExp('(?:^|&)' + name + '=([^&]*)').exec(q);
    return m ? decodeURIComponent(m[1]) : '';
  }
  function afterAuth() {
    var next = qs('next') || store.get('padelent.next') || '#/';
    store.del('padelent.next');
    if (next.indexOf('#/') !== 0) next = '#/';
    return loadMe().then(function () { refreshNewCount(); refreshInbox(); syncPush(); go(next); });
  }

  function pageLogin() {
    if (me) return go('#/');
    $app.innerHTML = authFrame(
      '<h1 style="font-size:32px">Log in</h1>' +
      '<form class="form" id="f" novalidate>' +
      '<label class="f">Email<input class="in" type="email" name="email" autocomplete="email" required></label>' +
      '<label class="f">Password<input class="in" type="password" name="password" autocomplete="current-password" required></label>' +
      '<p class="err" id="e" hidden></p>' +
      '<button class="btn acc big block" type="submit">Log in</button></form>' +
      '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">' +
      '<a class="link" href="#/forgot">Forgot password?</a><a class="link" href="#/signup' + (qs('next') ? '?next=' + encodeURIComponent(qs('next')) : '') + '">Create an account</a></div>');
    $('#f').onsubmit = function (ev) {
      ev.preventDefault();
      var f = ev.target, b = $('button[type=submit]', f), e = $('#e');
      e.hidden = true; b.disabled = true; b.textContent = 'Logging in…';
      raw('POST', '/auth/v1/token?grant_type=password', { email: f.email.value.trim(), password: f.password.value }, false)
        .then(function (d) { saveSession(fromAuth(d)); return afterAuth(); })
        .catch(function (err) { e.textContent = err.message; e.hidden = false; b.disabled = false; b.textContent = 'Log in'; });
    };
  }

  function pageSignup() {
    if (me) return go('#/');
    var role = qs('role') === 'coach' ? 'coach' : 'player';
    $app.innerHTML = authFrame(
      '<h1 style="font-size:32px">Create your account</h1>' +
      '<form class="form" id="f" novalidate>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:8px;font-weight:700">I am a' +
      '<div class="seg" role="radiogroup" aria-label="Account type">' +
      '<button type="button" class="chip' + (role === 'player' ? ' on' : '') + '" data-role="player" role="radio" aria-checked="' + (role === 'player') + '">Player</button>' +
      '<button type="button" class="chip' + (role === 'coach' ? ' on' : '') + '" data-role="coach" role="radio" aria-checked="' + (role === 'coach') + '">Coach</button></div></div>' +
      '<label class="f">Full name<input class="in" name="name" autocomplete="name" required maxlength="80"></label>' +
      '<label class="f">Email<input class="in" type="email" name="email" autocomplete="email" required></label>' +
      '<label class="f">Password <span class="hint">At least 8 characters</span><input class="in" type="password" name="password" autocomplete="new-password" minlength="8" required></label>' +
      '<p class="small muted" id="rolehint"></p>' +
      '<p class="err" id="e" hidden></p>' +
      '<button class="btn acc big block" type="submit">Create account</button>' +
      '<p class="small muted">By creating an account you agree to our <a href="/terms.html" target="_blank">Terms</a> and <a href="/privacy.html" target="_blank">Privacy notice</a>.</p></form>' +
      '<a class="link" href="#/login' + (qs('next') ? '?next=' + encodeURIComponent(qs('next')) : '') + '">I already have an account</a>');
    function setRole(r) {
      role = r;
      $$('[data-role]').forEach(function (b) { var on = b.getAttribute('data-role') === r; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      $('#rolehint').textContent = r === 'coach'
        ? 'Coach accounts are checked by us before your profile goes live.'
        : 'Find a coach, send a clip of your game and get a video lesson back.';
    }
    $$('[data-role]').forEach(function (b) { b.onclick = function () { setRole(b.getAttribute('data-role')); }; });
    setRole(role);
    $('#f').onsubmit = function (ev) {
      ev.preventDefault();
      var f = ev.target, b = $('button[type=submit]', f), e = $('#e');
      var name = f.name.value.trim(), email = f.email.value.trim(), pw = f.password.value;
      e.hidden = true;
      if (!name) { e.textContent = 'Please add your name.'; e.hidden = false; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { e.textContent = 'Please check your email address.'; e.hidden = false; return; }
      if (pw.length < 8) { e.textContent = 'Your password needs at least 8 characters.'; e.hidden = false; return; }
      b.disabled = true; b.textContent = 'Creating account…';
      if (qs('next')) store.set('padelent.next', qs('next'));
      raw('POST', '/auth/v1/signup?redirect_to=' + encodeURIComponent(appUrl()),
        { email: email, password: pw, data: { role: role, full_name: name } }, false)
        .then(function (d) {
          if (d && d.access_token) { saveSession(fromAuth(d)); return afterAuth(); }
          if (d && d.user && Array.isArray(d.user.identities) && d.user.identities.length === 0) {
            throw new Error('There is already an account with that email. Try logging in.');
          }
          $('.box').innerHTML = '<h1 style="font-size:30px">Check your email</h1><p>We have sent a link to <b>' + esc(email) +
            '</b>. Tap it to confirm your account and you will be logged straight in.</p><p class="muted small">Not there? Check your junk folder.</p>';
        })
        .catch(function (err) { e.textContent = err.message; e.hidden = false; b.disabled = false; b.textContent = 'Create account'; });
    };
  }

  function pageForgot() {
    $app.innerHTML = authFrame(
      '<h1 style="font-size:32px">Reset password</h1><p class="muted">Enter your email and we will send you a link to set a new password.</p>' +
      '<form class="form" id="f" novalidate><label class="f">Email<input class="in" type="email" name="email" autocomplete="email" required></label>' +
      '<p class="err" id="e" hidden></p><button class="btn acc big block" type="submit">Send link</button></form>' +
      '<a class="link" href="#/login">Back to log in</a>');
    $('#f').onsubmit = function (ev) {
      ev.preventDefault();
      var f = ev.target, b = $('button[type=submit]', f), e = $('#e');
      b.disabled = true;
      raw('POST', '/auth/v1/recover?redirect_to=' + encodeURIComponent(appUrl()), { email: f.email.value.trim() }, false)
        .then(function () { $('.box').innerHTML = '<h1 style="font-size:30px">Check your email</h1><p>If there is an account for that email, a reset link is on its way.</p><a class="link" href="#/login">Back to log in</a>'; })
        .catch(function (err) { e.textContent = err.message; e.hidden = false; b.disabled = false; });
    };
  }

  function pageReset() {
    if (!session) return go('#/login');
    $app.innerHTML = authFrame(
      '<h1 style="font-size:32px">Set a new password</h1>' +
      '<form class="form" id="f" novalidate><label class="f">New password <span class="hint">At least 8 characters</span><input class="in" type="password" name="password" autocomplete="new-password" minlength="8" required></label>' +
      '<p class="err" id="e" hidden></p><button class="btn acc big block" type="submit">Save password</button></form>');
    $('#f').onsubmit = function (ev) {
      ev.preventDefault();
      var f = ev.target, e = $('#e');
      if (f.password.value.length < 8) { e.textContent = 'Your password needs at least 8 characters.'; e.hidden = false; return; }
      api('PUT', '/auth/v1/user', { password: f.password.value })
        .then(function () { toast('Password saved'); return afterAuth(); })
        .catch(function (err) { e.textContent = err.message; e.hidden = false; });
    };
  }

  /* ================================================================ player: home + coaches */

  function scoreFor(c, p) {
    var s = (c.review_count ? Number(c.avg_rating) : 4.2);
    if (p) {
      var spec = (c.specialities || []).map(function (x) { return x.toLowerCase(); });
      (p.working_on || []).forEach(function (w) { if (spec.indexOf(String(w).toLowerCase()) >= 0) s += 2; });
      if (p.side && c.side && (c.side === p.side || c.side === 'both')) s += 1;
      if (p.hand === 'left' && (c.hand === 'left' || spec.indexOf('left-handed players') >= 0)) s += 1.5;
      if (p.level != null && Number(p.level) < 2 && spec.indexOf('beginners') >= 0) s += 1.5;
    }
    return s + Math.min(c.lessons_done || 0, 100) / 100;
  }
  function filterCoaches(list, f) {
    if (!f || f === 'All') return list;
    if (f === 'Left-handed coaches') return list.filter(function (c) { return c.hand === 'left'; });
    if (f === 'Under £30') return list.filter(function (c) { return c.price_pence < 3000; });
    return list.filter(function (c) { return (c.specialities || []).some(function (s) { return s.toLowerCase() === f.toLowerCase(); }); });
  }

  function pageHome(onlyList) {
    var t = ++navToken, active = onlyList ? 'coaches' : 'home';
    if (me && me.role === 'coach' && !onlyList && location.hash.indexOf('#/home') !== 0) return go('#/lessons');
    loading(active);
    rest('coach_cards?select=*').then(function (cards) {
      if (t !== navToken) return;
      cards = cards || [];
      var p = me && me.player;
      var filter = 'All';
      var chips = ['All', 'Left-handed coaches', 'Under £30'].concat(SPECIALITIES.filter(function (s) { return s !== 'Left-handed players'; }));
      var hero = '';
      if (!onlyList) {
        if (me && me.role === 'player') {
          var hasGame = p && (p.level != null || p.side || (p.working_on || []).length);
          hero = pushPrompt() + '<div class="hero"><div class="panel welcome">' + I.court +
            '<div style="position:relative"><div class="slogan">Padel plus talent</div>' +
            '<h1 style="margin-top:8px">Welcome back, ' + esc(firstName(me.full_name) || 'there') + '</h1>' +
            '<p style="margin-top:8px;color:#D5DEE6;max-width:520px">Pick a coach, upload a clip of your game and get a personal video lesson back.</p></div>' +
            '<div style="position:relative;display:flex;gap:10px;flex-wrap:wrap"><a class="btn acc" href="#/coaches">Find a coach</a><a class="btn" href="#/lessons">My lessons</a></div></div>' +
            '<div class="panel" style="display:flex;flex-direction:column;gap:14px"><div style="display:flex;justify-content:space-between;align-items:center"><h3>Your game</h3><a class="link" href="#/profile">' + (hasGame ? 'Edit' : 'Add') + '</a></div>' +
            (hasGame
              ? '<div class="facts"><div><span class="muted">Level</span><b>' + (p.level != null ? Number(p.level).toFixed(1) : '–') + '</b></div>' +
                '<div><span class="muted">Side</span><b>' + esc(SIDE[p.side] || '–') + '</b></div>' +
                '<div><span class="muted">Hand</span><b>' + esc(HAND[p.hand] || '–') + '</b></div>' +
                '<div><span class="muted">Working on</span><b>' + esc((p.working_on || []).slice(0, 2).join(', ') || '–') + '</b></div></div>'
              : '<p class="muted">Tell us your level, side and what you want to work on, and we will recommend coaches who suit how you play.</p><a class="btn sm acc" href="#/profile" style="align-self:flex-start">Add your game</a>') +
            '</div></div>';
        } else if (!me) {
          hero = '<div class="panel welcome" style="position:relative;overflow:hidden;display:flex;flex-direction:column;gap:18px">' + I.court +
            '<div style="position:relative"><div class="slogan">Padel plus talent</div><h1 style="margin-top:8px">Online padel lessons from <span style="color:var(--acc)">real coaches</span></h1>' +
            '<p style="margin-top:10px;color:#D5DEE6;max-width:560px">Send a clip of your game. Your coach sends back a personal video lesson.</p></div>' +
            '<div style="position:relative;display:flex;gap:10px;flex-wrap:wrap"><a class="btn acc" href="#/signup">Get started</a><a class="btn" href="#/signup?role=coach">I am a coach</a></div></div>';
        }
      }
      var head = onlyList ? '<div><h1>Coaches</h1><p class="muted" style="margin-top:6px">Every coach is checked by Padelent before they go live.</p></div>' : '';
      render(shell(active, head + hero +
        '<div class="chips scroll" id="chips">' + chips.map(function (c) { return '<button class="chip' + (c === 'All' ? ' on' : '') + '" data-f="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
        '<div id="rows" style="display:flex;flex-direction:column;gap:44px"></div>' +
        (!onlyList ? '<section class="band"><div><h2>How a lesson works</h2><p style="margin-top:6px;font-weight:500">No booking times. Your coach replies when they are off court.</p></div>' +
          '<div class="steps"><span><i class="n">1</i>Upload your clip</span><span><i class="n">2</i>Coach reviews it</span><span><i class="n">3</i>Get your video lesson</span></div></section>' : '')));
      function draw() {
        var rows = $('#rows');
        var list = filterCoaches(cards, filter);
        var rec = list.slice().sort(function (a, b) { return scoreFor(b, p) - scoreFor(a, p); });
        if (!cards.length) {
          rows.innerHTML = '<div class="panel empty"><h2>Coaches are joining now</h2><p class="muted">We are checking our first coaches. Check back very soon.</p></div>';
          return;
        }
        if (!list.length) { rows.innerHTML = '<div class="empty"><p class="muted">No coaches match that yet.</p></div>'; return; }
        if (filter !== 'All' || onlyList || cards.length < 8) {
          var title = filter !== 'All' ? filter : (p && !onlyList ? 'Recommended for you' : (onlyList ? 'All coaches' : 'Our coaches'));
          rows.innerHTML = '<section class="section"><h2>' + esc(title) + '</h2><div class="grid4">' + rec.map(coachCard).join('') + '</div></section>';
          return;
        }
        var DAY = 86400000, now = Date.now();
        var popular = list.slice().sort(function (a, b) { return (b.lessons_done - a.lessons_done) || (b.avg_rating - a.avg_rating); });
        var rising = list.filter(function (c) { return c.review_count > 0 && now - new Date(c.created_at) < 120 * DAY; })
          .sort(function (a, b) { return b.avg_rating - a.avg_rating; });
        var fresh = list.slice().sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); }).slice(0, 12);
        function row(title, sub, arr) {
          if (!arr.length) return '';
          return '<section class="section"><div class="sec-head"><div><h2>' + title + '</h2>' + (sub ? '<p class="muted" style="margin-top:4px">' + sub + '</p>' : '') + '</div>' +
            '<a class="link" href="#/coaches">View all</a></div><div class="rowscroll">' + arr.slice(0, 12).map(coachCard).join('') + '</div></section>';
        }
        rows.innerHTML = (p ? row('Recommended for you', 'Coaches who suit how you play', rec) : '') +
          row('Popular coaches', '', popular) + row('Rising stars', 'New coaches already getting great reviews', rising) + row('New coaches', '', fresh);
      }
      $$('#chips .chip').forEach(function (b) {
        b.onclick = function () {
          filter = b.getAttribute('data-f');
          $$('#chips .chip').forEach(function (x) { x.classList.toggle('on', x === b); });
          draw();
        };
      });
      draw();
    }).catch(function (e) { if (t === navToken) failed(active, e); });
  }

  function pageCoach(id) {
    var t = ++navToken;
    loading('coaches');
    Promise.all([
      rest('coach_cards?select=*&id=eq.' + encodeURIComponent(id)),
      rest('reviews?select=rating,tags,comment,display_name,topic,created_at&coach_id=eq.' + encodeURIComponent(id) + '&order=created_at.desc&limit=40'),
      bookingOptions(id),
      circleInfo(id)
    ]).then(function (r) {
      if (t !== navToken) return;
      var c = r[0] && r[0][0], reviews = r[1] || [], preview = false, bo = r[2];
      var freeOk = !!bo.free_available;
      var paidOff = !!(bo.payments && !bo.paid_ready);
      if (!c && me && me.id === id && me.coach) {
        preview = true;
        c = Object.assign({}, me.coach, { full_name: me.full_name, avg_rating: 0, review_count: 0, lessons_done: 0 });
      }
      if (!c) { render(shell('coaches', '<div class="empty"><h2>Coach not found</h2><a class="btn acc" href="#/coaches">See all coaches</a></div>')); return; }
      var fn = firstName(c.full_name) || 'this coach';
      var isMe = me && me.id === id;
      var bookHref = !me ? '#/signup?next=' + encodeURIComponent('#/book/' + id) : '#/book/' + id;
      var canBook = !preview && (!me || me.role === 'player');
      var facts = [['Racket', c.racket], ['Plays with', HAND[c.hand]], ['Court side', SIDE[c.side]], ['Playing level', c.playing_level],
        ['Coaching for', c.years_coaching != null && c.years_coaching !== '' ? c.years_coaching + ' year' + (c.years_coaching == 1 ? '' : 's') : ''],
        ['Qualifications', c.qualifications], ['Languages', c.languages]]
        .filter(function (f) { return f[1]; });
      var pin = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0119 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
      var tickList = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#D7F23A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
      var avatarIn = c.photo_url ? '<img src="' + esc(c.photo_url) + '" alt="">' : '<span>' + esc(initials(c.full_name)) + '</span>';
      var shown = 5;

      var hero = '<section class="cphero" style="background:' + grad(c.id) + '">' +
        (c.photo_url ? '<img class="cover" src="' + esc(c.photo_url) + '" alt="">' : I.court) +
        '<div class="shade"></div>' +
        '<a class="round-btn" href="#/coaches" aria-label="Back to coaches">' +
          '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></a>' +
        '<div class="in">' +
          '<div class="bigav" style="background:' + grad(c.id) + '">' + avatarIn + '</div>' +
          '<div class="nm"><h1>' + esc(c.full_name) + '</h1>' + I.tick.replace('width="18" height="18"', 'width="24" height="24"') + '</div>' +
          (c.founding_number ? '<div class="founder big">★ Founding 25</div>' : '') +
          (c.club ? '<div class="club">' + esc(c.club) + '</div>' : '') +
          (c.city ? '<div class="loc">' + pin + esc(c.city) + '</div>' : '') +
          (c.headline ? '<div class="hl">' + esc(c.headline) + '</div>' : '') +
        '</div></section>';

      var stats = '<div class="cpstats">' +
        '<div><b>' + (c.offers_single || !c.offers_free ? price(c.price_pence) : 'Free') + '</b><span>' + (c.offers_single || !c.offers_free ? 'Per lesson' : 'Trial lesson') + '</span></div>' +
        '<div><b>' + (c.lessons_done || 0) + '</b><span>Lesson' + (c.lessons_done === 1 ? '' : 's') + ' given</span></div>' +
        '<div><b>' + (c.review_count ? fmtRating(c.avg_rating) + ' ' + I.star(true, 20) : 'New') + '</b><span>' + (c.review_count ? c.review_count + ' rating' + (c.review_count === 1 ? '' : 's') : 'No ratings yet') + '</span></div></div>';

      var about = (c.intro_video_url || c.bio) ? '<section class="cpsec"><div class="lab">About</div>' +
        (c.intro_video_url ? '<div class="media16"><video controls playsinline preload="metadata" src="' + esc(c.intro_video_url) + '#t=0.1"' + (c.photo_url ? ' poster="' + esc(c.photo_url) + '"' : '') + '></video></div>' : '') +
        (c.bio ? '<p class="bio" id="bio">' + esc(c.bio) + '</p><button class="link more" id="more" hidden>Read more</button>' : '') + '</section>' : '';

      var opts = [];
      function optTag(k, ok) {
        if (!canBook || !ok) return ['<div class="lopt">', '</div>'];
        var h = '#/book/' + id + '?kind=' + k;
        return ['<a class="lopt go" href="' + (!me ? '#/signup?next=' + encodeURIComponent(h) : h) + '">', '<span class="chev" aria-hidden="true">›</span></a>'];
      }
      var tf = optTag('free', freeOk), ts = optTag('single', !paidOff);
      if (c.offers_free) opts.push(tf[0] + '<div><b>Free trial lesson' + (!freeOk && me && me.role === 'player' ? ' <i class="soon">Used</i>' : '') + '</b><span>One per player. Send a clip and ' + esc(fn) + ' will show you how they coach.</span></div><em>Free</em>' + tf[1]);
      if (c.offers_single) opts.push(ts[0] + '<div><b>Single lesson' + (paidOff ? ' <i class="soon">Opening soon</i>' : '') + '</b><span>Up to 3 clips and a personal video reply with drills.</span></div><em>' + price(c.price_pence) + '</em>' + ts[1]);
      var mOpen = monthlyOpen(c, bo), tm = optTag('monthly', mOpen);
      if (c.offers_monthly && c.monthly_price_pence) opts.push(tm[0] + '<div><b>Monthly plan' + (bo.plan ? ' <i class="soon on">Your plan</i>' : !mOpen ? ' <i class="soon">Opening soon</i>' : '') + '</b><span>' +
        (bo.plan ? esc(planLine(bo.plan)) : 'Up to ' + plural(c.monthly_videos_per_week, 'lesson') + ' a week with ' + esc(fn) + '. Cancel any time.') + '</span></div><em>' + price(c.monthly_price_pence) + '<small>/month</small></em>' + tm[1]);
      var lessonsSec = opts.length ? '<section class="cpsec"><div class="lab">Lessons</div><div class="lopts">' + opts.join('') + '</div></section>' : '';
      var specs = (c.specialities || []).length ? '<section class="cpsec"><div class="lab">Specialities</div><ul class="ticks">' +
        c.specialities.map(function (x) { return '<li>' + tickList + esc(x) + '</li>'; }).join('') + '</ul></section>' : '';

      var playing = facts.length ? '<section class="cpsec"><div class="lab">Playing profile</div><div>' +
        facts.map(function (f) { return '<div class="kv"><span class="muted">' + f[0] + '</span><b>' + esc(f[1]) + '</b></div>'; }).join('') + '</div></section>' : '';


      function reviewHtml(rv) {
        return '<div class="rv"><div class="rv-top"><span class="avatar">' + esc(initials(rv.display_name)) + '</span>' +
          '<div style="flex:1;min-width:0"><b>' + esc(rv.display_name) + '</b><div class="muted small">' + shortDate(rv.created_at) + (rv.topic ? ' · ' + esc(rv.topic) : '') + '</div></div>' +
          '<span class="rate">' + rv.rating.toFixed(1) + ' ' + I.star(true, 16).replace(/#D7F23A/g, '#F5B301') + '</span></div>' +
          (rv.comment ? '<p>' + esc(rv.comment) + '</p>' : '') +
          ((rv.tags || []).length ? '<div class="chips">' + rv.tags.map(function (x) { return '<span class="chip" style="min-height:30px;font-size:13px">' + esc(x) + '</span>'; }).join('') + '</div>' : '') + '</div>';
      }
      var revs = '<section class="cpsec"><div class="lab">Most recent reviews</div>' + (reviews.length
        ? '<div id="revs">' + reviews.slice(0, shown).map(reviewHtml).join('') + '</div>' + (reviews.length > shown ? '<button class="btn sm" id="allrevs" style="align-self:flex-start">Show all ' + reviews.length + ' reviews</button>' : '')
        : '<p class="muted">No reviews yet. Be the first to book a lesson with ' + esc(fn) + '.</p>') + '</section>';

      var singleOk = c.offers_single && !paidOff;
      var bookable = singleOk || (c.offers_free && freeOk) || monthlyOpen(c, bo);
      var bar = canBook && bookable
        ? '<div class="cpbar"><div class="price">' + (c.offers_free && freeOk ? '<b>Free trial</b><span>' + (singleOk ? 'then ' + price(c.price_pence) + ' per lesson' : 'one per player') + '</span>' : '<b>' + price(c.price_pence) + '</b><span>per lesson</span>') + '</div><a class="btn acc big" href="' + bookHref + '">' + (c.offers_free && freeOk ? 'Try a free lesson' : 'Book a lesson') + '</a></div>'
        : (isMe ? '<div class="cpbar"><div class="price"><b>Your profile</b><span>' + (preview ? 'Only you can see it until approved' : 'This is what players see') + '</span></div><button class="btn" id="share">Copy link</button><a class="btn acc" href="#/profile">Edit</a></div>' : '');

      render(shell('coaches',
        (preview ? '<div class="notice warn">' + I.info + '<span>Preview. Your profile is not public yet. We will approve it once it is complete.</span></div>' : '') +
        '<div class="cpwrap">' + hero + stats + lessonsSec + circleSection(c, r[3], fn, isMe) + about + specs + playing + revs + '</div>' + (bar ? bar + '<div style="height:70px"></div>' : ''), { narrow: true }));

      var bio = $('#bio'), more = $('#more');
      if (bio && more && bio.scrollHeight > bio.clientHeight + 4) {
        more.hidden = false;
        more.onclick = function () { var open = bio.classList.toggle('open'); more.textContent = open ? 'Show less' : 'Read more'; };
      }
      if ($('#share')) $('#share').onclick = function () { shareProfile(c.id, c.full_name); };
      hydrateTips($('#main')); wireJoin($('#main'));
      if ($('#allrevs')) $('#allrevs').onclick = function () { $('#revs').innerHTML = reviews.map(reviewHtml).join(''); this.remove(); };
    }).catch(function (e) { if (t === navToken) failed('coaches', e); });
  }

  /* ================================================================ Inner Circle */

  function circleInfo(id) { return rpc('circle_info', { p_coach: id }).catch(function () { return null; }); }
  function fullScreen(v) {
    try {
      if (v.webkitEnterFullscreen) { v.webkitEnterFullscreen(); v.play().catch(function () {}); return; }   // iPhone
      var el = v.parentNode, fs = el.requestFullscreen || el.webkitRequestFullscreen;
      if (fs) { fs.call(el); v.play().catch(function () {}); }
    } catch (e) {}
  }
  function hydrateTips(root) {
    $$('.tfull', root).forEach(function (b) { b.onclick = function () { fullScreen($('video', b.parentNode)); }; });
    $$('video[data-tip]', root).forEach(function (v) {
      signedUrl(v.getAttribute('data-tip'), 'coach-tips').then(function (u) { v.src = u + '#t=0.1'; })
        .catch(function () { v.outerHTML = '<div class="tlock"><span>Video unavailable</span></div>'; });
    });
  }
  function tipCard(t, opts) {
    opts = opts || {};
    var open = !!t.video_path;
    return '<div class="tip' + (open ? '' : ' locked') + '">' +
      (open ? '<div class="tvid"><video controls playsinline preload="metadata" data-tip="' + esc(t.video_path) + '"></video>' +
        '<button type="button" class="tfull" aria-label="Full screen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span>Full screen</span></button></div>'
            : '<div class="tlock">' + I.lock.replace('width="16" height="16"', 'width="30" height="30"') + '<span>Inner Circle</span></div>') +
      '<div class="tbody"><b>' + esc(t.title) + '</b>' + (t.is_free ? '<i class="soon on">Free preview</i>' : '') +
      (t.notes && open ? '<p class="small muted' + (opts.full ? '' : ' clamp') + '">' + esc(t.notes) + '</p>' : '') +
      (opts.manage ? '<div class="tact"><button type="button" class="btn sm" data-free="' + t.id + '" data-to="' + (!t.is_free) + '">' + (t.is_free ? 'Make members-only' : 'Make free preview') + '</button>' +
        '<button type="button" class="link" data-del="' + t.id + '">Delete</button></div>' : '') +
      '</div></div>';
  }
  // The join panel: price, what members get, and the button (or why there is none).
  function circleJoin(coachId, ci, fn) {
    var a = ci.access, state;
    if (a === 'coach') state = '<a class="btn sm acc" href="#/circle">Manage your Inner Circle</a>';
    else if (a === 'circle') state = '<span class="inpill">✓ You’re in</span>' + (ci.member && ci.member.cancel_at_period_end && ci.member.renews_at ? '<span class="muted small">Ends ' + longDate(ci.member.renews_at) + '</span>' : '');
    else if (a === 'plan') state = '<span class="inpill">✓ Included in your monthly plan</span>';
    else if (a === 'admin') state = '<span class="inpill">Admin view</span>';
    else if (me && me.role === 'coach') state = '';
    else if (!ci.open) state = '<button class="btn" type="button" disabled>Opening soon</button>';
    else state = '<button class="btn acc" type="button" data-join="' + coachId + '">Join for ' + money(ci.price_pence) + '/month</button>';
    return '<div class="circlehead"><div><b>Join ' + esc(fn) + '’s Inner Circle</b><span>Get every drill and tip ' + esc(fn) + ' has posted, plus each new one as it drops. Cancel any time.</span></div>' +
      '<em>' + price(ci.price_pence) + '<small>/month</small></em></div>' +
      '<div class="circlestate">' + state + '<span class="muted small">' + plural(ci.count, 'tip') + (ci.free_count ? ' · ' + ci.free_count + ' free to watch' : '') + '</span></div>';
  }
  function wireJoin(root) {
    $$('[data-join]', root).forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-join');
        if (!me) return go('#/signup?next=' + encodeURIComponent('#/circle/' + id));
        var label = b.textContent; b.disabled = true; b.textContent = 'Opening secure payment…';
        rpc('circle_checkout', { p_coach: id }).then(function (url) { if (url) location.href = url; else go('#/circle/' + id); })
          .catch(function (e) { toast(e.message, true); b.disabled = false; b.textContent = label; });
      };
    });
  }
  // The Inner Circle section on a coach's profile.
  function circleSection(c, ci, fn, isMe) {
    if (!ci || !(isMe || (ci.on && ci.count))) return '';
    var tips = ci.tips || [];
    return '<section class="cpsec"><div class="lab">Inner Circle</div><div class="circlebox">' +
      (ci.on ? circleJoin(c.id, ci, fn) : '<p class="muted" style="margin:0">Your Inner Circle is switched off, so players can’t see it yet. <a href="#/circle">Set it up</a></p>') +
      (tips.length ? '<div class="tips">' + tips.slice(0, 4).map(function (t) { return tipCard(t); }).join('') + '</div>' +
        (tips.length > 4 ? '<a class="btn sm" href="#/circle/' + c.id + '" style="align-self:flex-start">See all ' + tips.length + ' tips</a>' : '')
        : '<p class="muted small" style="margin:0">No tips posted yet.</p>') +
      '</div></section>';
  }

  // Everyone: all of a coach's tips. Also where players land after paying.
  function pageCircle(id) {
    var t = ++navToken, joined = qs('joined') && me;
    loading(me && me.role === 'coach' ? 'profile' : 'coaches');
    Promise.all([
      rest('coach_cards?select=id,full_name&id=eq.' + encodeURIComponent(id)).catch(function () { return []; }),
      joined ? rpc('confirm_circle', { p_coach: id }).catch(function () { return null; }) : circleInfo(id)
    ]).then(function (r) {
      if (t !== navToken) return;
      var c = (r[0] && r[0][0]) || (me && me.id === id ? { id: id, full_name: me.full_name } : null), ci = r[1];
      if (!c || !ci) { render(shell('coaches', '<div class="empty"><h2>Inner Circle not found</h2><a class="btn acc" href="#/coaches">See all coaches</a></div>')); return; }
      var fn = firstName(c.full_name) || 'this coach', tips = ci.tips || [];
      var waiting = joined && !ci.access;
      if (joined && ci.access === 'circle') toast('Welcome to ' + fn + '’s Inner Circle 🎾');
      render(shell(me && me.role === 'coach' ? 'profile' : 'coaches',
        '<a class="link" href="#/coach/' + id + '" style="align-self:flex-start">‹ ' + esc(c.full_name) + '’s profile</a>' +
        '<div><h1>' + esc(fn) + '’s Inner Circle</h1></div>' +
        (waiting ? '<div class="notice warn">' + I.info + '<span>We are still confirming your payment with Stripe. This usually takes a few seconds. <button class="link" id="again">Check again</button></span></div>' : '') +
        (ci.on || ci.access === 'coach' ? '<div class="circlebox">' + (ci.on ? circleJoin(id, ci, fn) : '<p class="muted" style="margin:0">Your Inner Circle is switched off. <a href="#/circle">Set it up</a></p>') + '</div>' : '') +
        (tips.length ? '<div class="tips big">' + tips.map(function (x) { return tipCard(x, { full: true }); }).join('') + '</div>'
          : '<div class="panel empty"><p class="muted">No tips posted yet.</p></div>'), { narrow: true }));
      if ($('#again')) $('#again').onclick = function () { route(); };
      hydrateTips($('#main')); wireJoin($('#main'));
    }).catch(function (e) { if (t === navToken) failed('coaches', e); });
  }

  // Coach: switch Inner Circle on, set the price, post and manage tips.
  function pageMyCircle() {
    if (!needPlayer()) return;
    if (me.role !== 'coach') return go('#/');
    var t = ++navToken;
    loading('profile');
    rpc('circle_info', { p_coach: me.id }).then(function (ci) {
      if (t !== navToken) return;
      if (!ci) throw new Error('Inner Circle is not ready yet. Please try again later.');
      drawMyCircle(ci);
    }).catch(function (e) { if (t === navToken) failed('profile', e); });
  }
  function drawMyCircle(ci) {
    var fee = C.platformFeePercent || 20, tips = ci.tips || [], freeLeft = Math.max(0, 2 - (ci.free_count || 0)), file = null;
    render(shell('profile',
      '<a class="link" href="#/profile" style="align-self:flex-start">‹ My coach profile</a>' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><h1>Inner Circle</h1>' +
        '<p class="muted" style="margin-top:6px">Post tips and drills. Players pay you monthly to watch them all, and get a notification each time you post.</p></div>' +
        '<a class="btn sm" href="#/coach/' + me.id + '">See it on your profile</a></div>' +
      (ci.on && !ci.open ? '<div class="notice warn">' + I.info + '<span>Players can join once your payouts are set up. <a href="#/payouts">Set up payouts</a></span></div>' : '') +
      '<div class="stats" style="grid-template-columns:repeat(3,1fr)"><div class="stat"><div class="muted small">Members</div><div class="v">' + (ci.members || 0) + '</div></div>' +
        '<div class="stat"><div class="muted small">Tips</div><div class="v">' + (ci.count || 0) + '</div></div>' +
        '<div class="stat"><div class="muted small">Free previews</div><div class="v">' + (ci.free_count || 0) + ' <span class="muted small">of 2</span></div></div></div>' +
      '<form class="form" id="cs"><div class="lset"><label class="tg"><input type="checkbox" name="on"' + (ci.on ? ' checked' : '') + '><span></span><div><b>Offer Inner Circle</b>' +
        '<small>You set the monthly price. Players on your monthly plan get it included. You receive ' + (100 - fee) + '%, Padelent keeps ' + fee + '%.</small></div></label>' +
        '<div class="lsub"><span>£</span><input class="in" name="price" type="number" inputmode="decimal" min="2" max="100" step="0.5" value="' + (ci.price_pence ? ci.price_pence / 100 : '') + '" placeholder="e.g. 6">' +
        '<span class="muted small" id="cyou"></span></div></div>' +
        '<p class="err" id="ce" hidden></p><button class="btn acc" type="submit" style="align-self:flex-end">Save</button></form>' +
      '<section class="section"><h2>Post a tip</h2><form class="form panel" id="tf">' +
        '<label class="f">Title<input class="in" name="title" maxlength="100" placeholder="e.g. Fix your bandeja in 3 steps"></label>' +
        '<label class="f">Notes <span class="hint">Optional: what to focus on and how to practise it</span><textarea class="in" name="notes" maxlength="1500" rows="3"></textarea></label>' +
        '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Video <span class="hint">Short and to the point works best, up to 2 minutes</span>' +
          '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="btn sm" id="tvb">Choose video</button><span class="small muted" id="tvn"></span>' +
          '<span class="prog" id="tprog" hidden><b></b></span></div><input type="file" id="tv" accept="video/*" hidden></div>' +
        '<div class="lset"><label class="tg"><input type="checkbox" name="free"' + (freeLeft ? '' : ' disabled') + '><span></span><div><b>Free preview</b><small>' +
          (freeLeft ? 'Anyone can watch it, so players see what members get. ' + freeLeft + ' of 2 left.' : 'You already have 2 free previews. Make one members-only to use this.') + '</small></div></label></div>' +
        '<p class="err" id="te" hidden></p><button class="btn acc big" type="submit" style="align-self:flex-end">Post tip</button></form></section>' +
      '<section class="section"><h2>Your tips (' + tips.length + ')</h2>' + (tips.length
        ? '<div class="tips">' + tips.map(function (x) { return tipCard(x, { manage: true, full: true }); }).join('') + '</div>'
        : '<div class="panel empty"><p class="muted">Your tips will show here. Post your first one above.</p></div>') + '</section>', { narrow: true }));
    hydrateTips($('#main'));
    var cs = $('#cs');
    function you() { var v = Math.round(parseFloat(cs.price.value) * 100) || 0; $('#cyou').textContent = v ? 'a month · you receive ' + money(Math.round(v * (100 - fee) / 100)) : 'a month'; }
    cs.price.oninput = you; you();
    cs.onsubmit = function (ev) {
      ev.preventDefault();
      var e = $('#ce'), b = $('button[type=submit]', cs), v = Math.round(parseFloat(cs.price.value) * 100), on = cs.on.checked;
      e.hidden = true;
      if ((on || cs.price.value) && !(v >= 200 && v <= 10000)) { e.textContent = 'Set a monthly price between £2 and £100.'; e.hidden = false; return; }
      b.disabled = true;
      rpc('set_circle', { p_on: on, p_price_pence: v || null }).then(function (ci2) {
        toast(on ? 'Inner Circle is on at ' + money(v) + ' a month' : 'Inner Circle is off'); drawMyCircle(ci2);
      }).catch(function (err) { e.textContent = err.message; e.hidden = false; b.disabled = false; });
    };
    var tf = $('#tf');
    $('#tvb').onclick = function () { waitLabel($('#tvb'), $('#tv')); $('#tv').click(); };
    $('#tv').onchange = function (ev) {
      var f = ev.target.files[0]; if (!f) return;
      if (f.size > (canShrink() ? MAX_IN_MB : MAX_MB) * 1048576) { toast('That video is too big. Keep tips under 2 minutes.', true); return; }
      primeAudio(); file = f; $('#tvn').textContent = f.name || 'Video ready'; $('#tvb').textContent = 'Change video';
    };
    tf.onsubmit = function (ev) {
      ev.preventDefault();
      var e = $('#te'), b = $('button[type=submit]', tf), prog = $('#tprog'), title = tf.title.value.trim();
      e.hidden = true; primeAudio();
      if (!title) { e.textContent = 'Give your tip a title.'; e.hidden = false; return; }
      if (!file) { e.textContent = 'Choose a video for your tip.'; e.hidden = false; return; }
      b.disabled = true; b.textContent = 'Preparing…'; prog.hidden = false;
      prepareVideo(file, function (r) { b.textContent = 'Shrinking video…'; $('b', prog).style.width = Math.round(r * 100) + '%'; })
        .then(function (v) {
          b.textContent = 'Uploading…';
          return upload('coach-tips', me.id + '/tip-' + Date.now() + '-' + rand() + '.' + v.ext, v.blob, v.type, function (r) { $('b', prog).style.width = Math.round(r * 100) + '%'; });
        })
        .then(function (path) { return rpc('save_tip', { p_id: null, p_title: title, p_notes: tf.notes.value, p_video: path, p_free: tf.free.checked }); })
        .then(function (ci2) { toast('Tip posted' + (ci2.members ? '. Your members have been notified.' : '')); drawMyCircle(ci2); })
        .catch(function (err) { e.textContent = err.message; e.hidden = false; b.disabled = false; b.textContent = 'Post tip'; prog.hidden = true; });
    };
    $$('[data-free]').forEach(function (b) {
      b.onclick = function () {
        var tip = tips.filter(function (x) { return x.id === b.getAttribute('data-free'); })[0]; if (!tip) return;
        b.disabled = true;
        rpc('save_tip', { p_id: tip.id, p_title: tip.title, p_notes: tip.notes, p_video: null, p_free: b.getAttribute('data-to') === 'true' })
          .then(drawMyCircle).catch(function (err) { toast(err.message, true); b.disabled = false; });
      };
    });
    $$('[data-del]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Delete this tip? Members will no longer see it.')) return;
        b.disabled = true;
        rpc('delete_tip', { p_id: b.getAttribute('data-del') }).then(function (ci2) { toast('Tip deleted'); drawMyCircle(ci2); })
          .catch(function (err) { toast(err.message, true); b.disabled = false; });
      };
    });
  }

  // Player profile: the Inner Circles I'm in, with cancel.
  function loadMyCircles() {
    var box = $('#circles'); if (!box) return;
    rpc('my_circles').then(function (list) {
      if (!list || !list.length || !$('#circles')) return;
      box.innerHTML = '<section class="section"><h2>My Inner Circles</h2><div class="panel">' + list.map(function (m) {
        var fn = firstName(m.coach_name);
        return '<div class="admin-coach"><span class="avatar" style="width:48px;height:48px;border-radius:12px;background:' + grad(m.coach_id) + '">' +
            (m.photo_url ? '<img src="' + esc(m.photo_url) + '" alt="">' : esc(initials(m.coach_name))) + '</span>' +
          '<div style="flex:1;min-width:0"><b>' + esc(fn) + '’s Inner Circle</b><div class="muted small">' + money(m.price_pence) + '/month · ' + plural(m.tips, 'tip') + '</div>' +
            '<div class="small' + (m.status === 'past_due' ? '" style="color:var(--amber)' : ' muted') + '">' + (m.status === 'past_due' ? 'Your last payment did not go through. Stripe will try your card again.'
              : m.renews_at ? (m.cancel_at_period_end ? 'Ends ' : 'Renews ') + longDate(m.renews_at) : '') + '</div></div>' +
          '<div style="display:flex;flex-direction:column;gap:8px"><a class="btn sm acc" href="#/circle/' + m.coach_id + '">Watch tips</a>' +
            '<button class="btn sm" type="button" data-ccancel="' + m.id + '" data-to="' + (!m.cancel_at_period_end) + '" data-name="' + esc(fn) + '" data-end="' + esc(m.renews_at || '') + '">' +
            (m.cancel_at_period_end ? 'Keep it' : 'Cancel') + '</button></div></div>';
      }).join('') + '</div></section>';
      $$('[data-ccancel]', box).forEach(function (b) {
        b.onclick = function () {
          var cancel = b.getAttribute('data-to') === 'true', end = b.getAttribute('data-end');
          if (cancel && !confirm('Cancel ' + b.getAttribute('data-name') + '’s Inner Circle? You keep it until ' + (end ? longDate(end) : 'the end of this month') + ', and you will not be charged again.')) return;
          b.disabled = true;
          rpc('set_circle_cancel', { p_member: b.getAttribute('data-ccancel'), p_cancel: cancel })
            .then(function () { toast(cancel ? 'Cancelled. You keep access until the end of the month.' : 'Your Inner Circle will keep going.'); loadMyCircles(); })
            .catch(function (err) { toast(err.message, true); b.disabled = false; });
        };
      });
    }).catch(function () {});
  }

  /* ================================================================ booking */

  function longDate(ts) { var d = new Date(ts); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  function plural(n, w) { return n + ' ' + w + (n == 1 ? '' : 's'); }
  // Can a player start or use a monthly plan with this coach?
  function monthlyOpen(c, bo) { return !!(c.offers_monthly && c.monthly_price_pence && bo.payments && bo.paid_ready); }
  function planLine(pl) {
    if (!pl) return '';
    if (pl.status === 'past_due') return 'Your last monthly payment did not go through. Stripe will try your card again.';
    var left = Math.max(0, pl.videos_per_week - pl.used);
    return plural(left, 'lesson') + ' left this week' + (left === 0 && pl.next_open ? ' · next one opens ' + longDate(pl.next_open) : '') +
      (pl.renews_at ? ' · ' + (pl.cancel_at_period_end ? 'ends ' : 'renews ') + longDate(pl.renews_at) : '');
  }

  function bookingOptions(id) {
    return rpc('booking_options', { p_coach: id }).then(function (o) { return o || {}; }).catch(function () { return {}; });
  }

  /* After the Stripe payment page */
  function pagePaid(lessonId) {
    if (!needPlayer()) return;
    var t = ++navToken, tries = 0;
    var cancelled = /cancelled=1/.test(location.hash);
    render(shell('lessons', '<div class="empty"><span class="spinner" aria-hidden="true"></span><h2>Checking your payment…</h2></div>', { narrow: true }));
    function check() {
      rpc('confirm_lesson_payment', { p_lesson: lessonId }).then(function (r) {
        if (t !== navToken) return;
        if (r.status === 'paid') { toast(r.kind === 'monthly' ? 'Your monthly plan has started. Your lesson is with ' + firstName(r.coach_name) + '.' : 'Paid. Your lesson is with ' + firstName(r.coach_name) + '.'); return go('#/space/' + r.coach_id); }
        if (r.status === 'missing') { render(shell('lessons', '<div class="empty"><h2>This booking has gone</h2><p class="muted">It was cancelled or not paid for.</p><a class="btn acc" href="#/coaches">See coaches</a></div>', { narrow: true })); return; }
        if (!cancelled && ++tries < 4) return setTimeout(check, 2000);
        var fn = firstName(r.coach_name) || 'your coach';
        render(shell('lessons', '<div class="empty"><h2>Your payment is not finished</h2><p class="muted">Your lesson with ' + esc(fn) + ' is saved with your videos. It goes to ' + esc(fn) + ' once you ' + (r.kind === 'monthly' ? 'start your monthly plan' : 'pay ' + money(r.price_pence)) + '.</p>' +
          '<div class="acts" style="justify-content:center;flex-wrap:wrap"><button class="btn acc big" id="pay">Pay now</button><button class="btn" id="cancel">Cancel booking</button></div><p class="err" id="e" hidden></p></div>', { narrow: true }));
        $('#pay').onclick = function () {
          var b = this; b.disabled = true; b.textContent = 'Opening…';
          rpc('lesson_checkout', { p_lesson: lessonId }).then(function (url) { if (url) location.href = url; else { cancelled = false; tries = 0; check(); } })
            .catch(function (err) { $('#e').textContent = err.message; $('#e').hidden = false; b.disabled = false; b.textContent = 'Pay now'; });
        };
        $('#cancel').onclick = function () {
          this.disabled = true;
          rpc('cancel_pending_lesson', { p_lesson: lessonId }).then(function () { toast('Booking cancelled'); go('#/coach/' + r.coach_id); })
            .catch(function (err) { $('#e').textContent = err.message; $('#e').hidden = false; });
        };
      }).catch(function (e) { if (t === navToken) failed('lessons', e); });
    }
    check();
  }

  /* Coach payouts (Stripe Connect Express) */
  // Countries Stripe can pay coaches in (from a UK platform).
  // Countries Stripe can pay coaches in from Padelent (a UK platform): UK, Europe, Switzerland, US and Canada.
  var PAYOUT_COUNTRIES = [['GB', 'United Kingdom'], ['IE', 'Ireland'], ['ES', 'Spain'], ['NL', 'Netherlands'], ['PT', 'Portugal'], ['FR', 'France'],
    ['IT', 'Italy'], ['DE', 'Germany'], ['BE', 'Belgium'], ['SE', 'Sweden'], ['DK', 'Denmark'], ['NO', 'Norway'], ['FI', 'Finland'], ['CH', 'Switzerland'],
    ['AT', 'Austria'], ['PL', 'Poland'], ['GR', 'Greece'], ['LU', 'Luxembourg'], ['CZ', 'Czech Republic'], ['HU', 'Hungary'], ['RO', 'Romania'],
    ['HR', 'Croatia'], ['CY', 'Cyprus'], ['MT', 'Malta'], ['US', 'United States'], ['CA', 'Canada']];
  function pagePayouts() {
    if (!needPlayer()) return;
    if (me.role !== 'coach') return go('#/');
    var t = ++navToken;
    loading('earnings');
    rpc('coach_payout_status').then(function (st) {
      if (t !== navToken) return;
      st = st || {};
      if (me.coach && st.ready != null) me.coach.payouts_ready = !!st.ready;
      var steps = '<ul class="ticks" style="margin:0">' + ['Your name, date of birth and home address (Stripe checks who you are)', 'The bank account you want to be paid into', 'About 5 minutes'].map(function (x) { return '<li>' + I.lock + esc(x) + '</li>'; }).join('') + '</ul>';
      var body;
      if (!st.payments) {
        body = '<div class="panel"><h3>Not switched on yet</h3><p class="muted">Card payments are not live yet. We will let you know when you can set up payouts.</p></div>';
      } else if (st.ready) {
        body = '<div class="notice accb">' + I.lock + '<span><b>Payouts are set up.</b> Players can book paid lessons with you.</span></div>' +
          '<div class="panel" style="display:flex;flex-direction:column;gap:12px"><h3>How you get paid</h3><p class="muted" style="margin:0">When you reply to a lesson, your share (the lesson price minus Padelent’s ' + (C.platformFeePercent || 20) + '%) is sent to your Stripe account. Stripe then pays it into your bank automatically.</p>' +
          (st.payouts_enabled === false ? '<p class="small" style="color:var(--amber);margin:0">Stripe needs a bit more information before it can pay into your bank. Open your Stripe dashboard to finish.</p>' : '') +
          '<div class="acts"><button class="btn acc" id="dash">Open Stripe dashboard</button><a class="btn" href="#/earnings">See earnings</a></div><p class="err" id="e" hidden></p></div>';
      } else {
        var cc = st.country || 'GB';
        var countryPick = st.has_account && st.details_submitted ? '' :
          '<label class="f">Country you live in <span class="hint">Your bank account must be in this country. You cannot change it once Stripe has your details. Country not listed? Stripe can\'t pay out there from Padelent yet, so message us and we\'ll sort it out.</span>' +
          '<select class="in" id="country">' + PAYOUT_COUNTRIES.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === cc ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>';
        body = '<div class="panel" style="display:flex;flex-direction:column;gap:14px"><h3>' + (st.has_account && st.details_submitted ? 'Stripe is checking your details' : st.has_account ? 'Finish setting up payouts' : 'Set up payouts') + '</h3>' + countryPick +
          (st.has_account && st.details_submitted ? '<p class="muted" style="margin:0">This usually takes a few minutes. If Stripe needs anything else, tap the button below.</p>'
            : '<p class="muted" style="margin:0">Padelent uses Stripe to pay coaches. Stripe keeps your bank details, so Padelent never sees them. You will need:</p>' + steps) +
          '<div class="acts"><button class="btn acc big" id="setup">' + (st.has_account ? 'Continue with Stripe' : 'Set up payouts with Stripe') + '</button>' + (st.has_account ? '<button class="btn" id="recheck">Check again</button>' : '') + '</div><p class="err" id="e" hidden></p></div>';
      }
      render(shell('earnings', '<a class="back" href="#/earnings">‹ Earnings</a><div><h1>Payouts</h1><p class="muted" style="margin-top:6px">Get paid for your lessons, straight to your bank.</p></div>' + body, { narrow: true }));
      function linkBtn(id, fnName) {
        var b = $(id); if (!b) return;
        b.onclick = function () {
          var label = b.textContent; b.disabled = true; b.textContent = 'Opening Stripe…';
          var cs = $('#country');
          rpc(fnName, fnName === 'coach_payout_link' && cs ? { p_country: cs.value } : undefined).then(function (url) { location.href = url; })
            .catch(function (err) { $('#e').textContent = err.message; $('#e').hidden = false; b.disabled = false; b.textContent = label; });
        };
      }
      linkBtn('#setup', 'coach_payout_link');
      linkBtn('#dash', 'coach_dashboard_link');
      if ($('#recheck')) $('#recheck').onclick = function () { pagePayouts(); };
    }).catch(function (e) { if (t === navToken) failed('earnings', e); });
  }

  function pageBook(id) {
    if (!needPlayer()) return;
    if (me.role !== 'player') { render(shell('home', '<div class="empty"><h2>Coach accounts cannot book lessons</h2><p class="muted">Make a separate player account to try it as a player.</p></div>')); return; }
    var t = ++navToken;
    loading('coaches');
    Promise.all([rest('coach_cards?select=*&id=eq.' + encodeURIComponent(id)), bookingOptions(id)]).then(function (res) {
      if (t !== navToken) return;
      var c = res[0] && res[0][0], opts = res[1], freeOk = !!opts.free_available;
      if (c && opts.payments && !opts.paid_ready) c = Object.assign({}, c, { offers_single: false });
      var plan = opts.plan || null, mOK = c && monthlyOpen(c, opts);
      if (!c || !(c.offers_single || (c.offers_free && freeOk) || mOK)) { render(shell('coaches', '<div class="empty"><h2>' + (c && c.offers_free && !c.offers_single ? 'You have already had your free lesson with ' + esc(firstName(c.full_name)) : 'This coach is not taking lessons right now') + '</h2><a class="btn acc" href="#/coaches">See all coaches</a></div>')); return; }
      var fn = firstName(c.full_name);
      var kind = plan && mOK ? 'monthly' : c.offers_free && freeOk ? 'free' : c.offers_single ? 'single' : 'monthly';
      var want = ((location.hash.split('?')[1] || '').match(/kind=(free|single|monthly)/) || [])[1];
      if (want === 'single' && c.offers_single) kind = 'single';
      if (want === 'free' && c.offers_free && freeOk) kind = 'free';
      if (want === 'monthly' && mOK) kind = 'monthly';
      var kinds = [];
      if (c.offers_free && freeOk) kinds.push(['free', 'Free trial lesson', 'Free', 'One per player. ' + fn + ' will look at your clip and show you how they coach.']);
      if (c.offers_single) kinds.push(['single', 'Single lesson', price(c.price_pence), 'A personal video reply with drills to practise.']);
      if (mOK) kinds.push(['monthly', plan ? 'Use your monthly plan' : 'Monthly plan', plan ? 'Included' : price(c.monthly_price_pence) + '/month',
        plan ? planLine(plan) : 'Up to ' + plural(c.monthly_videos_per_week, 'lesson') + ' a week with ' + fn + '. This is your first one. Cancel any time.']);
      var p = me.player || {};
      var gameMissing = p.level == null || !p.side;
      render(shell('coaches',
        '<a class="back" href="#/coach/' + c.id + '">‹ ' + esc(c.full_name) + '</a>' +
        '<div><h1>Your lesson with ' + esc(fn) + '</h1><p class="muted" style="margin-top:6px">Send a clip of your game and tell ' + esc(fn) + ' what you want help with.</p></div>' +
        (gameMissing ? '<div class="notice warn">' + I.info + '<span>Add your level and court side so ' + esc(fn) + ' can coach your game. <a href="#/profile">Add your game</a></span></div>' : '') +
        '<form class="form" id="f" novalidate>' +
        (kinds.length > 1 ? '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Choose your lesson<div class="lopts" id="kinds">' + kinds.map(function (k) {
          return '<button type="button" class="lopt pick' + (k[0] === kind ? ' on' : '') + '" data-kind="' + k[0] + '"' + (k[0] === 'monthly' && plan && plan.status !== 'active' ? ' disabled' : '') + '><div><b>' + esc(k[1]) + '</b><span>' + esc(k[3]) + '</span></div><em>' + k[2] + '</em></button>'; }).join('') + '</div></div>' : '') +
        '<label class="f">What do you want help with?<input class="in" name="topic" maxlength="140" placeholder="e.g. My bandeja keeps landing short" required></label>' +
        '<div class="chips" id="quick">' + WORK_ON.slice(0, 8).map(function (w) { return '<button type="button" class="chip">' + esc(w) + '</button>'; }).join('') + '</div>' +
        '<label class="f">Message to ' + esc(fn) + ' <span class="hint">What happens in the clip, what you have tried, how it feels</span><textarea class="in" name="body" maxlength="5000" rows="5"></textarea></label>' +
        '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Your videos <span class="hint">Up to 3 clips. Big videos are shrunk automatically before sending, so keep this screen open while they send. Side on or from behind works best.</span>' +
        '<div class="files" id="files"></div>' +
        '<button type="button" class="btn" id="add" style="align-self:flex-start">+ Add video</button>' +
        '<input type="file" id="pick" accept="video/*" multiple hidden></div>' +
        '<div class="panel" style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;font-weight:700;font-size:18px"><span id="sumname"></span><span id="sumprice"></span></div>' +
        '<p class="small" id="sumnote"></p></div>' +
        '<p class="err" id="e" hidden></p>' +
        '<button class="btn acc big block" type="submit" id="send">Send to ' + esc(fn) + '</button></form>', { narrow: true }));
      function summary() {
        var free = kind === 'free';
        var n = $('#sumnote');
        if (kind === 'monthly') {
          $('#sumname').textContent = plan ? 'Lesson on your monthly plan' : 'Monthly plan with ' + fn;
          $('#sumprice').innerHTML = plan ? 'Included' : price(c.monthly_price_pence) + '/month'; fillFx($('#sumprice'));
          n.className = 'small muted'; n.style.color = '';
          n.textContent = plan ? planLine(plan) + '.'
            : 'You start your plan by card with Stripe on the next step, and this is your first lesson. It renews each month until you cancel, which you can do any time from your lessons with ' + fn + '.';
          return;
        }
        $('#sumname').textContent = (free ? 'Free trial lesson' : 'Video lesson') + ' with ' + fn;
        $('#sumprice').innerHTML = free ? 'Free' : price(c.price_pence); fillFx($('#sumprice'));
        if (free) { n.textContent = 'No payment needed. You can have one free lesson with each coach.'; n.style.color = ''; n.className = 'small muted'; }
        else if (opts.payments) { n.textContent = 'You pay securely by card with Stripe on the next step. If ' + fn + ' has not replied within 7 days, you get a full refund.' + (fxText(c.price_pence) ? ' The ≈ amount is a guide using today\'s exchange rate. You see the exact amount before you pay.' : ''); n.className = 'small muted'; }
        else { n.textContent = 'Test mode: card payments are not switched on yet, so this lesson is free.'; n.className = 'small'; n.style.color = 'var(--acc)'; n.style.fontWeight = '700'; }
      }
      $$('#kinds .lopt').forEach(function (b) { b.onclick = function () { kind = b.getAttribute('data-kind'); $$('#kinds .lopt').forEach(function (x) { x.classList.toggle('on', x === b); }); summary(); }; });
      summary();
      var picker = pickVideos($('#files'), [], 3, true);
      $('#add').onclick = function () { picker.waitFor($('#pick')); $('#pick').click(); };
      $('#pick').onchange = function (ev) { picker.add(ev.target.files); ev.target.value = ''; };
      $$('#quick .chip').forEach(function (b) { b.onclick = function () { var i = $('#f').topic; if (!i.value.trim()) i.value = b.textContent + ': '; else i.value = b.textContent + ': ' + i.value.replace(/^[^:]+:\s*/, ''); i.focus(); }; });
      $('#f').onsubmit = function (ev) {
        ev.preventDefault();
        var f = ev.target, e = $('#e'), b = $('#send');
        e.hidden = true;
        var topic = f.topic.value.trim();
        if (!topic) { e.textContent = 'Tell ' + fn + ' what you want help with.'; e.hidden = false; f.topic.focus(); return; }
        if (!picker.files.length) { e.textContent = 'Add at least one video of your game.'; e.hidden = false; return; }
        primeAudio();
        b.disabled = true; b.textContent = 'Uploading videos…'; $('#add').disabled = true;
        picker.uploadAll().then(function (paths) {
          b.textContent = 'Sending…';
          return rpc('book_lesson', { p_coach: c.id, p_topic: topic, p_body: f.body.value, p_videos: paths, p_kind: kind });
        }).then(function (lessonId) {
          if (kind !== 'free' && opts.payments && !(kind === 'monthly' && plan)) {
            b.textContent = kind === 'monthly' ? 'Starting your plan…' : 'Opening secure payment…';
            return rpc('lesson_checkout', { p_lesson: lessonId }).then(function (url) {
              if (url) { location.href = url; return new Promise(function () {}); }
              go('#/paid/' + lessonId);
            });
          }
          toast('Sent to ' + fn + '. You will see the reply in My lessons.');
          go('#/space/' + c.id);
        }).catch(function (err) {
          e.textContent = err.message; e.hidden = false; b.disabled = false; b.textContent = 'Send to ' + fn; $('#add').disabled = false;
        });
      };
    }).catch(function (e) { if (t === navToken) failed('coaches', e); });
  }

  /* ================================================================ lessons lists */

  function pageLessons() {
    if (!needPlayer()) return;
    return me.role === 'coach' ? coachFeed() : playerLessons();
  }

  function coachFeed() {
    var t = ++navToken;
    loading('lessons');
    rpc('coach_feed').then(function (feed) {
      if (t !== navToken) return;
      feed = feed || [];
      feed.sort(function (a, b) { return (b.needs_coach ? 1 : 0) - (a.needs_coach ? 1 : 0); });
      state.newCount = feed.filter(function (l) { return l.status === 'new' || l.needs_coach; }).length;
      var now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1);
      var doneMonth = feed.filter(function (l) { return earns(l) && new Date(l.created_at) >= m0; });
      var earned = doneMonth.reduce(function (s, l) { return s + l.price_pence - l.platform_fee_pence; }, 0);
      var n = { all: feed.length, 'new': 0, awaiting: 0, done: 0 };
      function tabOf(l) { return l.needs_coach ? 'new' : l.status; }
      feed.forEach(function (l) { n[tabOf(l)] = (n[tabOf(l)] || 0) + 1; });
      var tab = store.get('padelent.feedtab') || 'all';
      var c = me.coach || {};
      render(shell('lessons',
        (!c.approved ? approvalNotice() : '') + payoutNotice() + pushPrompt() +
        '<div><h1>Lessons</h1><p class="muted" style="margin-top:6px">Newest first. Tap a player to open your lessons with them.</p></div>' +
        '<div class="stats"><div class="stat"><div class="muted small">New lessons</div><div class="v">' + n['new'] + '</div></div>' +
        '<div class="stat"><div class="muted small">Awaiting your reply</div><div class="v">' + n.awaiting + '</div></div>' +
        '<div class="stat"><div class="muted small">Done this month</div><div class="v">' + doneMonth.length + '</div></div>' +
        '<div class="stat"><div class="muted small">Earned this month</div><div class="v">' + money(earned) + '</div></div></div>' +
        '<div class="tabs" role="tablist">' + [['all', 'All'], ['new', 'New'], ['awaiting', 'Awaiting your reply'], ['done', 'Done']].map(function (x) {
          return '<button role="tab" data-tab="' + x[0] + '" class="' + (x[0] === tab ? 'on' : '') + '">' + x[1] + '<span class="c">' + (n[x[0]] || 0) + '</span></button>'; }).join('') + '</div>' +
        '<div id="feed"></div>'));
      function draw() {
        var list = feed.filter(function (l) { return tab === 'all' || tabOf(l) === tab; });
        $('#feed').innerHTML = list.length ? '<div class="list">' + list.map(function (l) {
          var game = [l.level != null ? 'Level ' + Number(l.level).toFixed(1) : '', SIDE[l.side] ? SIDE[l.side].replace(/ \(.*\)/, '') : '', HAND[l.hand] || ''].filter(Boolean).join(' · ');
          return '<a class="lrow' + (l.status === 'new' || l.needs_coach ? ' new' : '') + '" href="#/space/' + l.player_id + '">' +
            '<span class="avatar">' + esc(initials(l.player_name)) + '</span>' +
            '<span class="main"><span style="display:flex;gap:10px;align-items:baseline;flex-wrap:wrap"><b style="font-size:17px">' + esc(l.player_name) + '</b><span class="muted small">' + esc(game) + '</span></span>' +
            '<span class="t" style="' + (l.status === 'new' ? 'font-weight:700' : '') + '">' + esc(l.topic) + '</span>' +
            '<span class="muted small">' + (l.kind === 'free' ? '<span class="freetag">Free trial</span> ' : l.kind === 'monthly' ? '<span class="freetag">Monthly plan</span> ' : '') + 'Lesson ' + l.nth + ' with you · ' + l.video_count + ' video' + (l.video_count == 1 ? '' : 's') + '</span></span>' +
            '<span class="side"><span class="muted small">' + when(l.created_at) + '</span>' + statusPill(l.status, 'coach', l) + '</span></a>';
        }).join('') + '</div>'
          : '<div class="panel empty"><h3>' + (feed.length ? 'Nothing here' : 'No lessons yet') + '</h3><p class="muted">' +
            (feed.length ? 'Try another tab.' : (c.approved ? 'When a player books you, their lesson appears here.' : 'Once your profile is approved, players can find and book you.')) + '</p></div>';
      }
      $$('.tabs button').forEach(function (b) {
        b.onclick = function () { tab = b.getAttribute('data-tab'); store.set('padelent.feedtab', tab); $$('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); draw(); };
      });
      draw();
    }).catch(function (e) { if (t === navToken) failed('lessons', e); });
  }

  /* ---------- Phone notifications (Web Push) ---------- */
  function isIOS() { return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function isStandalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  // 'on' | 'off' | 'blocked' | 'needs-install' | 'unsupported'
  function pushState() {
    if (isIOS() && !isStandalone()) return 'needs-install';
    if (!pushSupported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    if (Notification.permission === 'granted' && store.get('padelent.push') !== '0') return 'on';
    return 'off';
  }
  function swReg() { return navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).then(function () { return navigator.serviceWorker.ready; }); }
  function keyBytes(k) {
    var s = atob(k.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((k.length + 3) % 4)), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a;
  }
  function pushKey(tries) {
    return rpc('push_public_key').then(function (k) {
      if (k) return k;
      if ((tries || 0) >= 4) throw new Error('Notifications are not set up yet. Please try again in a minute.');
      return new Promise(function (r) { setTimeout(r, 2500); }).then(function () { return pushKey((tries || 0) + 1); });
    });
  }
  function saveSub(sub) {
    var j = sub.toJSON();
    return rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  }
  function turnOnPush() {
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') { throw new Error(perm === 'denied' ? 'Notifications are blocked. Turn them on for Padelent in your phone settings.' : 'Notifications were not turned on.'); }
      return Promise.all([swReg(), pushKey()]);
    }).then(function (r) {
      var reg = r[0], key = r[1];
      return reg.pushManager.getSubscription().then(function (old) {
        if (old && old.options && old.options.applicationServerKey) {
          var a = new Uint8Array(old.options.applicationServerKey), b = keyBytes(key), same = a.length === b.length;
          for (var i = 0; same && i < a.length; i++) if (a[i] !== b[i]) same = false;
          if (same) return old;
          return old.unsubscribe().then(function () { return null; });
        }
        return old;
      }).then(function (sub) { return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }); });
    }).then(function (sub) { return saveSub(sub); }).then(function () { store.set('padelent.push', '1'); });
  }
  function turnOffPush() {
    store.set('padelent.push', '0');
    if (!pushSupported()) return Promise.resolve();
    return navigator.serviceWorker.getRegistration('/app/').then(function (reg) {
      return reg && reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (!sub) return;
      var ep = sub.endpoint;
      return sub.unsubscribe().catch(function () {}).then(function () { return rpc('remove_push_subscription', { p_endpoint: ep }).catch(function () {}); });
    }).catch(function () {});
  }
  // After login: if this phone already allows notifications, link it to whoever is logged in.
  function syncPush() {
    if (!me || pushState() !== 'on') return;
    Promise.all([swReg(), pushKey()]).then(function (r) {
      var reg = r[0], key = r[1];
      return reg.pushManager.getSubscription().then(function (sub) {
        return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
      });
    }).then(function (sub) { return saveSub(sub); }).catch(function () {});
  }
  // On logout: stop this account's notifications on this phone, but keep the phone's permission,
  // so the next person to log in here gets theirs without being asked again.
  function detachPush() {
    if (!pushSupported()) return Promise.resolve();
    return navigator.serviceWorker.getRegistration('/app/').then(function (reg) {
      return reg && reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (sub) return rpc('remove_push_subscription', { p_endpoint: sub.endpoint }).catch(function () {});
    }).catch(function () {});
  }
  function pushWhat() {
    if (me && me.is_admin) return 'new replies to your messages';
    return me && me.role === 'coach' ? 'new lessons and messages from players' : 'when your coach replies';
  }
  // Small card asking to turn notifications on. Shown on Home / Lessons until turned on or dismissed.
  function pushPrompt() {
    if (!me || store.get('padelent.pushask') === 'no') return '';
    var st = pushState();
    if (st === 'on' || st === 'unsupported' || st === 'blocked') return '';
    if (st === 'needs-install') {
      return '<div class="notice accb pushask"><span>🔔</span><span><b>Get notified ' + (me.role === 'coach' ? 'about new lessons' : 'when your coach replies') + '.</b> On iPhone, add Padelent to your home screen first, then open it from there and turn notifications on. <a href="/app/install-guide.jpg" target="_blank">How to add it</a> · <a href="#" data-push="later">Not now</a></span></div>';
    }
    return '<div class="notice accb pushask"><span>🔔</span><span><b>Turn on notifications</b> to hear about ' + pushWhat() + ' straight away. <a href="#" data-push="on">Turn on</a> · <a href="#" data-push="later">Not now</a></span></div>';
  }
  function wirePushPrompt() {
    $$('[data-push]').forEach(function (a) {
      a.onclick = function (e) {
        e.preventDefault();
        var box = a.closest('.pushask');
        if (a.getAttribute('data-push') === 'later') { store.set('padelent.pushask', 'no'); if (box) box.remove(); return; }
        a.textContent = 'Turning on…';
        turnOnPush().then(function () { toast('Notifications are on'); if (box) box.remove(); })
          .catch(function (err) { toast(err.message, true); a.textContent = 'Turn on'; });
      };
    });
  }
  function pushPanel() {
    var st = pushState();
    var line = {
      on: 'On. You will get a notification for ' + pushWhat() + '.',
      off: 'Get a notification on this phone for ' + pushWhat() + '.',
      blocked: 'Blocked on this phone. Turn notifications on for Padelent in your phone settings, then come back here.',
      'needs-install': 'On iPhone, add Padelent to your home screen first, then open it from there to turn notifications on.',
      unsupported: 'This browser does not support notifications. Emails will still reach you.'
    }[st];
    return '<div class="panel" id="pushpanel" style="display:flex;flex-direction:column;gap:10px"><h3>Notifications</h3><p class="muted" style="margin:0">' + esc(line) + '</p>' +
      '<div class="acts">' + (st === 'off' ? '<button class="btn acc sm" type="button" id="pushon">Turn on notifications</button>' : '') +
      (st === 'on' ? '<button class="btn sm" type="button" id="pushtest">Send me a test</button><button class="btn sm" type="button" id="pushoff">Turn off</button>' : '') +
      (st === 'needs-install' ? '<a class="btn sm" href="/app/install-guide.jpg" target="_blank">How to add it to your home screen</a>' : '') + '</div></div>';
  }
  function wirePushPanel() {
    var p = $('#pushpanel'); if (!p) return;
    function redraw() { p.outerHTML = pushPanel(); wirePushPanel(); }
    if ($('#pushon')) $('#pushon').onclick = function () {
      var b = this; b.disabled = true; b.textContent = 'Turning on…';
      turnOnPush().then(function () { toast('Notifications are on'); redraw(); })
        .catch(function (err) { toast(err.message, true); redraw(); });
    };
    if ($('#pushoff')) $('#pushoff').onclick = function () { turnOffPush().then(function () { toast('Notifications are off'); redraw(); }); };
    if ($('#pushtest')) $('#pushtest').onclick = function () {
      var b = this; b.disabled = true;
      rpc('push_test').then(function (ok) {
        if (ok) toast('Test sent. It should arrive in a few seconds.');
        else return turnOnPush().then(function () { return rpc('push_test'); }).then(function () { toast('Test sent. It should arrive in a few seconds.'); });
      }).then(function () { b.disabled = false; }, function (err) { toast(err.message, true); b.disabled = false; redraw(); });
    };
  }

  function paymentsLive() { return !!(me && me.payments_live); }
  // A finished lesson counts towards earnings (once card payments are live, only paid ones).
  function earns(l) { return l.status === 'done' && !l.refunded_at && (!paymentsLive() || l.paid || !l.price_pence || l.kind === 'free'); }
  function payoutNotice() {
    var c = (me && me.coach) || {};
    if (!paymentsLive() || c.payouts_ready) return '';
    return '<div class="notice warn">' + I.info + '<span><b>Set up payouts to take paid lessons.</b> It takes about 5 minutes with Stripe, and then players can book and pay you. <a href="#/payouts">Set up payouts</a></span></div>';
  }

  function approvalNotice() {
    var c = (me && me.coach) || {};
    var todo = [];
    if (!c.photo_url) todo.push('a photo');
    if (!c.bio) todo.push('an about you');
    if (!c.club && !c.city) todo.push('your club or city');
    if (!(c.specialities || []).length) todo.push('your specialities');
    return '<div class="notice warn">' + I.info + '<span><b>Your profile is waiting for approval.</b> ' +
      (todo.length ? 'Add ' + todo.join(', ') + ' so we can approve you. <a href="#/profile">Complete your profile</a>' : 'Thanks, it is complete. We will email you when you are live.') + '</span></div>';
  }

  function playerLessons() {
    var t = ++navToken;
    loading('lessons');
    rpc('player_coaches').then(function (rows) {
      if (t !== navToken) return;
      rows = rows || [];
      render(shell('lessons', '<div><h1>My lessons</h1><p class="muted" style="margin-top:6px">Each coach has a private space with all your lessons together.</p></div>' +
        (rows.length ? '<div class="list">' + rows.map(function (r) {
          return '<a class="lrow" href="#/space/' + r.coach_id + '">' +
            '<span class="avatar">' + (r.photo_url ? '<img src="' + esc(r.photo_url) + '" alt="">' : esc(initials(r.coach_name))) + '</span>' +
            '<span class="main"><b style="font-size:17px">' + esc(r.coach_name) + '</b><span class="t">' + esc(r.last_topic) + '</span>' +
            '<span class="muted small">' + r.lesson_count + ' lesson' + (r.lesson_count == 1 ? '' : 's') + ' · ' + when(r.last_at) + '</span></span>' +
            '<span class="side">' + statusPill(r.last_status, 'player', { closed_at: r.last_closed_at }) + (r.to_review > 0 ? '<span class="small" style="color:var(--acc);font-weight:700">Leave a review</span>' : '') + '</span></a>';
        }).join('') + '</div>'
          : '<div class="panel empty"><h2>No lessons yet</h2><p class="muted">Pick a coach and send them a clip of your game.</p><a class="btn acc" href="#/coaches">Find a coach</a></div>')));
    }).catch(function (e) { if (t === navToken) failed('lessons', e); });
  }

  /* ================================================================ lesson space */

  function pageSpace(other) {
    if (!needPlayer()) return;
    var t = ++navToken;
    loading('lessons');
    rpc('get_space', { p_other: other }).then(function (sp) {
      if (sp && sp.role !== 'coach') return rpc('my_plan', { p_coach: other }).catch(function () { return null; }).then(function (pl) { sp.plan = pl; return sp; });
      return sp;
    }).then(function (sp) {
      if (t !== navToken) return;
      if (!sp) { render(shell('lessons', '<div class="empty"><h2>Not found</h2><p class="muted">You do not have any lessons here.</p><a class="btn acc" href="#/lessons">My lessons</a></div>')); return; }
      var isCoach = sp.role === 'coach';
      var lessons = sp.lessons || [];
      var opens = isCoach ? lessons.filter(function (l) { return l.status === 'new' || l.needs_coach; }) : [];
      if (opens.length) {
        opens.forEach(function (l) { if (l.status === 'new') l.status = 'awaiting'; l.needs_coach = false; });
        Promise.all(opens.map(function (l) { return rpc('open_lesson', { p_lesson: l.id }); })).then(refreshNewCount).catch(function () {});
      }
      drawSpace(sp, other);
    }).catch(function (e) { if (t === navToken) failed('lessons', e); });
  }

  function drawSpace(sp, other) {
    var isCoach = sp.role === 'coach';
    var o = sp.other || {};
    var lessons = sp.lessons || [];
    var fn = firstName(o.full_name) || (isCoach ? 'your player' : 'your coach');
    var last = lessons[lessons.length - 1];
    var active = last && !last.closed_at ? last : null;           // lesson you can still write in
    var open = active && active.status !== 'done' ? active : null;  // waiting for the coach's lesson reply
    var followup = active && active.status === 'done' ? active : null;  // done, chat still open
    var myName = me.full_name;

    var aside = '';
    if (isCoach) {
      var p = o.player || {};
      aside = '<div class="panel"><details class="game" open><summary><h3>' + esc(fn) + '’s game</h3><span class="muted small" style="display:flex;gap:5px;align-items:center">' + I.lock + 'Private</span></summary>' +
        '<div style="display:flex;align-items:center;gap:14px;margin:14px 0 6px"><span style="font-family:var(--head);font-weight:800;font-size:42px;line-height:1;color:var(--acc)">' + (p.level != null ? Number(p.level).toFixed(1) : '–') + '</span><span class="muted small" style="line-height:1.3">Level rating<br>out of 7</span></div>' +
        [['Plays with', HAND[p.hand] ? HAND[p.hand].replace('-handed', ' hand') : ''], ['Court side', SIDE[p.side]], ['Racket', p.racket], ['Home club', p.home_club], ['Playing for', p.playing_for], ['Plays', p.how_often]]
          .map(function (k) { return '<div class="kv"><span class="muted">' + k[0] + '</span><b>' + esc(k[1] || '–') + '</b></div>'; }).join('') +
        ((p.working_on || []).length ? '<div class="muted small" style="margin-top:12px">Working on</div><div class="chips" style="margin-top:6px">' + p.working_on.map(function (w) { return '<span class="chip" style="min-height:34px">' + esc(w) + '</span>'; }).join('') + '</div>' : '') +
        (p.goal ? '<div class="muted small" style="margin-top:12px">Goal</div><div style="margin-top:2px">' + esc(p.goal) + '</div>' : '') +
        '</details></div>';
    } else {
      aside = '<a class="panel" href="#/coach/' + o.id + '" style="display:flex;gap:14px;align-items:center;text-decoration:none;color:#fff">' +
        '<span class="avatar" style="width:56px;height:56px;font-size:18px;background:' + grad(o.id) + '">' + (o.photo_url ? '<img src="' + esc(o.photo_url) + '" alt="">' : esc(initials(o.full_name))) + '</span>' +
        '<span><b>' + esc(o.full_name) + '</b><br><span class="muted small">' + esc(o.club || '') + '</span><br><span class="link small" style="min-height:0">View profile</span></span></a>';
      if (sp.plan) {
        var pl = sp.plan;
        aside += '<div class="panel plan" id="plan"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3>Your monthly plan</h3><b>' + price(pl.price_pence) + '<span class="muted small">/month</span></b></div>' +
          '<p class="small" style="margin:6px 0 0;color:#D5DEE6">Up to ' + plural(pl.videos_per_week, 'lesson') + ' a week.</p>' +
          '<p class="small muted" style="margin:4px 0 0">' + esc(planLine(pl)) + '</p>' +
          '<div class="acts" style="margin-top:10px">' + (pl.status === 'active' && pl.used < pl.videos_per_week ? '<a class="btn acc sm" href="#/book/' + o.id + '?kind=monthly">Send a lesson</a>' : '') +
          (pl.cancel_at_period_end ? '<button class="btn sm" type="button" data-plan="keep">Keep my plan</button>' : '<button class="btn sm" type="button" data-plan="cancel">Cancel plan</button>') + '</div></div>';
      }
    }
    if (lessons.length > 1) {
      aside += '<div style="display:flex;flex-direction:column;gap:8px"><h3>All lessons with ' + esc(fn) + '</h3>' + lessons.slice().reverse().map(function (l) {
        var i = lessons.indexOf(l) + 1;
        return '<a href="#" data-jump="' + l.id + '" class="panel" style="padding:12px 14px;display:flex;flex-direction:column;gap:4px;text-decoration:none;color:#fff;' + (l === last ? 'border-color:var(--acc)' : '') + '">' +
          '<span style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>Lesson ' + i + '</b>' + statusPill(l.status, sp.role, l) + '</span>' +
          '<span class="small" style="color:#D5DEE6">' + esc(l.topic) + '</span><span class="muted small">' + shortDate(l.created_at) + '</span></a>';
      }).join('') + '</div>';
    }

    var thread = lessons.map(function (l, i) {
      var cur = l === last;
      var head = '<div class="divider' + (cur ? ' cur' : '') + '" id="l-' + l.id + '">' + (l.kind === 'free' ? 'Free trial' : 'Lesson ' + (i + 1) + (l.kind === 'monthly' ? ' (monthly plan)' : '')) + ' · ' + esc(l.topic) + ' · ' + shortDate(l.created_at) + '</div>';
      var shownFollow = false;
      var msgs = (l.messages || []).map(function (m) {
        var sep = '';
        if (!shownFollow && l.done_at && new Date(m.created_at) > new Date(l.done_at)) {
          shownFollow = true;
          sep = '<div class="divider" style="font-size:13px">Follow-up chat</div>';
        }
        var mine = m.sender_id === me.id;
        var fromCoach = isCoach ? mine : !mine;
        var name = mine ? myName + ' (you)' : o.full_name;
        return sep + '<div class="msg' + (fromCoach ? ' coach' : '') + '"><span class="avatar' + (fromCoach ? ' acc' : '') + '">' + esc(initials(mine ? myName : o.full_name)) + '</span>' +
          '<div class="bub"><div class="who"><b>' + esc(name) + '</b><span class="muted small">' + when(m.created_at) + '</span></div>' +
          (m.body ? '<div class="body">' + esc(m.body) + '</div>' : '') + videoTags(m.videos) + '</div></div>';
      }).join('');
      var after = '';
      if (!isCoach && l.status === 'done') {
        after = l.review
          ? '<div class="small muted" style="text-align:center">You rated this lesson ' + '★'.repeat(l.review.rating) + '</div>'
          : '<div class="panel" style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;border-color:rgba(215,242,58,.5)"><div><b>How was your lesson?</b><div class="muted small">Your review helps other players find great coaches.</div></div><a class="btn acc" href="#/review/' + o.id + '/' + l.id + '">Leave a review</a></div>';
      }
      if (!isCoach && l.status !== 'done') {
        after = '<div class="small muted" style="text-align:center">' + (l.status === 'new' ? esc(fn) + ' has your lesson and will reply in their own time.' : esc(fn) + ' is working on your lesson.') + '</div>';
      }
      if (l.closed_at) after += '<div class="small muted" style="text-align:center">Lesson closed by ' + esc(isCoach ? 'you' : fn) + ' · ' + shortDate(l.closed_at) + '</div>';
      return head + msgs + after;
    }).join('');

    var composer = '';
    if (isCoach && open) {
      composer = '<form class="panel composer" id="cf"><h3>Reply to ' + esc(fn) + '</h3>' +
        '<textarea class="in" name="body" rows="5" maxlength="5000" placeholder="Write your tips and drills…"></textarea>' +
        '<div class="files" id="files"></div>' +
        '<div class="acts"><button type="button" class="btn acc" id="rec"><span style="width:10px;height:10px;border-radius:50%;background:#E5484D;display:inline-block"></span>Record video reply</button>' +
        '<button type="button" class="btn" id="add">Upload a video</button>' +
        '<input type="file" id="pick" accept="video/*" multiple hidden><input type="file" id="cam" accept="video/*" capture="user" hidden></div>' +
        '<p class="err" id="e" hidden></p>' +
        '<div class="acts" style="justify-content:flex-end"><button type="submit" class="btn" data-done="0">Send, keep open</button><button type="submit" class="btn white" data-done="1">Send and mark done</button></div>' +
        '<p class="muted small">Tip: to draw on ' + esc(fn) + '’s clip, screen-record it on your phone while you talk and mark it up, then upload the recording.</p></form>';
    } else if (isCoach && followup) {
      composer = '<form class="panel composer" id="cf"><h3>Message ' + esc(fn) + '</h3>' +
        '<p class="muted small">The lesson is done, but you can keep chatting about how ' + esc(fn) + ' is getting on. Close the lesson when you are finished.</p>' +
        '<textarea class="in" name="body" rows="3" maxlength="5000" placeholder="Message to ' + esc(fn) + '"></textarea>' +
        '<div class="files" id="files"></div>' +
        '<div class="acts"><button type="button" class="btn" id="add">+ Add video</button><input type="file" id="pick" accept="video/*" multiple hidden>' +
        '<span style="flex:1"></span><button type="button" class="btn" id="close">Close lesson</button><button type="submit" class="btn acc" data-done="0">Send</button></div><p class="err" id="e" hidden></p></form>';
    } else if (isCoach) {
      composer = '<div class="panel muted" style="text-align:center">All lessons with ' + esc(fn) + ' are closed. When they book again, it appears here and in your Lessons.</div>';
    } else if (followup) {
      composer = '<form class="panel composer" id="cf"><h3>How are you getting on?</h3>' +
        '<p class="muted small">Tell ' + esc(fn) + ' how the drills are going or ask a quick question. You can chat here until ' + esc(fn) + ' closes the lesson.</p>' +
        '<textarea class="in" name="body" rows="3" maxlength="5000" placeholder="Message to ' + esc(fn) + '"></textarea>' +
        '<div class="files" id="files"></div>' +
        '<div class="acts"><button type="button" class="btn" id="add">+ Add video</button><input type="file" id="pick" accept="video/*" multiple hidden>' +
        '<span style="flex:1"></span><button type="submit" class="btn acc" data-done="0">Send</button></div><p class="err" id="e" hidden></p></form>' +
        '<div class="panel" style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap"><div><b>Want a full new lesson?</b><div class="muted small">' + price(o.price_pence) + ' per lesson. It goes into this same space.</div></div><a class="btn" href="#/book/' + o.id + '">Book another lesson</a></div>';
    } else if (open) {
      composer = '<form class="panel composer" id="cf"><h3>Add to this lesson</h3><p class="muted small">Forgot something? Send ' + esc(fn) + ' another message or clip.</p>' +
        '<textarea class="in" name="body" rows="3" maxlength="5000" placeholder="Message to ' + esc(fn) + '"></textarea>' +
        '<div class="files" id="files"></div>' +
        '<div class="acts"><button type="button" class="btn" id="add">+ Add video</button><input type="file" id="pick" accept="video/*" multiple hidden>' +
        '<span style="flex:1"></span><button type="submit" class="btn acc" data-done="0">Send</button></div><p class="err" id="e" hidden></p></form>';
    } else {
      composer = '<div class="panel" style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap"><div><b>Ready for your next lesson?</b><div class="muted small">' + price(o.price_pence) + ' per lesson. It goes into this same space.</div></div><a class="btn acc" href="#/book/' + o.id + '">Book another lesson</a></div>';
    }

    render(shell('lessons',
      '<a class="back" href="#/lessons">‹ ' + (isCoach ? 'All lessons' : 'My lessons') + '</a>' +
      '<div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><span class="avatar" style="width:60px;height:60px;font-size:20px;' + (!isCoach ? 'background:' + grad(o.id) : '') + '">' + (!isCoach && o.photo_url ? '<img src="' + esc(o.photo_url) + '" alt="">' : esc(initials(o.full_name))) + '</span>' +
      '<div style="flex:1;min-width:200px"><h1 style="font-size:clamp(26px,4vw,38px)">' + esc(o.full_name) + '</h1><div class="muted">' + lessons.length + ' lesson' + (lessons.length === 1 ? '' : 's') + ' together · Only you and ' + esc(fn) + ' can see this space</div></div>' +
      (!isCoach && !open && lessons.length ? '' : '') + '</div>' +
      '<div class="space"><aside>' + aside + '</aside><section class="thread">' + thread + composer + '</section></div>'));

    hydrateVideos($('#main'));
    $$('[data-plan]').forEach(function (b) {
      b.onclick = function () {
        var cancel = b.getAttribute('data-plan') === 'cancel', pl = sp.plan;
        if (cancel && !confirm('Cancel your monthly plan with ' + fn + '? You keep it until ' + (pl.renews_at ? longDate(pl.renews_at) : 'the end of this month') + ', and you will not be charged again.')) return;
        b.disabled = true;
        rpc('set_plan_cancel', { p_sub: pl.id, p_cancel: cancel }).then(function (np) {
          sp.plan = np; toast(cancel ? 'Plan cancelled. It ends ' + (np && np.renews_at ? longDate(np.renews_at) : 'at the end of the month') + '.' : 'Your plan will keep going.');
          drawSpace(sp, other);
        }).catch(function (err) { toast(err.message, true); b.disabled = false; });
      };
    });
    $$('[data-jump]').forEach(function (a) { a.onclick = function (ev) { ev.preventDefault(); var el = document.getElementById('l-' + a.getAttribute('data-jump')); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
    if (lessons.length > 1 && last) { var el = document.getElementById('l-' + last.id); if (el) setTimeout(function () { el.scrollIntoView({ block: 'start' }); scroller().scrollTop -= 90; }, 50); }
    if (window.matchMedia('(max-width: 900px)').matches) { var d = $('details.game'); if (d) d.open = false; }

    var form = $('#cf');
    if (!form) return;
    var picker = pickVideos($('#files'), [], 3, !isCoach);
    $('#add').onclick = function () { picker.waitFor($('#pick')); $('#pick').click(); };
    $('#pick').onchange = function (ev) { picker.add(ev.target.files); ev.target.value = ''; };
    if ($('#rec')) { $('#rec').onclick = function () { $('#cam').click(); }; $('#cam').onchange = function (ev) { picker.add(ev.target.files); ev.target.value = ''; }; }
    if ($('#close')) $('#close').onclick = function () {
      if (!confirm('Close this lesson? ' + fn + ' will not be able to send more messages until they book again.')) return;
      this.disabled = true;
      rpc('close_lesson', { p_lesson: active.id }).then(function () { toast('Lesson closed'); refreshNewCount(); pageSpace(other); })
        .catch(function (err) { toast(err.message, true); });
    };
    var doneFlag = false;
    $$('button[type=submit]', form).forEach(function (b) { b.onclick = function () { doneFlag = b.getAttribute('data-done') === '1'; }; });
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var e = $('#e'), body = form.body.value.trim();
      e.hidden = true;
      if (!body && !picker.files.length) { e.textContent = 'Write a message or add a video.'; e.hidden = false; return; }
      if (isCoach && doneFlag && !picker.files.length && !confirm('Mark this lesson done without a video reply?')) return;
      primeAudio();
      var btns = $$('button', form); btns.forEach(function (b) { b.disabled = true; });
      picker.uploadAll().then(function (paths) {
        return rpc('send_message', { p_lesson: active.id, p_body: body, p_videos: paths, p_mark_done: !!(isCoach && doneFlag && open) });
      }).then(function () {
        toast(isCoach && doneFlag ? 'Sent. ' + fn + ' has been told the lesson is ready.' : 'Sent');
        refreshNewCount();
        pageSpace(other);
      }).catch(function (err) { e.textContent = err.message; e.hidden = false; btns.forEach(function (b) { b.disabled = false; }); });
    };
  }

  /* ================================================================ review */

  function pageReview(coachId, lessonId) {
    if (!needPlayer()) return;
    var t = ++navToken;
    loading('lessons');
    rpc('get_space', { p_other: coachId }).then(function (sp) {
      if (t !== navToken) return;
      var l = sp && (sp.lessons || []).filter(function (x) { return x.id === lessonId; })[0];
      if (!l || sp.role !== 'player') { render(shell('lessons', '<div class="empty"><h2>Lesson not found</h2><a class="btn acc" href="#/lessons">My lessons</a></div>')); return; }
      var o = sp.other, fn = firstName(o.full_name);
      var idx = sp.lessons.indexOf(l) + 1;
      var rating = l.review ? l.review.rating : 0, tags = [];
      render(shell('lessons',
        '<a class="back" href="#/space/' + coachId + '">‹ Back to lesson</a>' +
        '<div class="panel" style="display:flex;gap:16px;align-items:center"><span class="avatar" style="width:64px;height:64px;font-size:20px;border-radius:14px;background:' + grad(o.id) + '">' + (o.photo_url ? '<img src="' + esc(o.photo_url) + '" alt="">' : esc(initials(o.full_name))) + '</span>' +
        '<div><div class="slogan" style="font-size:12px">Lesson ' + idx + ' · ' + (l.status === 'done' ? 'Done' : 'Not finished') + '</div><h3 style="font-size:21px;margin-top:2px">' + esc(o.full_name) + ' replied to your lesson</h3><div class="muted small">' + esc(l.topic) + '</div></div></div>' +
        (l.status !== 'done' ? '<div class="notice warn">' + I.info + '<span>You can review once ' + esc(fn) + ' has replied.</span></div>' :
        '<form class="form" id="f"><div style="text-align:center;display:flex;flex-direction:column;align-items:center;gap:6px"><h1>How was your lesson?</h1><p class="muted">Tap a star to rate ' + esc(fn) + '</p>' +
        '<div class="stars" role="radiogroup" aria-label="Star rating">' + [1, 2, 3, 4, 5].map(function (i) { return '<button type="button" role="radio" aria-label="' + i + ' star' + (i > 1 ? 's' : '') + '" data-s="' + i + '"></button>'; }).join('') + '</div>' +
        '<div id="word" style="font-family:var(--head);font-weight:800;font-size:20px;color:var(--acc);min-height:28px"></div></div>' +
        '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">What stood out? <span class="hint">Optional</span><div class="chips" id="tags">' + REVIEW_TAGS.map(function (x) { return '<button type="button" class="chip">' + esc(x) + '</button>'; }).join('') + '</div></div>' +
        '<label class="f">Add a comment <span class="hint">Optional</span><textarea class="in" name="comment" maxlength="500" rows="4">' + esc(l.review ? l.review.comment : '') + '</textarea>' +
        '<span class="hint" style="display:flex;justify-content:space-between"><span>Shown on ' + esc(fn) + '’s profile with your first name and initial</span><span id="cnt">0 / 500</span></span></label>' +
        '<p class="err" id="e" hidden></p><button class="btn acc big block" type="submit">Post review</button>' +
        '<a class="link" href="#/space/' + coachId + '" style="align-self:center">Not now</a></form>'), { narrow: true }));
      if (l.status !== 'done') return;
      function drawStars() {
        $$('.stars button').forEach(function (b) { var s = +b.getAttribute('data-s'); b.innerHTML = I.star(s <= rating, 52); b.setAttribute('aria-checked', s === rating); });
        $('#word').textContent = STAR_WORDS[rating] || '';
      }
      $$('.stars button').forEach(function (b) { b.onclick = function () { rating = +b.getAttribute('data-s'); drawStars(); }; });
      $$('#tags .chip').forEach(function (b) { b.onclick = function () { b.classList.toggle('on'); }; });
      var ta = $('#f').comment; function cnt() { $('#cnt').textContent = ta.value.length + ' / 500'; } ta.oninput = cnt; cnt();
      drawStars();
      $('#f').onsubmit = function (ev) {
        ev.preventDefault();
        var e = $('#e');
        if (!rating) { e.textContent = 'Tap a star to rate your lesson.'; e.hidden = false; return; }
        tags = $$('#tags .chip.on').map(function (b) { return b.textContent; });
        var b = $('button[type=submit]'); b.disabled = true;
        rpc('post_review', { p_lesson: l.id, p_rating: rating, p_tags: tags, p_comment: ta.value.trim() })
          .then(function () { toast('Thanks! Your review is live on ' + fn + '’s profile.'); go('#/space/' + coachId); })
          .catch(function (err) { e.textContent = err.message; e.hidden = false; b.disabled = false; });
      };
    }).catch(function (e) { if (t === navToken) failed('lessons', e); });
  }

  /* ================================================================ profiles */

  function pageProfile() {
    if (!needPlayer()) return;
    ++navToken;
    loadMe().then(function () { if (me) (me.role === 'coach' ? coachProfileForm : playerProfileForm)(); })
      .catch(function (e) { failed('profile', e); });
  }

  function segBtns(name, opts, val) {
    return '<div class="chips" data-seg="' + name + '">' + opts.map(function (o) {
      return '<button type="button" class="chip' + (o[0] === val ? ' on' : '') + '" data-v="' + esc(o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>';
  }
  function multiBtns(name, opts, vals) {
    vals = (vals || []).map(function (v) { return String(v).toLowerCase(); });
    return '<div class="chips" data-multi="' + name + '">' + opts.map(function (o) {
      return '<button type="button" class="chip' + (vals.indexOf(o.toLowerCase()) >= 0 ? ' on' : '') + '">' + esc(o) + '</button>'; }).join('') + '</div>';
  }
  function wireChips(root) {
    $$('[data-seg]', root).forEach(function (g) {
      $$('.chip', g).forEach(function (b) { b.onclick = function () { var on = !b.classList.contains('on'); $$('.chip', g).forEach(function (x) { x.classList.remove('on'); }); if (on) b.classList.add('on'); }; });
    });
    $$('[data-multi] .chip', root).forEach(function (b) { b.onclick = function () { b.classList.toggle('on'); }; });
  }
  function segVal(name) { var b = $('[data-seg="' + name + '"] .chip.on'); return b ? b.getAttribute('data-v') : ''; }
  function multiVal(name) { return $$('[data-multi="' + name + '"] .chip.on').map(function (b) { return b.textContent; }); }
  function logoutBtn() {
    return pushPanel() + currencyPanel() + '<div class="panel" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><b>' + esc(me.full_name) + '</b><div class="muted small">' + esc((session && session.user && session.user.email) || '') + '</div></div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn sm" href="mailto:' + esc(C.contactEmail) + '">Help</a><button class="btn sm" id="logout">Log out</button></div></div>' +
      '<p class="small muted" style="text-align:center"><a href="/terms.html" target="_blank">Terms</a> · <a href="/privacy.html" target="_blank">Privacy</a></p>';
  }
  function wireLogout() {
    wirePushPanel(); wireCurrency();
    var b = $('#logout'); if (!b) return;
    b.onclick = function () {
      b.disabled = true;
      // This phone should stop getting this account's notifications.
      detachPush().then(function () {
        var tok = session && session.access_token;
        if (tok) raw('POST', '/auth/v1/logout', {}, true).catch(function () {});
        saveSession(null); me = null; state.newCount = 0; go('#/login');
      });
    };
  }

  function playerProfileForm() {
    var p = me.player || {};
    var lv = p.level != null ? Number(p.level).toFixed(1) : '';
    render(shell('profile',
      '<div><h1>My padel profile</h1></div>' +
      '<div class="notice">' + I.lock + '<span>Private. Only coaches you book a lesson with can see this. It helps them coach your game, not a generic one.</span></div>' +
      '<div id="circles"></div>' +
      '<form class="form" id="f">' +
      '<label class="f">Name<input class="in" name="full_name" maxlength="80" value="' + esc(me.full_name) + '" autocomplete="name"></label>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700"><span style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">Level rating <span class="hint">Use your Playtomic level if you have one</span></span>' +
      '<div class="levels" data-seg="level">' + LEVELS.map(function (l) { return '<button type="button" class="chip' + (l === lv ? ' on' : '') + '" data-v="' + l + '">' + l + '</button>'; }).join('') + '</div></div>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Which hand do you play with?' + segBtns('hand', [['right', 'Right-handed'], ['left', 'Left-handed']], p.hand) + '</div>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Which side do you play?' + segBtns('side', [['drive', 'Drive (right)'], ['reves', 'Revés (left)'], ['both', 'Both']], p.side) + '</div>' +
      '<div class="row2"><label class="f">Racket<input class="in" name="racket" maxlength="80" value="' + esc(p.racket) + '" placeholder="e.g. Bullpadel Vertex 04"></label>' +
      '<label class="f">Home club<input class="in" name="home_club" maxlength="120" value="' + esc(p.home_club) + '"></label></div>' +
      '<div class="row2"><label class="f">Playing for<input class="in" name="playing_for" maxlength="60" value="' + esc(p.playing_for) + '" placeholder="e.g. 2 years"></label>' +
      '<label class="f">How often<input class="in" name="how_often" maxlength="60" value="' + esc(p.how_often) + '" placeholder="e.g. 2–3 times a week"></label></div>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">What do you want to work on? <span class="hint">Pick as many as you like</span>' + multiBtns('working_on', WORK_ON, p.working_on) + '</div>' +
      '<label class="f">Your goal<textarea class="in" name="goal" maxlength="500" rows="3" placeholder="e.g. Move up to level 4 and win our club league">' + esc(p.goal) + '</textarea></label>' +
      '<p class="err" id="e" hidden></p><button class="btn acc big" type="submit" style="align-self:flex-end">Save profile</button></form>' + logoutBtn(), { narrow: true }));
    wireChips($('#f')); wireLogout(); loadMyCircles();
    $('#f').onsubmit = function (ev) {
      ev.preventDefault();
      var f = ev.target, b = $('button[type=submit]', f), e = $('#e');
      b.disabled = true; e.hidden = true;
      rpc('save_my_profile', { p: { full_name: f.full_name.value, level: segVal('level'), hand: segVal('hand'), side: segVal('side'),
        racket: f.racket.value.trim(), home_club: f.home_club.value.trim(), playing_for: f.playing_for.value.trim(), how_often: f.how_often.value.trim(),
        working_on: multiVal('working_on'), goal: f.goal.value.trim() } })
        .then(function (p2) { me = p2; toast('Profile saved'); b.disabled = false; })
        .catch(function (err) { e.textContent = err.message; e.hidden = false; b.disabled = false; });
    };
  }

  function toJpeg(file, max) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('Could not read that photo.')); }, 'image/jpeg', 0.86);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read that photo. Try a JPG or PNG.')); };
      img.src = url;
    });
  }

  function coachProfileForm() {
    var c = me.coach || {};
    render(shell('profile',
      payoutNotice() + (c.founding_number ? '<div class="notice accb"><span class="founder">★ Founding 25</span><span>You are one of Padelent’s first 25 coaches. Your badge shows on your profile for good.</span></div>' : '') +
      (!c.approved ? approvalNotice() : '<div class="notice accb">' + I.lock.replace('stroke="#D7F23A"', 'stroke="#D7F23A"') + '<span><b>You are live.</b> Players can find and book you. <a href="#/coach/' + me.id + '">View your public profile</a></span></div>') +
      '<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><h1>My coach profile</h1><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm acc" id="share">Copy profile link</button><a class="btn sm" href="#/coach/' + me.id + '">' + (c.approved ? 'View public profile' : 'Preview') + '</a></div></div>' +
      '<p class="muted small" style="margin-top:-24px">Share your link on Instagram so your own players can book you.' + (c.approved ? '' : ' It works once we approve your profile.') + '</p>' +
      '<form class="form" id="f">' +
      '<div class="row2"><div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Photo <span class="hint">A clear, friendly photo. Square or portrait.</span>' +
      '<div style="display:flex;gap:14px;align-items:center"><div style="width:96px">' + photoBox(me.full_name, me.id, c.photo_url, '1 / 1') + '</div>' +
      '<button type="button" class="btn sm" id="photoBtn">' + (c.photo_url ? 'Change photo' : 'Add photo') + '</button><input type="file" id="photo" accept="image/*" hidden></div></div>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Intro video <span class="hint">Up to 60 seconds: who you are and how you coach.</span>' +
      (c.intro_video_url ? '<video controls playsinline preload="metadata" src="' + esc(c.intro_video_url) + '#t=0.1" style="border-radius:12px;max-height:160px;background:#000"></video>' : '') +
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="btn sm" id="introBtn">' + (c.intro_video_url ? 'Replace video' : 'Add intro video') + '</button>' +
      (c.intro_video_url ? '<button type="button" class="link" id="introDel">Remove</button>' : '') + '<span class="prog" id="introProg" hidden><b></b></span></div><input type="file" id="intro" accept="video/*" hidden></div></div>' +
      '<label class="f">Full name<input class="in" name="full_name" maxlength="80" value="' + esc(me.full_name) + '"></label>' +
      '<label class="f">Headline <span class="hint">One line players see under your name</span><input class="in" name="headline" maxlength="120" value="' + esc(c.headline) + '" placeholder="e.g. Coaching left-handers and revés players"></label>' +
      '<div class="row2"><label class="f">Home club<input class="in" name="club" maxlength="120" value="' + esc(c.club) + '"></label>' +
      '<label class="f">City<input class="in" name="city" maxlength="80" value="' + esc(c.city) + '"></label></div>' +
      '<label class="f">About you<textarea class="in" name="bio" maxlength="2000" rows="6" placeholder="Your padel background and how you coach">' + esc(c.bio) + '</textarea></label>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Lesson options <span class="hint">Switch on what you offer. You receive ' + (100 - (C.platformFeePercent || 20)) + '% of paid lessons, Padelent keeps ' + (C.platformFeePercent || 20) + '%.</span>' +
        '<div class="lset"><label class="tg"><input type="checkbox" name="offers_free"' + (c.offers_free ? ' checked' : '') + '><span></span><div><b>Free trial lesson</b><small>One free lesson per player. A great way to win new players.</small></div></label></div>' +
        '<div class="lset"><label class="tg"><input type="checkbox" name="offers_single"' + (c.offers_single !== false ? ' checked' : '') + '><span></span><div><b>Single lesson</b><small>Players pay per lesson.</small></div></label>' +
          '<div class="lsub"><span>£</span><input class="in" name="price" type="number" inputmode="decimal" min="5" max="1000" step="1" value="' + (c.price_pence ? c.price_pence / 100 : 30) + '"><span class="muted small" id="youget"></span></div></div>' +
        '<div class="lset"><label class="tg"><input type="checkbox" name="offers_monthly"' + (c.offers_monthly ? ' checked' : '') + '><span></span><div><b>Monthly plan</b><small>Regular players pay you monthly and send up to a set number of lessons a week. They can cancel any time.</small></div></label>' +
          '<div class="lsub"><span>£</span><input class="in" name="monthly_price" type="number" inputmode="decimal" min="5" max="1000" step="1" value="' + (c.monthly_price_pence ? c.monthly_price_pence / 100 : '') + '" placeholder="e.g. 99"><span class="muted small">a month, up to</span>' +
          '<select class="in" name="monthly_vpw" style="width:auto">' + [1, 2, 3, 4, 5, 7].map(function (n) { return '<option value="' + n + '"' + (n === (c.monthly_videos_per_week || 1) ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select><span class="muted small">lessons a week</span></div></div>' +
        '<a class="lset golink" href="#/circle"><div class="gorow"><div><b>Inner Circle</b><small>Post tips and drills. Players pay you monthly to watch them all.</small></div>' +
          '<i class="soon' + (c.circle_on ? ' on">On · ' + money(c.circle_price_pence) + '/month' : '">Set up') + '</i><span class="gochev" aria-hidden="true">›</span></div></a>' +
      '</div>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Specialities' + multiBtns('specialities', SPECIALITIES, c.specialities) + '</div>' +
      '<div class="row2"><div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Plays with' + segBtns('hand', [['right', 'Right hand'], ['left', 'Left hand']], c.hand) + '</div>' +
      '<div class="f" style="display:flex;flex-direction:column;gap:10px;font-weight:700">Court side' + segBtns('side', [['drive', 'Drive'], ['reves', 'Revés'], ['both', 'Both']], c.side) + '</div></div>' +
      '<div class="row2"><label class="f">Racket<input class="in" name="racket" maxlength="80" value="' + esc(c.racket) + '"></label>' +
      '<label class="f">Years coaching<input class="in" name="years_coaching" type="number" inputmode="numeric" min="0" max="70" value="' + (c.years_coaching != null ? c.years_coaching : '') + '"></label></div>' +
      '<div class="row2"><label class="f">Playing level<input class="in" name="playing_level" maxlength="120" value="' + esc(c.playing_level) + '" placeholder="e.g. Former pro, Spanish circuit"></label>' +
      '<label class="f">Qualifications<input class="in" name="qualifications" maxlength="200" value="' + esc(c.qualifications) + '" placeholder="e.g. LTA Padel Coach Level 2"></label></div>' +
      '<label class="f">Languages<input class="in" name="languages" maxlength="120" value="' + esc(c.languages) + '" placeholder="e.g. English, Spanish"></label>' +
      '<p class="err" id="e" hidden></p><button class="btn acc big" type="submit" style="align-self:flex-end">Save profile</button></form>' + logoutBtn(), { narrow: true }));
    wireChips($('#f')); wireLogout();
    var f = $('#f');
    function youget() { var v = Math.round(parseFloat(f.price.value) * 100) || 0; $('#youget').textContent = v ? 'per lesson · you receive ' + money(Math.round(v * (100 - (C.platformFeePercent || 20)) / 100)) : ''; }
    $('#share').onclick = function () { shareProfile(me.id, me.full_name); };
    f.price.oninput = youget; youget();
    $('#photoBtn').onclick = function () { $('#photo').click(); };
    $('#photo').onchange = function (ev) {
      var file = ev.target.files[0]; if (!file) return;
      var b = $('#photoBtn'); b.disabled = true; b.textContent = 'Uploading…';
      toJpeg(file, 900).then(function (blob) {
        return upload('coach-media', me.id + '/photo-' + Date.now() + '.jpg', blob, 'image/jpeg');
      }).then(function (path) { return rpc('save_my_profile', { p: { photo_url: publicUrl(path) } }); })
        .then(function (p2) { me = p2; toast('Photo saved'); coachProfileForm(); })
        .catch(function (err) { toast(err.message, true); b.disabled = false; b.textContent = 'Add photo'; });
    };
    $('#introBtn').onclick = function () { waitLabel($('#introBtn'), $('#intro')); $('#intro').click(); };
    if ($('#introDel')) $('#introDel').onclick = function () { rpc('save_my_profile', { p: { intro_video_url: '' } }).then(function (p2) { me = p2; coachProfileForm(); }); };
    $('#intro').onchange = function (ev) {
      var file = ev.target.files[0]; if (!file) return;
      if (file.size > (canShrink() ? MAX_IN_MB : MAX_MB) * 1048576) { toast('That video is too big. Keep it under 60 seconds.', true); return; }
      primeAudio();
      var b = $('#introBtn'), prog = $('#introProg'); b.disabled = true; b.textContent = 'Preparing…'; prog.hidden = false;
      prepareVideo(file, function (r) { b.textContent = 'Shrinking…'; $('b', prog).style.width = Math.round(r * 100) + '%'; })
        .then(function (v) {
          b.textContent = 'Uploading…';
          return upload('coach-media', me.id + '/intro-' + Date.now() + '.' + v.ext, v.blob, v.type, function (r) { $('b', prog).style.width = Math.round(r * 100) + '%'; });
        })
        .then(function (path) { return rpc('save_my_profile', { p: { intro_video_url: publicUrl(path) } }); })
        .then(function (p2) { me = p2; toast('Intro video saved'); coachProfileForm(); })
        .catch(function (err) { toast(err.message, true); b.disabled = false; b.textContent = 'Add intro video'; prog.hidden = true; });
    };
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var b = $('button[type=submit]', f), e = $('#e');
      var price = Math.round(parseFloat(f.price.value) * 100);
      var mprice = Math.round(parseFloat(f.monthly_price.value) * 100);
      var oFree = f.offers_free.checked, oSingle = f.offers_single.checked, oMonthly = f.offers_monthly.checked;
      e.hidden = true;
      if (!oFree && !oSingle && !oMonthly) { e.textContent = 'Switch on at least one lesson option.'; e.hidden = false; return; }
      if (!(price >= 500 && price <= 100000)) { e.textContent = 'Set a single lesson price between £5 and £1,000.'; e.hidden = false; return; }
      if (oMonthly && !(mprice >= 500 && mprice <= 100000)) { e.textContent = 'Set a monthly price between £5 and £1,000.'; e.hidden = false; return; }
      b.disabled = true;
      rpc('save_my_profile', { p: { full_name: f.full_name.value, headline: f.headline.value.trim(), club: f.club.value.trim(), city: f.city.value.trim(),
        bio: f.bio.value.trim(), price_pence: price, offers_free: oFree, offers_single: oSingle, offers_monthly: oMonthly,
        monthly_price_pence: mprice >= 500 ? mprice : '', monthly_videos_per_week: Number(f.monthly_vpw.value) || 1, specialities: multiVal('specialities'), hand: segVal('hand'), side: segVal('side'),
        racket: f.racket.value.trim(), years_coaching: f.years_coaching.value, playing_level: f.playing_level.value.trim(),
        qualifications: f.qualifications.value.trim(), languages: f.languages.value.trim() } })
        .then(function (p2) { me = p2; toast('Profile saved'); coachProfileForm(); })
        .catch(function (err) { e.textContent = err.message; e.hidden = false; b.disabled = false; });
    };
  }

  /* ================================================================ coach earnings */

  function pageEarnings() {
    if (!needPlayer()) return;
    if (me.role !== 'coach') return go('#/');
    var t = ++navToken;
    loading('earnings');
    Promise.all([rpc('coach_feed'), rpc('coach_plans').catch(function () { return null; }), rpc('coach_circle').catch(function () { return null; })]).then(function (res) {
      if (t !== navToken) return;
      var feed = res[0], plans = res[1] || { members: [], payments: [] }, circ = res[2] || { members: [], payments: [] };
      var done = (feed || []).filter(earns);
      var now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1);
      var planPay = (plans.payments || []).concat(circ.payments || []), members = plans.members || [], cMembers = circ.members || [], cPay = circ.payments || [];
      var total = done.reduce(function (s, l) { return s + l.price_pence - l.platform_fee_pence; }, 0) + planPay.reduce(function (s, x) { return s + x.share_pence; }, 0);
      var month = done.filter(function (l) { return new Date(l.created_at) >= m0; }).reduce(function (s, l) { return s + l.price_pence - l.platform_fee_pence; }, 0) +
        planPay.filter(function (x) { return new Date(x.created_at) >= m0; }).reduce(function (s, x) { return s + x.share_pence; }, 0);
      var circleSec = (cMembers.length || cPay.length) ? '<section class="section"><h2>Inner Circle</h2>' +
        '<div class="panel" style="overflow-x:auto"><p class="muted small" style="margin:0 0 10px">' + plural(cMembers.length, 'member') + ' in your Inner Circle. You get ' + (100 - (C.platformFeePercent || 20)) + '% of each monthly payment. <a href="#/circle">Manage tips</a></p>' +
        (cMembers.length ? '<table class="table"><thead><tr><th>Player</th><th>Price</th><th>Next payment</th></tr></thead><tbody>' + cMembers.map(function (m) {
          return '<tr><td>' + esc(m.player_name) + '</td><td>' + money(m.price_pence) + '/month</td><td>' + (m.status === 'past_due' ? '<span style="color:var(--amber)">Payment failed</span>' : m.cancel_at_period_end ? 'Ends ' + (m.renews_at ? shortDate(m.renews_at) : '') : m.renews_at ? shortDate(m.renews_at) : '') + '</td></tr>'; }).join('') + '</tbody></table>' : '') +
        (cPay.length ? '<table class="table" style="margin-top:12px"><thead><tr><th>Date</th><th>Player</th><th>Payment</th><th>You earn</th></tr></thead><tbody>' + cPay.map(function (x) {
          return '<tr><td>' + shortDate(x.created_at) + '</td><td>' + esc(x.player_name) + '</td><td>' + money(x.amount_pence) + '</td><td><b>' + money(x.share_pence) + '</b>' + (x.paid_out ? '' : ' <span class="muted small">(sending)</span>') + '</td></tr>'; }).join('') + '</tbody></table>' : '') +
        '</div></section>' : '';
      var planPayOnly = plans.payments || [];
      var planSec = (members.length || planPayOnly.length) ? '<section class="section"><h2>Monthly plans</h2>' +
        '<div class="panel" style="overflow-x:auto"><p class="muted small" style="margin:0 0 10px">' + plural(members.length, 'player') + ' on a monthly plan with you. You get ' + (100 - (C.platformFeePercent || 20)) + '% of each monthly payment.</p>' +
        (members.length ? '<table class="table"><thead><tr><th>Player</th><th>Plan</th><th>Next payment</th></tr></thead><tbody>' + members.map(function (m) {
          return '<tr><td>' + esc(m.player_name) + '</td><td>' + money(m.price_pence) + '/month · ' + m.videos_per_week + ' a week</td><td>' + (m.status === 'past_due' ? '<span style="color:var(--amber)">Payment failed</span>' : m.cancel_at_period_end ? 'Ends ' + (m.renews_at ? shortDate(m.renews_at) : '') : m.renews_at ? shortDate(m.renews_at) : '') + '</td></tr>'; }).join('') + '</tbody></table>' : '') +
        (planPayOnly.length ? '<table class="table" style="margin-top:12px"><thead><tr><th>Date</th><th>Player</th><th>Payment</th><th>You earn</th></tr></thead><tbody>' + planPayOnly.map(function (x) {
          return '<tr><td>' + shortDate(x.created_at) + '</td><td>' + esc(x.player_name) + '</td><td>' + money(x.amount_pence) + '</td><td><b>' + money(x.share_pence) + '</b>' + (x.paid_out ? '' : ' <span class="muted small">(sending)</span>') + '</td></tr>'; }).join('') + '</tbody></table>' : '') +
        '</div></section>' : '';
      render(shell('earnings', '<div><h1>Earnings</h1><p class="muted" style="margin-top:6px">What you earn from finished lessons, after Padelent’s ' + (C.platformFeePercent || 20) + '% share.</p></div>' +
        (!paymentsLive() ? '<div class="notice warn">' + I.info + '<span>Card payments are not switched on yet, so lessons are free while we test. Payouts to your bank start when payments go live.</span></div>'
          : (me.coach && me.coach.payouts_ready ? '<div class="notice accb">' + I.lock + '<span>You are paid your share as soon as you reply to a lesson. Stripe sends it to your bank. <a href="#/payouts">Payouts and bank details</a></span></div>' : payoutNotice())) +
        '<div class="stats" style="grid-template-columns:repeat(3,1fr)"><div class="stat"><div class="muted small">This month</div><div class="v">' + money(month) + '</div></div>' +
        '<div class="stat"><div class="muted small">All time</div><div class="v">' + money(total) + '</div></div>' +
        '<div class="stat"><div class="muted small">Lessons done</div><div class="v">' + done.length + '</div></div></div>' +
        (done.length ? '<div class="panel" style="overflow-x:auto"><table class="table"><thead><tr><th>Date</th><th>Player</th><th>Lesson</th><th>Price</th><th>You earn</th></tr></thead><tbody>' +
          done.map(function (l) { var mp = l.kind === 'monthly'; return '<tr><td>' + shortDate(l.created_at) + '</td><td>' + esc(l.player_name) + '</td><td>' + esc(l.topic) + '</td><td>' + (mp ? 'Monthly plan' : money(l.price_pence)) + '</td><td><b>' + (mp ? '–' : money(l.price_pence - l.platform_fee_pence)) + '</b></td></tr>'; }).join('') +
          '</tbody></table></div>' : '<div class="panel empty"><p class="muted">Finished lessons will show here.</p></div>') + planSec + circleSec));
    }).catch(function (e) { if (t === navToken) failed('earnings', e); });
  }

  /* ================================================================ admin */

  function pageAdmin() {
    if (!needPlayer()) return;
    if (!me.is_admin) return go('#/');
    var t = ++navToken;
    loading('admin');
    Promise.all([rpc('admin_overview'), rpc('admin_growth').catch(function () { return null; })]).then(function (res) {
      var a = res[0], g = res[1];
      if (t !== navToken) return;
      var pending = a.coaches.filter(function (c) { return !c.approved; });
      var live = a.coaches.filter(function (c) { return c.approved; });
      function coachRow(c) {
        return '<div class="admin-coach"><span class="avatar" style="width:56px;height:56px;border-radius:12px;background:' + grad(c.id) + '">' + (c.photo_url ? '<img src="' + esc(c.photo_url) + '" alt="">' : esc(initials(c.full_name))) + '</span>' +
          '<div style="flex:1;min-width:0"><b>' + esc(c.full_name || '(no name)') + '</b> <span class="muted small">' + esc(c.email) + '</span>' +
          '<div class="muted small">' + esc([c.club, c.city].filter(Boolean).join(', ') || 'No club yet') + ' · ' + money(c.price_pence) + ' · joined ' + shortDate(c.created_at) + '</div>' +
          (c.qualifications ? '<div class="small">' + esc(c.qualifications) + '</div>' : '') +
          (c.bio ? '<div class="small muted" style="margin-top:4px;max-height:4.5em;overflow:hidden">' + esc(c.bio) + '</div>' : '<div class="small" style="color:var(--amber)">No bio yet</div>') + '</div>' +
          '<div style="display:flex;flex-direction:column;gap:8px"><button class="btn sm ' + (c.approved ? '' : 'acc') + '" data-approve="' + c.id + '" data-to="' + (!c.approved) + '">' + (c.approved ? 'Hide' : 'Approve') + '</button>' +
          '<a class="btn sm" href="#/admin/chat/' + c.id + '">Message</a>' +
          (c.approved ? '<button class="btn sm" type="button" data-copy="' + c.id + '" data-name="' + esc(c.full_name || 'Coach') + '">Copy link</button>' : '') +
          (!c.approved ? '<button class="btn sm" data-role-to="player" data-user="' + c.id + '" data-name="' + esc(c.full_name || c.email) + '">Make player</button>' : '') + '</div></div>';
      }
      function playerRow(p) {
        return '<div class="admin-coach"><span class="avatar" style="width:44px;height:44px;border-radius:99px;background:' + grad(p.id) + '">' + esc(initials(p.full_name)) + '</span>' +
          '<div style="flex:1;min-width:0"><b>' + esc(p.full_name || '(no name)') + '</b> <span class="muted small">' + esc(p.email) + '</span>' +
          '<div class="muted small">Joined ' + shortDate(p.created_at) + ' · ' + p.lessons + ' lesson' + (p.lessons == 1 ? '' : 's') + '</div></div>' +
          '<div style="display:flex;flex-direction:column;gap:8px"><button class="btn sm acc" data-role-to="coach" data-user="' + p.id + '" data-name="' + esc(p.full_name || p.email) + '">Make coach</button>' +
          '<a class="btn sm" href="#/admin/chat/' + p.id + '">Message</a></div></div>';
      }
      var players = a.player_list || [];
      render(shell('admin', '<div><h1>Admin</h1><p class="muted" style="margin-top:6px">Only you can see this page.</p></div>' + adminTabs('overview') +
        growthPanel(g) + '<div class="stats"><div class="stat"><div class="muted small">Players</div><div class="v">' + a.players + '</div></div>' +
        '<div class="stat"><div class="muted small">Coaches live</div><div class="v">' + live.length + '</div></div>' +
        '<div class="stat"><div class="muted small">Lessons (done)</div><div class="v">' + a.lessons + ' <span class="muted small">(' + a.lessons_done + ')</span></div></div>' +
        '<div class="stat"><div class="muted small">Padelent share</div><div class="v">' + money(a.revenue_pence) + '</div></div></div>' +
        '<section class="section"><h2>Waiting for approval (' + pending.length + ')</h2><div class="panel">' + (pending.length ? pending.map(coachRow).join('') : '<p class="muted">Nobody waiting.</p>') + '</div></section>' +
        '<section class="section"><h2>Live coaches (' + live.length + ')</h2><div class="panel">' + (live.length ? live.map(coachRow).join('') : '<p class="muted">No live coaches yet.</p>') + '</div></section>' +
        '<section class="section"><h2>Players (' + players.length + ')</h2><p class="muted small" style="margin:-6px 0 4px">A coach who signed up as a player by mistake? Tap Make coach, then ask them to log out and back in.</p><div class="panel">' + (players.length ? players.map(playerRow).join('') : '<p class="muted">No players yet.</p>') + '</div></section>'));
      $$('[data-copy]').forEach(function (b) {
        b.onclick = function () { copyLink(profileUrl(b.getAttribute('data-copy')), b.getAttribute('data-name') + '’s profile link'); };
      });
      $$('[data-role-to]').forEach(function (b) {
        b.onclick = function () {
          var to = b.getAttribute('data-role-to'), name = b.getAttribute('data-name');
          if (!confirm(to === 'coach' ? 'Make ' + name + ' a coach? They will need to log out and back in, then fill in their coach profile.' : 'Make ' + name + ' a player instead of a coach?')) return;
          b.disabled = true;
          rpc('admin_set_role', { p_user: b.getAttribute('data-user'), p_role: to })
            .then(function () { toast(name + (to === 'coach' ? ' is now a coach' : ' is now a player')); pageAdmin(); })
            .catch(function (e) { toast(e.message, true); b.disabled = false; });
        };
      });
      $$('[data-approve]').forEach(function (b) {
        b.onclick = function () {
          b.disabled = true;
          rpc('admin_set_approved', { p_coach: b.getAttribute('data-approve'), p_approved: b.getAttribute('data-to') === 'true' })
            .then(function () { toast(b.getAttribute('data-to') === 'true' ? 'Coach approved' : 'Coach hidden'); pageAdmin(); })
            .catch(function (e) { toast(e.message, true); b.disabled = false; });
        };
      });
    }).catch(function (e) { if (t === navToken) failed('admin', e); });
  }


  function adminTabs(on) {
    return '<div class="tabs"><a href="#/admin" class="' + (on === 'overview' ? 'on' : '') + '">Overview</a>' +
      '<a href="#/admin/messages" class="' + (on === 'messages' ? 'on' : '') + '">Messages<span class="c" data-inbox style="display:none"></span></a></div>';
  }

  function pageAdminMessages() {
    if (!needPlayer()) return;
    if (!me.is_admin) return go('#/');
    var t = ++navToken;
    loading('admin');
    rpc('admin_conversations').then(function (a) {
      if (t !== navToken) return;
      state.inbox = a.unread || 0;
      var aud = 'coaches';
      var counts = { coaches: a.counts.coaches, players: a.counts.players, everyone: a.counts.coaches + a.counts.players };
      render(shell('admin', '<div><h1>Admin</h1></div>' + adminTabs('messages') +
        '<form class="panel composer" id="bf"><h3>Send a broadcast</h3>' +
        '<p class="muted small">Goes to everyone you pick as a message from you, plus an email. Replies come back here as private chats.</p>' +
        '<div class="chips" id="aud">' + [['coaches', 'Coaches'], ['players', 'Players'], ['everyone', 'Everyone']].map(function (x) {
          return '<button type="button" class="chip' + (x[0] === aud ? ' on' : '') + '" data-aud="' + x[0] + '">' + x[1] + ' (' + counts[x[0]] + ')</button>'; }).join('') + '</div>' +
        '<textarea class="in" name="body" rows="7" maxlength="5000" placeholder="Hey guys, hope you are getting on well this week… (or just send a voice note, photo or video)"></textarea>' +
        '<div class="vrec"></div>' +
        '<p class="err" id="e" hidden></p><div class="acts" style="justify-content:flex-end"><button class="btn acc" type="submit">Send broadcast</button></div></form>' +
        '<section class="section"><h2>Conversations</h2>' + (a.threads.length ? '<div class="list">' + a.threads.map(function (th) {
          return '<a class="lrow' + (th.unread > 0 ? ' new' : '') + '" href="#/admin/chat/' + th.user_id + '"><span class="avatar">' + esc(initials(th.full_name)) + '</span>' +
            '<span class="main"><span style="display:flex;gap:10px;align-items:baseline;flex-wrap:wrap"><b>' + esc(th.full_name || th.email) + '</b><span class="muted small">' + (th.role === 'coach' ? 'Coach' : 'Player') + '</span></span>' +
            '<span class="t muted">' + esc(th.last_body) + '</span></span>' +
            '<span class="side"><span class="muted small">' + when(th.last_at) + '</span>' + (th.unread > 0 ? '<span class="st open fresh"><i></i>' + th.unread + ' new</span>' : '') + '</span></a>';
        }).join('') + '</div>' : '<div class="panel muted">No replies yet. When someone replies to a broadcast, it shows up here.</div>') + '</section>' +
        (a.broadcasts.length ? '<section class="section"><h2>Recent broadcasts</h2><div class="panel">' + a.broadcasts.map(function (b) {
          return '<div class="rv"><div class="muted small">' + when(b.created_at) + ' · to ' + b.audience + ' · ' + b.recipients + ' people' + (b.media === 'image' ? ' · 📷 photo' : b.media === 'video' ? ' · 🎬 video' : '') + (b.voice ? ' · 🎙️ voice note' : '') + '</div>' + (b.body ? '<p style="white-space:pre-wrap">' + esc(b.body) + '</p>' : '') + '</div>'; }).join('') + '</div></section>' : '')));
      $$('#aud .chip').forEach(function (b) { b.onclick = function () { aud = b.getAttribute('data-aud'); $$('#aud .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
      var bbtn = $('#bf button[type=submit]');
      function setConfirm() { bbtn.setAttribute('data-confirm', 'Send this to ' + counts[aud] + ' ' + (aud === 'everyone' ? 'people' : aud) + '? They will also get an email.'); }
      setConfirm();
      $$('#aud .chip').forEach(function (b) { b.addEventListener('click', setConfirm); });
      wireComposer($('#bf'), function (body, audio, media) { return rpc('admin_broadcast', withAudio({ p_audience: aud, p_body: body }, audio, media)); },
        function (n) { toast('Sent to ' + n + ' ' + (n === 1 ? 'person' : 'people')); pageAdminMessages(); });
    }).catch(function (e) { if (t === navToken) failed('admin', e); });
  }

  function chatHtml(msgs, mineFn, otherName, otherIni, meIsAdmin) {
    return msgs.map(function (m) {
      var mine = mineFn(m);
      var adminSide = meIsAdmin ? mine : !mine;
      return '<div class="msg' + (adminSide ? ' coach' : '') + '"><span class="avatar' + (adminSide ? ' acc' : '') + '">' + (adminSide ? 'P' : esc(otherIni)) + '</span>' +
        '<div class="bub"><div class="who"><b>' + esc(mine ? 'You' : otherName) + '</b><span class="muted small">' + when(m.created_at) + (m.broadcast ? ' · sent to everyone' : '') + '</span></div>' +
        (m.body ? '<div class="body">' + esc(m.body) + '</div>' : '') +
        (m.media_path && m.media_type === 'image' ? '<a class="chatimg" data-media="' + esc(m.media_path) + '" target="_blank" rel="noopener"><img alt="Photo" loading="lazy"></a>' : '') +
        (m.media_path && m.media_type === 'video' ? '<video class="chatvid" controls playsinline preload="metadata" data-media="' + esc(m.media_path) + '"></video>' : '') +
        (m.audio_path ? '<div class="voice"><span aria-hidden="true">🎙️</span><audio controls preload="metadata" data-voice="' + esc(m.audio_path) + '"></audio></div>' : '') +
        (m.image_url && /^https:\/\//.test(m.image_url) ? '<a class="chatimg" href="' + esc(m.image_url) + '" target="_blank" rel="noopener"><img src="' + esc(m.image_url) + '" alt="How to add Padelent to your home screen" loading="lazy"></a>' : '') +
        '</div></div>';
    }).join('');
  }

  function pageAdminChat(userId) {
    if (!needPlayer()) return;
    if (!me.is_admin) return go('#/');
    var t = ++navToken;
    loading('admin');
    rpc('admin_thread', { p_user: userId }).then(function (th) {
      if (t !== navToken) return;
      if (!th) { render(shell('admin', '<div class="empty"><h2>Not found</h2><a class="btn acc" href="#/admin/messages">Back</a></div>')); return; }
      refreshInbox();
      render(shell('admin', '<a class="back" href="#/admin/messages">‹ Messages</a>' +
        '<div><h1 style="font-size:clamp(26px,4vw,36px)">' + esc(th.full_name || th.email) + '</h1><div class="muted">' + (th.role === 'coach' ? 'Coach' : 'Player') + ' · ' + esc(th.email) + (th.role === 'coach' ? ' · <a href="#/coach/' + th.user_id + '">View profile</a>' : '') + '</div></div>' +
        '<section class="thread">' + (th.messages.length ? chatHtml(th.messages, function (m) { return m.from_admin; }, th.full_name, initials(th.full_name), true) : '<div class="panel muted">No messages yet. Say hello below.</div>') +
        '<form class="panel composer" id="cf"><h3>Message ' + esc(firstName(th.full_name) || 'them') + '</h3><textarea class="in" name="body" rows="4" maxlength="5000"></textarea>' +
        '<div class="vrec"></div><p class="err" id="e" hidden></p><div class="acts" style="justify-content:flex-end"><button class="btn acc" type="submit">Send</button></div></form></section>', { narrow: true }));
      var last = $$('.msg').pop(); if (last) last.scrollIntoView({ block: 'center' });
      hydrateAudio(); hydrateMedia();
      wireComposer($('#cf'), function (body, audio, media) { return rpc('admin_send', withAudio({ p_user: userId, p_body: body }, audio, media)); },
        function () { toast('Sent'); pageAdminChat(userId); });
    }).catch(function (e) { if (t === navToken) failed('admin', e); });
  }

  function pageInbox() {
    if (!needPlayer()) return;
    if (me.is_admin) return go('#/admin/messages');
    var t = ++navToken;
    loading('');
    rpc('my_inbox').then(function (ib) {
      if (t !== navToken) return;
      state.inbox = 0; updateBadges();
      var an = (ib && ib.admin_name) || 'Padelent';
      render(shell('', '<div><h1>Messages</h1><p class="muted" style="margin-top:6px">Your chat with ' + esc(an) + ' from the Padelent team. Lesson chats with coaches are in ' + (me.role === 'coach' ? 'Lessons' : 'My lessons') + '.</p></div>' +
        '<section class="thread">' + (ib.messages.length ? chatHtml(ib.messages, function (m) { return m.mine; }, an + ' · Padelent', 'P', false) : '<div class="panel muted">No messages yet. If you need anything, write to us below.</div>') +
        '<form class="panel composer" id="cf"><h3>Message ' + esc(an) + '</h3><textarea class="in" name="body" rows="4" maxlength="5000" placeholder="Questions, ideas or feedback"></textarea>' +
        '<div class="vrec"></div><p class="err" id="e" hidden></p><div class="acts" style="justify-content:flex-end"><button class="btn acc" type="submit">Send</button></div></form></section>', { narrow: true }));
      var last = $$('.msg').pop(); if (last) last.scrollIntoView({ block: 'center' });
      hydrateAudio(); hydrateMedia();
      wireComposer($('#cf'), function (body, audio, media) { return rpc('send_inbox_message', withAudio({ p_body: body }, audio, media)); },
        function () { toast('Sent to ' + an); pageInbox(); });
    }).catch(function (e) { if (t === navToken) failed('', e); });
  }

  /* ================================================================ router */

  function route() {
    var h = location.hash || '#/';
    var path = h.split('?')[0];
    var m;
    if (path === '#/login') return pageLogin();
    if (path === '#/signup') return pageSignup();
    if (path === '#/forgot') return pageForgot();
    if (path === '#/reset') return pageReset();
    if (path === '#/' || path === '#' || path === '') {
      if (!me) return pageHome(false);
      return go(me.role === 'coach' ? '#/lessons' : '#/home');
    }
    if (path === '#/home') return pageHome(false);
    if (path === '#/coaches') return pageHome(true);
    if ((m = /^#\/coach\/([0-9a-f-]{36})$/.exec(path))) return pageCoach(m[1]);
    if ((m = /^#\/book\/([0-9a-f-]{36})$/.exec(path))) return pageBook(m[1]);
    if ((m = /^#\/space\/([0-9a-f-]{36})$/.exec(path))) return pageSpace(m[1]);
    if ((m = /^#\/review\/([0-9a-f-]{36})\/([0-9a-f-]{36})$/.exec(path))) return pageReview(m[1], m[2]);
    if (path === '#/lessons') return pageLessons();
    if (path === '#/profile') return pageProfile();
    if (path === '#/earnings') return pageEarnings();
    if (path === '#/circle') return pageMyCircle();
    if ((m = /^#\/circle\/([0-9a-f-]{36})$/.exec(path))) return pageCircle(m[1]);
    if (path === '#/payouts') return pagePayouts();
    if ((m = /^#\/paid\/([0-9a-f-]{36})$/.exec(path))) return pagePaid(m[1]);
    if (path === '#/admin') return pageAdmin();
    if (path === '#/admin/messages') return pageAdminMessages();
    if ((m = /^#\/admin\/chat\/([0-9a-f-]{36})$/.exec(path))) return pageAdminChat(m[1]);
    if (path === '#/inbox') return pageInbox();
    go('#/');
  }

  // Home-screen app on iPhone: the app fills the whole screen, but iPhone reports the page height short by
  // the status bar, which left a gap under the bottom bar. Use the real screen height instead.
  (function () {
    // Only when the app really fills the screen: in split screen, a floating window, a folding or dual-screen
    // phone, or an iPad window the screen size is not the app's size, and using it cut the page off.
    function size() {
      var root = document.documentElement, ih = window.innerHeight, iw = window.innerWidth;
      if (!navigator.standalone || !window.screen) { root.style.removeProperty('--apph'); return; }
      var land = iw > ih;
      var sw = land ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
      var h = land ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
      if (Math.abs(sw - iw) > 2 || h < ih || h - ih > 80) { root.style.removeProperty('--apph'); return; }
      root.style.setProperty('--apph', h + 'px');
    }
    size();
    window.addEventListener('orientationchange', function () { setTimeout(size, 300); });
    window.addEventListener('resize', size);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { if (!document.body.classList.contains('kb')) size(); });
  })();

  // iPhone: hide the bottom bar while typing. The app is a fixed frame (the window itself never scrolls),
  // so after the keyboard closes we simply put the window back at the top and everything is in place.
  (function () {
    function typing(el) { return el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|file|button|submit|range)$/i.test(el.type)) || el.isContentEditable); }
    function reset() {
      if (typing(document.activeElement)) return;
      document.body.classList.remove('kb');
      if (document.body.classList.contains('appshell') && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
    }
    document.addEventListener('focusin', function (e) { if (typing(e.target)) document.body.classList.add('kb'); });
    document.addEventListener('focusout', function () { setTimeout(reset, 80); setTimeout(reset, 400); });
    window.addEventListener('hashchange', reset);
    window.addEventListener('pageshow', reset);
    window.addEventListener('scroll', function () { if (!typing(document.activeElement)) setTimeout(reset, 50); }, { passive: true });
    document.addEventListener('visibilitychange', reset);
    document.addEventListener('touchstart', function () { setTimeout(reset, 300); }, { passive: true });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { setTimeout(reset, 100); });
  })();

  function boot() {
    loadRates();
    if (!SB || !KEY) { $app.innerHTML = '<div class="empty"><h2>App not configured</h2></div>'; return; }
    var h = location.hash;
    // Links from our emails (confirm account, reset password) come back with the login in the address.
    if (/access_token=/.test(h)) {
      var q = new URLSearchParams(h.slice(1));
      saveSession({ access_token: q.get('access_token'), refresh_token: q.get('refresh_token'),
        expires_at: Number(q.get('expires_at')) || Math.floor(Date.now() / 1000) + (Number(q.get('expires_in')) || 3600), user: null });
      var type = q.get('type');
      history.replaceState(null, '', location.pathname + (type === 'recovery' ? '#/reset' : (store.get('padelent.next') || '#/')));
      if (type !== 'recovery') store.del('padelent.next');
      if (type === 'signup') setTimeout(function () { toast('Email confirmed. Welcome to Padelent!'); }, 300);
    } else if (/error_description=/.test(h)) {
      var eq = new URLSearchParams(h.slice(1));
      history.replaceState(null, '', location.pathname + '#/login');
      setTimeout(function () { toast(/expired/i.test(eq.get('error_description') || '') ? 'That link has expired. Please try again.' : (eq.get('error_description') || 'That link did not work.'), true); }, 300);
    }
    loadMe().catch(function () {}).then(function () {
      if (session && session.access_token && !(session.user && session.user.email)) {
        raw('GET', '/auth/v1/user', undefined, true).then(function (u) { if (session) { session.user = u; saveSession(session); } }).catch(function () {});
      }
      window.addEventListener('hashchange', route);
      route();
      syncPush();
      refreshNewCount();
      refreshInbox();
    });
  }
  boot();
})();
