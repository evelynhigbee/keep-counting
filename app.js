/* Keep Counting - calorie and macro tracker. All data is stored on this device (localStorage). */
(() => {
'use strict';

// ---------- Helpers ----------
const KEY = 'keepcounting.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const r0 = n => Math.round(n || 0);
const r1 = n => Math.round((n || 0) * 10) / 10;
const fmt = n => r0(n).toLocaleString();
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
const clone = o => JSON.parse(JSON.stringify(o));

const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snacks', 'Snacks']];
const mealName = m => (MEALS.find(x => x[0] === m) || MEALS[3])[1];

const ACTIVITIES = [
  ['Walking, casual (2.5 mph)', 3.0], ['Walking, brisk (3.5 mph)', 4.3], ['Walking, uphill or incline', 6.0],
  ['Running, 5 mph (12 min/mile)', 8.3], ['Running, 6 mph (10 min/mile)', 9.8], ['Running, 7.5 mph (8 min/mile)', 11.8],
  ['Cycling, leisurely', 4.0], ['Cycling, moderate (12-14 mph)', 8.0], ['Stationary bike, moderate', 6.8], ['Spin class', 8.5],
  ['Elliptical', 5.0], ['Stair climber', 9.0], ['Rowing machine, moderate', 7.0],
  ['Swimming laps, moderate', 7.0], ['Strength training, general', 3.5], ['Strength training, vigorous', 6.0],
  ['HIIT / circuit training', 8.0], ['Yoga', 2.5], ['Pilates', 3.0], ['Barre', 3.5], ['Stretching', 2.3],
  ['Hiking', 6.0], ['Dancing', 5.0], ['Zumba / aerobics class', 6.5], ['Basketball, casual', 6.0],
  ['Pickleball', 4.5], ['Tennis, singles', 8.0], ['Volleyball, casual', 4.0], ['Soccer, casual', 7.0],
  ['Skiing, downhill', 5.3], ['Rock climbing / bouldering', 7.5], ['Jump rope', 11.0],
  ['Housework, vigorous cleaning', 3.5], ['Yard work / gardening', 4.0], ['Moving or carrying boxes', 6.0]
];
const LEVELS = [
  [1.2, 'Sedentary', 'Desk job, little exercise'], [1.375, 'Lightly active', 'Exercise 1-3 days a week'],
  [1.55, 'Moderately active', 'Exercise 3-5 days a week'], [1.725, 'Very active', 'Hard exercise 6-7 days a week']
];
const RATES = [[2, 'Lose 2 lb a week'], [1.5, 'Lose 1.5 lb a week'], [1, 'Lose 1 lb a week'], [0.5, 'Lose 0.5 lb a week'],
  [0, 'Maintain weight'], [-0.5, 'Gain 0.5 lb a week'], [-1, 'Gain 1 lb a week']];

// ---------- State ----------
const blank = () => ({ v: 1, profile: null, goals: null, foods: {}, recent: [], favs: [], barcodes: {}, log: {}, recipes: {}, weights: [], settings: { usdaKey: '', autoGoals: true } });
let S;
function load() {
  try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch (e) { S = blank(); }
  S.settings = Object.assign(blank().settings, S.settings || {});
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Could not save. Phone storage may be full.'); }
}

// ---------- Dates ----------
const dkey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dparse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = dparse(k); d.setDate(d.getDate() + n); return dkey(d); };
const today = () => dkey(new Date());
let cur = today();
function dayLabel(k) {
  const t = today();
  if (k === t) return 'Today';
  if (k === addDays(t, -1)) return 'Yesterday';
  if (k === addDays(t, 1)) return 'Tomorrow';
  return dparse(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
const peekDay = k => S.log[k] || { entries: [], ex: [] };
function day(k) { if (!S.log[k]) S.log[k] = { entries: [], ex: [] }; return S.log[k]; }
function totals(k) {
  const d = peekDay(k), t = { cal: 0, p: 0, c: 0, f: 0, ex: 0, n: d.entries.length };
  d.entries.forEach(e => { t.cal += e.cal; t.p += e.p; t.c += e.c; t.f += e.f; });
  d.ex.forEach(x => { t.ex += x.cal; });
  return t;
}
function guessMeal() {
  const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
  if (h < 10.5) return 'breakfast';
  if (h < 14.5) return 'lunch';
  if (h >= 17 && h < 21) return 'dinner';
  return 'snacks';
}
function currentWeight() {
  if (S.weights.length) return [...S.weights].sort((a, b) => a.date < b.date ? -1 : 1).pop().lb;
  return S.profile ? S.profile.weightLb : 150;
}

// ---------- Goals ----------
function calcGoals(p, split) {
  split = split || (S.goals && S.goals.split) || { p: 30, c: 40, f: 30 };
  const kg = p.weightLb * 0.453592, cm = p.heightIn * 2.54;
  const bmr = 10 * kg + 6.25 * cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  const tdee = bmr * p.activity;
  const floor = p.sex === 'male' ? 1500 : 1200;
  let cal = tdee - p.rate * 500;
  const floored = cal < floor;
  cal = Math.round(Math.max(floor, cal) / 10) * 10;
  return { cal, tdee: Math.round(tdee), floored, split, ...macroGrams(cal, split) };
}
const macroGrams = (cal, s) => ({ p: Math.round(cal * s.p / 400), c: Math.round(cal * s.c / 400), f: Math.round(cal * s.f / 900) });

// ---------- Toast ----------
let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ''}`;
  if (undo) t.querySelector('button').onclick = () => { undo(); t.classList.remove('show'); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undo ? 5000 : 2600);
}

// ---------- Sheets ----------
const stack = [];
function openSheet(html, opt = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="backdrop"></div><div class="sheet${opt.full ? ' full' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(wrap);
  stack.push({ wrap, onClose: opt.onClose });
  document.body.classList.add('locked');
  wrap.querySelector('.backdrop').onclick = () => closeSheet();
  wrap.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  return wrap.querySelector('.sheet');
}
function closeSheet() {
  const t = stack.pop();
  if (!t) return;
  try { t.onClose && t.onClose(); } catch (e) { /* ignore */ }
  t.wrap.classList.remove('open');
  setTimeout(() => t.wrap.remove(), 260);
  if (!stack.length) document.body.classList.remove('locked');
}
const closeTo = n => { while (stack.length > n) closeSheet(); };
const head = (title, left = 'Cancel', right = '') =>
  `<div class="sh-head"><button class="link" type="button" data-close>${esc(left)}</button><h2>${esc(title)}</h2>${right || '<span></span>'}</div>`;

// ---------- Foods ----------
function mkFood(id, name, brand, src, per100, extra) {
  const sv = [...extra, { label: '100 g', g: 100 }, { label: '1 oz (28 g)', g: 28.35 }, { label: 'gram', g: 1 }];
  return {
    id, name, brand: brand || '', src, def: 0,
    servings: sv.map(s => ({ label: s.label, cal: per100.cal * s.g / 100, p: per100.p * s.g / 100, c: per100.c * s.g / 100, f: per100.f * s.g / 100 }))
  };
}
function niceName(s) {
  s = String(s || '').trim();
  if (s && s === s.toUpperCase()) s = s.toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function usdaFood(f) {
  const L = f.foodNutrients || [];
  const isE = n => /^energy/i.test(n.nutrientName || '');
  let e = L.find(n => isE(n) && String(n.unitName).toUpperCase() === 'KCAL');
  let cal = e ? e.value : null;
  if (cal == null) { const k = L.find(n => isE(n) && /kj/i.test(n.unitName || '')); if (k) cal = k.value / 4.184; }
  if (cal == null) return null;
  const g = nums => { const n = L.find(x => nums.includes(String(x.nutrientNumber))); return n ? (n.value || 0) : 0; };
  const per100 = { cal, p: g(['203']), c: g(['205']), f: g(['204']) };
  const extra = [];
  if (f.servingSize && /^(g|grm|ml|mlt)$/i.test(f.servingSizeUnit || '')) {
    const hs = f.householdServingFullText ? `${f.householdServingFullText} (${r0(f.servingSize)} g)` : `1 serving (${r0(f.servingSize)} g)`;
    extra.push({ label: hs, g: f.servingSize });
  }
  (f.foodMeasures || []).forEach(m => {
    if (m.gramWeight && m.disseminationText && !/not specified/i.test(m.disseminationText) && extra.length < 6)
      extra.push({ label: `${m.disseminationText} (${r0(m.gramWeight)} g)`, g: m.gramWeight });
  });
  return mkFood('usda:' + f.fdcId, niceName(f.description), niceName(f.brandName || f.brandOwner || ''), 'usda', per100, extra);
}
function offFood(p) {
  const n = p.nutriments || {};
  let cal = n['energy-kcal_100g'];
  if (cal == null && n.energy_100g != null) cal = n.energy_100g / 4.184;
  if (cal == null || !p.product_name) return null;
  const per100 = { cal: +cal, p: +(n.proteins_100g || 0), c: +(n.carbohydrates_100g || 0), f: +(n.fat_100g || 0) };
  const extra = [];
  const q = parseFloat(p.serving_quantity);
  if (q > 0) extra.push({ label: p.serving_size ? `1 serving, ${p.serving_size}` : `1 serving (${r0(q)} g)`, g: q });
  return mkFood('off:' + p.code, p.product_name, p.brands ? String(p.brands).split(',')[0].trim() : '', 'off', per100, extra);
}
async function usdaSearch(q, signal, branded) {
  const key = S.settings.usdaKey || 'DEMO_KEY';
  const types = branded ? 'Branded' : 'Foundation,SR Legacy,Survey (FNDDS)';
  const u = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&pageSize=15&dataType=${encodeURIComponent(types)}`;
  const r = await fetch(u, { signal });
  if (r.status === 429) throw new Error('limit');
  if (!r.ok) throw new Error('usda');
  const j = await r.json();
  return (j.foods || []).map(usdaFood).filter(Boolean);
}
async function offSearch(q, signal) {
  const u = `https://us.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=15&fields=code,product_name,brands,nutriments,serving_size,serving_quantity`;
  const r = await fetch(u, { signal });
  if (!r.ok) throw new Error('off');
  const j = await r.json();
  return (j.products || []).map(offFood).filter(Boolean);
}
async function barcodeLookup(code) {
  code = String(code).replace(/\D/g, '');
  if (S.barcodes[code] && S.foods[S.barcodes[code]]) return S.foods[S.barcodes[code]];
  if (S.foods['off:' + code]) return S.foods['off:' + code];
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=code,product_name,brands,nutriments,serving_size,serving_quantity`);
    if (r.ok) { const j = await r.json(); if (j.status === 1 && j.product) { j.product.code = j.product.code || code; const f = offFood(j.product); if (f) return f; } }
  } catch (e) { /* try USDA next */ }
  try {
    const list = await usdaSearch(code, undefined, true);
    if (list.length) return list[0];
  } catch (e) { /* none */ }
  return null;
}
function remember(food, sIdx, qty) {
  food.def = sIdx; food.lastQty = qty;
  S.foods[food.id] = food;
  S.recent = [food.id, ...S.recent.filter(x => x !== food.id)].slice(0, 50);
}
function detailText(s, qty) {
  if (s.label === 'gram') return `${r1(qty)} g`;
  if (qty === 1) return s.label;
  return `${r1(qty)} × ${s.label}`;
}
function entryFrom(food, sIdx, qty) {
  const s = food.servings[sIdx] || food.servings[0];
  return { id: uid(), name: food.name, detail: detailText(s, qty), cal: s.cal * qty, p: s.p * qty, c: s.c * qty, f: s.f * qty, foodId: food.id, sIdx, qty };
}
const defQty = (food, sIdx) => food.lastQty && food.def === sIdx ? food.lastQty : (food.servings[sIdx] && food.servings[sIdx].label === 'gram' ? 100 : 1);
const srcTag = f => ({ usda: 'USDA', off: 'Product', custom: 'Mine', recipe: 'Recipe' }[f.src] || '');
function foodRow(f, i) {
  const s = f.servings[f.def || 0] || f.servings[0];
  const sub = [f.brand, s && s.label !== 'gram' ? s.label : ''].filter(Boolean).join(' · ');
  return `<button class="row" type="button" data-i="${i}"><div class="main"><div class="name">${esc(f.name)}${f.src === 'recipe' || f.src === 'custom' ? `<span class="tag">${srcTag(f)}</span>` : ''}</div><div class="sub">${esc(sub)}</div></div><div class="cal">${s ? fmt(s.cal) : ''}</div></button>`;
}

// ---------- Add food: search ----------
const ICON = {
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 8v8M11 8v8M14 8v8M17 8v8"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  run: '<svg viewBox="0 0 24 24"><circle cx="14" cy="4.5" r="2"/><path d="M8 21l3-6 3 2v4M6 12l3-4 4 1 3 4h3M11 15l-1-4"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'
};

function openSearch(opts) {
  opts.base = stack.length;
  const title = opts.pick ? 'Add ingredient' : 'Add to ' + mealName(opts.meal);
  const sh = openSheet(`${head(title)}
    <div class="searchbox">${ICON.search}<input class="in" id="q" type="search" placeholder="Search foods" autocomplete="off" autocorrect="off" enterkeyhint="search"></div>
    <div class="quick3">
      <button type="button" data-a="scan">${ICON.scan}Scan barcode</button>
      <button type="button" data-a="manual">${ICON.pen}Manual entry</button>
      ${opts.pick ? '<button type="button" data-a="recipes">' + ICON.star + 'My foods</button>' : '<button type="button" data-a="ex">' + ICON.run + 'Exercise</button>'}
    </div>
    <div id="res"></div>`, { full: true });
  const q = $('#q', sh), res = $('#res', sh);
  let list = [], ctrl, seq = 0, timer;
  const bindRows = () => $$('.row', res).forEach(b => b.onclick = () => openFood(list[+b.dataset.i], opts));
  const local = term => {
    const toks = term.toLowerCase().split(/\s+/).filter(Boolean);
    return Object.values(S.foods).filter(f => toks.every(t => (f.name + ' ' + f.brand).toLowerCase().includes(t)))
      .sort((a, b) => (S.recent.indexOf(a.id) + 1 || 999) - (S.recent.indexOf(b.id) + 1 || 999)).slice(0, 8);
  };
  function idle() {
    const favs = S.favs.map(id => S.foods[id]).filter(Boolean);
    const rec = S.recent.map(id => S.foods[id]).filter(f => f && !S.favs.includes(f.id)).slice(0, 25);
    list = [...favs, ...rec];
    let h = '';
    if (favs.length) h += `<div class="group-title">Favorites</div><div class="rows">${favs.map((f, i) => foodRow(f, i)).join('')}</div>`;
    if (rec.length) h += `<div class="group-title">Recent</div><div class="rows">${rec.map((f, i) => foodRow(f, i + favs.length)).join('')}</div>`;
    if (!h) h = '<div class="status">Search for a food, scan a barcode, or add one manually. Foods you log will show up here for quick access.</div>';
    res.innerHTML = h; bindRows();
  }
  function render(groups, pending, errs) {
    list = []; let h = '';
    groups.forEach(([t, arr]) => {
      if (!arr.length) return;
      h += `<div class="group-title">${t}</div><div class="rows">${arr.map(f => { list.push(f); return foodRow(f, list.length - 1); }).join('')}</div>`;
    });
    if (pending) h += '<div class="status">Searching food databases...</div>';
    if (!pending && !list.length) h += '<div class="status">No matches. Try fewer words, or use Manual entry.</div>';
    if (errs.length) h += `<div class="status small">${esc(errs.join(' '))}</div>`;
    res.innerHTML = h; bindRows();
  }
  async function run(term) {
    const my = ++seq;
    if (ctrl) ctrl.abort();
    ctrl = new AbortController();
    const mine = local(term), errs = [];
    let gen = [], br = [], done = 0;
    const paint = () => { if (my === seq) render([['My foods', mine], ['Common foods (USDA)', gen], ['Packaged products', br]], done < 2, errs); };
    paint();
    const fin = () => { done++; paint(); };
    usdaSearch(term, ctrl.signal).then(a => { gen = a.slice(0, 12); }).catch(e => {
      if (e.name !== 'AbortError') errs.push(e.message === 'limit' ? 'USDA search limit reached for now. Add your free USDA key in Settings for more searches.' : 'USDA search is unavailable right now.');
    }).finally(fin);
    offSearch(term, ctrl.signal).then(a => { br = a.slice(0, 12); }).catch(e => {
      if (e.name !== 'AbortError') errs.push('Product search is unavailable right now.');
    }).finally(fin);
  }
  q.addEventListener('input', () => {
    clearTimeout(timer);
    const term = q.value.trim();
    if (!term) { seq++; if (ctrl) ctrl.abort(); idle(); return; }
    render([['My foods', local(term)]], true, []);
    timer = setTimeout(() => run(term), 500);
  });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(timer); const t = q.value.trim(); if (t) run(t); q.blur(); } });
  $('[data-a="scan"]', sh).onclick = () => openScanner(opts);
  $('[data-a="manual"]', sh).onclick = () => openManual(opts);
  const ex = $('[data-a="ex"]', sh); if (ex) ex.onclick = () => { closeTo(opts.base); openExercise(); };
  const rb = $('[data-a="recipes"]', sh); if (rb) rb.onclick = () => { q.value = ''; idle(); };
  idle();
}

// ---------- Food detail ----------
function openFood(food, opts) {
  const entry = opts.entry;
  let sIdx = entry ? entry.sIdx : (food.def || 0);
  if (!food.servings[sIdx]) sIdx = 0;
  let qty = entry ? entry.qty : defQty(food, sIdx);
  let meal = entry ? entry.meal : (opts.meal || guessMeal());
  const fav = () => S.favs.includes(food.id);
  const starBtn = `<button class="star${fav() ? ' on' : ''}" type="button" id="favBtn" aria-label="Favorite">${ICON.star}</button>`;
  const sh = openSheet(`${head(entry ? 'Edit entry' : (opts.pick ? 'Ingredient' : 'Add food'), 'Back', opts.pick ? '' : starBtn)}
    <div class="food-hero"><h3>${esc(food.name)}</h3>${food.brand ? `<div class="sub">${esc(food.brand)}</div>` : ''}</div>
    <div class="big-cal" id="fc">0</div><div class="mute small" style="text-align:center">calories</div>
    <div class="macro-pills">
      <div><b id="fp">0</b><span><i class="dot" style="background:var(--pro)"></i>Protein g</span></div>
      <div><b id="fcb">0</b><span><i class="dot" style="background:var(--carb)"></i>Carbs g</span></div>
      <div><b id="ff">0</b><span><i class="dot" style="background:var(--fat)"></i>Fat g</span></div>
    </div>
    <div class="grid2">
      <label class="f"><span>Amount</span><input class="in" id="qty" inputmode="decimal" value="${r1(qty)}"></label>
      <label class="f"><span>Serving</span><select class="in" id="sv">${food.servings.map((s, i) => `<option value="${i}"${i === sIdx ? ' selected' : ''}>${esc(s.label === 'gram' ? 'grams' : s.label)}</option>`).join('')}</select></label>
    </div>
    ${opts.pick ? '' : `<label class="f"><span>Meal</span><div class="seg" id="mealSeg">${MEALS.map(([k, n]) => `<button type="button" data-m="${k}" class="${k === meal ? 'on' : ''}">${n}</button>`).join('')}</div></label>`}
    <button class="btn" type="button" id="go"></button>
    ${entry ? '<div class="btn-row"><button class="btn danger" type="button" id="del">Remove from log</button></div>' : ''}`);
  const upd = () => {
    const s = food.servings[sIdx];
    $('#fc', sh).textContent = fmt(s.cal * qty);
    $('#fp', sh).textContent = r1(s.p * qty);
    $('#fcb', sh).textContent = r1(s.c * qty);
    $('#ff', sh).textContent = r1(s.f * qty);
    $('#go', sh).textContent = entry ? 'Save changes' : opts.pick ? 'Add to recipe' : 'Add to ' + mealName(meal);
  };
  $('#qty', sh).addEventListener('input', e => { qty = Math.max(0, num(e.target.value)); upd(); });
  $('#sv', sh).addEventListener('change', e => {
    const was = food.servings[sIdx].label === 'gram';
    sIdx = +e.target.value;
    const isG = food.servings[sIdx].label === 'gram';
    if (isG && !was) qty = 100; else if (!isG && was) qty = 1;
    $('#qty', sh).value = r1(qty); upd();
  });
  const seg = $('#mealSeg', sh);
  if (seg) seg.onclick = e => { const b = e.target.closest('button'); if (!b) return; meal = b.dataset.m; $$('button', seg).forEach(x => x.classList.toggle('on', x === b)); upd(); };
  const fb = $('#favBtn', sh);
  if (fb) fb.onclick = () => {
    if (fav()) S.favs = S.favs.filter(x => x !== food.id);
    else { S.favs = [food.id, ...S.favs]; S.foods[food.id] = S.foods[food.id] || food; }
    fb.classList.toggle('on', fav()); save(); renderToday();
    toast(fav() ? 'Added to favorites' : 'Removed from favorites');
  };
  $('#go', sh).onclick = () => {
    if (!(qty > 0)) { toast('Enter an amount above zero'); return; }
    remember(food, sIdx, qty);
    const e = entryFrom(food, sIdx, qty);
    if (opts.pick) { save(); closeTo(opts.base); opts.pick(e); return; }
    const date = opts.date || cur;
    const d = day(date);
    if (entry) { e.id = entry.id; e.meal = meal; const i = d.entries.findIndex(x => x.id === entry.id); if (i > -1) d.entries[i] = e; else d.entries.push(e); }
    else { e.meal = meal; d.entries.push(e); }
    save(); closeTo(0); renderToday();
    toast(entry ? 'Entry updated' : `Added to ${mealName(meal)}`);
  };
  const del = $('#del', sh);
  if (del) del.onclick = () => removeEntry(opts.date || cur, entry.id);
  upd();
}
function removeEntry(date, id) {
  const d = day(date), i = d.entries.findIndex(x => x.id === id);
  if (i < 0) return;
  const [gone] = d.entries.splice(i, 1);
  save(); closeTo(0); renderToday();
  toast(`Removed ${gone.name}`, () => { day(date).entries.splice(i, 0, gone); save(); renderToday(); });
}

// ---------- Manual entry ----------
function openManual(opts, barcode) {
  const sh = openSheet(`${head(opts.pick ? 'New ingredient' : 'Manual entry', 'Back')}
    <label class="f"><span>Food name</span><input class="in" id="mn" placeholder="e.g. Homemade granola" autocomplete="off"></label>
    <div class="grid2">
      <label class="f"><span>Brand (optional)</span><input class="in" id="mb" autocomplete="off"></label>
      <label class="f"><span>Serving size</span><input class="in" id="ms" value="1 serving" autocomplete="off"></label>
    </div>
    <label class="f"><span>Calories per serving</span><input class="in" id="mc" inputmode="decimal" placeholder="0"></label>
    <div class="grid3">
      <label class="f"><span>Protein g</span><input class="in" id="mp" inputmode="decimal" placeholder="0"></label>
      <label class="f"><span>Carbs g</span><input class="in" id="mcb" inputmode="decimal" placeholder="0"></label>
      <label class="f"><span>Fat g</span><input class="in" id="mf" inputmode="decimal" placeholder="0"></label>
    </div>
    <label class="f"><span>Barcode (optional)</span><input class="in" id="mbc" inputmode="numeric" value="${esc(barcode || '')}" placeholder="Saves this food for future scans"></label>
    <p class="mute small">Saved to My Foods so you can find it again by searching.</p>
    <button class="btn" type="button" id="msave">${opts.pick ? 'Add to recipe' : 'Save and add to ' + esc(mealName(opts.meal || guessMeal()))}</button>`);
  $('#msave', sh).onclick = () => {
    const name = $('#mn', sh).value.trim();
    if (!name) { toast('Give the food a name'); $('#mn', sh).focus(); return; }
    const s = { label: $('#ms', sh).value.trim() || '1 serving', cal: num($('#mc', sh).value), p: num($('#mp', sh).value), c: num($('#mcb', sh).value), f: num($('#mf', sh).value) };
    const food = { id: 'my:' + uid(), name, brand: $('#mb', sh).value.trim(), src: 'custom', def: 0, servings: [s] };
    const bc = $('#mbc', sh).value.replace(/\D/g, '');
    if (bc) S.barcodes[bc] = food.id;
    remember(food, 0, 1);
    const e = entryFrom(food, 0, 1);
    if (opts.pick) { save(); closeTo(opts.base); opts.pick(e); return; }
    e.meal = opts.meal || guessMeal();
    day(opts.date || cur).entries.push(e);
    save(); closeTo(0); renderToday();
    toast(`Added to ${mealName(e.meal)}`);
  };
  setTimeout(() => $('#mn', sh).focus(), 300);
}

// ---------- Barcode scanner ----------
let libPromise;
function loadScanner() {
  if (window.Html5Qrcode) return Promise.resolve();
  if (!libPromise) libPromise = new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = 'vendor/html5-qrcode.min.js'; s.onload = ok; s.onerror = () => { libPromise = null; bad(new Error('load')); };
    document.head.appendChild(s);
  });
  return libPromise;
}
function openScanner(opts) {
  let scanner = null, busy = false;
  const stop = () => { if (scanner) { const s = scanner; scanner = null; try { s.stop().then(() => s.clear()).catch(() => {}); } catch (e) { /* ignore */ } } };
  const sh = openSheet(`${head('Scan barcode', 'Back')}
    <div id="reader"></div>
    <div class="status" id="scanStatus">Starting camera...</div>
    <div class="grid2" style="align-items:end">
      <label class="f" style="margin:0"><span>Or type the barcode</span><input class="in" id="bcIn" inputmode="numeric" placeholder="e.g. 041196910759"></label>
      <button class="btn soft" type="button" id="bcGo">Look up</button>
    </div>
    <label class="btn ghost" style="margin-top:10px">Scan from a photo<input type="file" accept="image/*" capture="environment" id="bcFile" hidden></label>`, { onClose: stop });
  const status = $('#scanStatus', sh);
  async function found(code) {
    if (busy) return; busy = true;
    stop();
    status.textContent = `Found ${code}. Looking it up...`;
    const food = await barcodeLookup(code);
    if (food) { closeSheet(); openFood(food, opts); }
    else {
      status.innerHTML = `No product found for ${esc(code)}. You can add it yourself and it will be recognized next time.<div class="btn-row"><button class="btn" type="button" id="toManual">Add it manually</button></div>`;
      $('#toManual', sh).onclick = () => { closeSheet(); openManual(opts, code); };
      busy = false;
    }
  }
  $('#bcGo', sh).onclick = () => { const v = $('#bcIn', sh).value.replace(/\D/g, ''); if (v.length >= 6) found(v); else toast('Enter the full barcode number'); };
  $('#bcFile', sh).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    status.textContent = 'Reading photo...';
    try {
      await loadScanner(); stop();
      const H = window.Html5Qrcode, F = window.Html5QrcodeSupportedFormats;
      const fileScanner = new H('reader', { verbose: false, formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128] });
      const code = await fileScanner.scanFile(file, false);
      found(code);
    } catch (err) { status.textContent = 'Could not find a barcode in that photo. Try again closer, with good light.'; }
  };
  loadScanner().then(() => {
    if (!sh.isConnected) return;
    const H = window.Html5Qrcode, F = window.Html5QrcodeSupportedFormats;
    scanner = new H('reader', { verbose: false, formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128], experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
    return scanner.start({ facingMode: 'environment' },
      { fps: 12, qrbox: (w, h) => ({ width: Math.floor(Math.min(w * 0.85, 320)), height: Math.floor(Math.min(h * 0.45, 150)) }) },
      code => found(code), () => {})
      .then(() => { status.textContent = 'Point the camera at the barcode.'; })
      .catch(() => { scanner = null; status.textContent = 'Camera unavailable. Allow camera access for this app in Settings, or type the barcode or use a photo below.'; });
  }).catch(() => { status.textContent = 'Scanner could not load. Type the barcode below instead.'; });
}

// ---------- Exercise ----------
function openExercise(existing) {
  let idx = existing ? Math.max(0, ACTIVITIES.findIndex(a => a[0] === existing.name)) : 1;
  let min = existing ? existing.min : 30;
  const lb = currentWeight();
  const calc = () => Math.round(ACTIVITIES[idx][1] * lb * 0.453592 * min / 60);
  const sh = openSheet(`${head(existing ? 'Edit exercise' : 'Log exercise')}
    <label class="f"><span>Activity</span><select class="in" id="xa">${ACTIVITIES.map((a, i) => `<option value="${i}"${i === idx ? ' selected' : ''}>${esc(a[0])}</option>`).join('')}</select></label>
    <label class="f"><span>Minutes</span><input class="in" id="xm" inputmode="numeric" value="${min}"></label>
    <div class="big-cal" id="xc">0</div><div class="mute small" style="text-align:center;margin-bottom:16px">calories burned, estimated for ${r0(lb)} lb<br>These are added back to today's budget.</div>
    <button class="btn" type="button" id="xgo">${existing ? 'Save changes' : 'Add exercise'}</button>
    ${existing ? '<div class="btn-row"><button class="btn danger" type="button" id="xdel">Remove</button></div>' : ''}`);
  const upd = () => { $('#xc', sh).textContent = fmt(calc()); };
  $('#xa', sh).onchange = e => { idx = +e.target.value; upd(); };
  $('#xm', sh).oninput = e => { min = Math.max(0, num(e.target.value)); upd(); };
  $('#xgo', sh).onclick = () => {
    if (!(min > 0)) { toast('Enter minutes above zero'); return; }
    const d = day(cur), x = { id: existing ? existing.id : uid(), name: ACTIVITIES[idx][0], min, cal: calc() };
    if (existing) { const i = d.ex.findIndex(e => e.id === existing.id); if (i > -1) d.ex[i] = x; } else d.ex.push(x);
    save(); closeTo(0); renderToday(); toast(existing ? 'Exercise updated' : `Logged ${fmt(x.cal)} calories burned`);
  };
  const del = $('#xdel', sh);
  if (del) del.onclick = () => {
    const d = day(cur), i = d.ex.findIndex(e => e.id === existing.id); if (i < 0) return;
    const [gone] = d.ex.splice(i, 1); const date = cur;
    save(); closeTo(0); renderToday();
    toast('Exercise removed', () => { day(date).ex.splice(i, 0, gone); save(); renderToday(); });
  };
  upd();
}

// ---------- Today ----------
function ringSVG(frac) {
  const r = 76, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<svg viewBox="0 0 172 172"><circle class="track" cx="86" cy="86" r="${r}" fill="none"/><circle class="prog" cx="86" cy="86" r="${r}" fill="none" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}"/></svg>`;
}
function macroRow(label, color, val, goal) {
  const pct = goal ? Math.min(100, val / goal * 100) : 0;
  return `<div class="mrow"><div class="mtop"><span><i class="dot" style="background:${color}"></i>${label}</span><span><b>${r0(val)}</b> / ${r0(goal)} g</span></div><div class="bar"><i style="width:${pct}%;background:${color}"></i></div></div>`;
}
function renderToday() {
  $('#dateLabel').textContent = dayLabel(cur);
  const v = $('#view-today');
  if (!S.profile || !S.goals) {
    v.innerHTML = `<div class="welcome"><h2>Welcome to Keep Counting</h2><p>Enter a few details and the app will set your daily calorie, protein, carb, and fat targets.</p><button class="btn" type="button" id="setup">Set up my goals</button></div>`;
    $('#setup').onclick = openProfile;
    return;
  }
  const g = S.goals, t = totals(cur), d = peekDay(cur);
  const budget = g.cal + t.ex, left = budget - t.cal, over = left < 0;
  const favs = S.favs.map(id => S.foods[id]).filter(Boolean);
  v.innerHTML = `
    <div class="card">
      <div class="summary">
        <div class="ring${over ? ' over' : ''}">${ringSVG(budget ? t.cal / budget : 0)}<div class="ring-center"><div class="ring-num">${fmt(Math.abs(left))}</div><div class="ring-lbl">${over ? 'over' : 'remaining'}</div></div></div>
        <div class="eq">
          <div><span class="mute">Goal</span><b>${fmt(g.cal)}</b></div>
          <div><span class="mute">Food</span><b>− ${fmt(t.cal)}</b></div>
          <div><span class="mute">Exercise</span><b>+ ${fmt(t.ex)}</b></div>
          <div class="tot"><span>${over ? 'Over' : 'Remaining'}</span><b>${fmt(Math.abs(left))}</b></div>
        </div>
      </div>
      <div class="macros">${macroRow('Protein', 'var(--pro)', t.p, g.p)}${macroRow('Carbs', 'var(--carb)', t.c, g.c)}${macroRow('Fat', 'var(--fat)', t.f, g.f)}</div>
    </div>
    <div class="card">
      <div class="card-head"><h3>Quick add</h3></div>
      ${favs.length ? `<div class="chips">${favs.map((f, i) => { const s = f.servings[f.def || 0] || f.servings[0]; const q = defQty(f, f.def || 0); return `<button class="chip" type="button" data-q="${i}"><b>${esc(f.name)}</b><span>${fmt(s.cal * q)} cal · ${esc(detailText(s, q))}</span></button>`; }).join('')}</div><p class="mute small" style="margin:8px 0 0">Tap to log to ${mealName(guessMeal())}.</p>`
        : '<div class="empty">Tap the star on any food to pin it here for one-tap logging.</div>'}
    </div>
    ${MEALS.map(([k, n]) => {
      const es = d.entries.filter(e => e.meal === k), sum = es.reduce((a, e) => a + e.cal, 0);
      return `<div class="card"><div class="card-head"><h3>${n}</h3><span class="kcal">${es.length ? fmt(sum) + ' cal' : ''}</span><button class="add-mini" type="button" data-add="${k}" aria-label="Add to ${n}">${ICON.plus}</button></div>
        <div class="rows">${es.length ? es.map(e => `<button class="row" type="button" data-e="${e.id}"><div class="main"><div class="name">${esc(e.name)}</div><div class="sub">${esc(e.detail)} · P ${r0(e.p)} C ${r0(e.c)} F ${r0(e.f)}</div></div><div class="cal">${fmt(e.cal)}</div></button>`).join('') : '<div class="empty">Nothing logged yet</div>'}</div></div>`;
    }).join('')}
    <div class="card"><div class="card-head"><h3>Exercise</h3><span class="kcal">${d.ex.length ? '+' + fmt(t.ex) + ' cal' : ''}</span><button class="add-mini" type="button" id="addEx" aria-label="Add exercise">${ICON.plus}</button></div>
      <div class="rows">${d.ex.length ? d.ex.map(x => `<button class="row" type="button" data-x="${x.id}"><div class="main"><div class="name">${esc(x.name)}</div><div class="sub">${r0(x.min)} min</div></div><div class="cal">${fmt(x.cal)}</div></button>`).join('') : '<div class="empty">No exercise logged</div>'}</div></div>`;
  $$('[data-add]', v).forEach(b => b.onclick = () => openSearch({ meal: b.dataset.add }));
  $$('[data-e]', v).forEach(b => b.onclick = () => {
    const e = peekDay(cur).entries.find(x => x.id === b.dataset.e); if (!e) return;
    const food = S.foods[e.foodId] || { id: e.foodId || 'tmp:' + e.id, name: e.name, brand: '', src: 'custom', def: 0, servings: [{ label: e.detail, cal: e.cal / (e.qty || 1), p: e.p / (e.qty || 1), c: e.c / (e.qty || 1), f: e.f / (e.qty || 1) }] };
    const en = Object.assign({}, e); if (!S.foods[e.foodId]) en.sIdx = 0;
    openFood(food, { entry: en, date: cur });
  });
  $$('[data-x]', v).forEach(b => b.onclick = () => { const x = peekDay(cur).ex.find(y => y.id === b.dataset.x); if (x) openExercise(x); });
  $('#addEx', v).onclick = () => openExercise();
  $$('[data-q]', v).forEach(b => b.onclick = () => {
    const f = favs[+b.dataset.q], sIdx = f.def || 0, q = defQty(f, sIdx), meal = guessMeal(), date = cur;
    const e = entryFrom(f, sIdx, q); e.meal = meal;
    day(date).entries.push(e); remember(f, sIdx, q); save(); renderToday();
    toast(`Added ${f.name} to ${mealName(meal)}`, () => { const dd = day(date); dd.entries = dd.entries.filter(x => x.id !== e.id); save(); renderToday(); });
  });
}

// ---------- Profile / goals ----------
function openProfile() {
  const p = S.profile || { sex: 'female', age: 25, heightIn: 65, weightLb: 150, activity: 1.375, rate: 1, goalLb: '' };
  const sh = openSheet(`${head('Your goals')}
    <label class="f"><span>Sex (used for the calorie formula)</span><div class="seg" id="pSex"><button type="button" data-v="female" class="${p.sex === 'female' ? 'on' : ''}">Female</button><button type="button" data-v="male" class="${p.sex === 'male' ? 'on' : ''}">Male</button></div></label>
    <div class="grid3">
      <label class="f"><span>Age</span><input class="in" id="pAge" inputmode="numeric" value="${p.age}"></label>
      <label class="f"><span>Height ft</span><input class="in" id="pFt" inputmode="numeric" value="${Math.floor(p.heightIn / 12)}"></label>
      <label class="f"><span>in</span><input class="in" id="pIn" inputmode="decimal" value="${r1(p.heightIn % 12)}"></label>
    </div>
    <div class="grid2">
      <label class="f"><span>Current weight (lb)</span><input class="in" id="pW" inputmode="decimal" value="${r1(p.weightLb)}"></label>
      <label class="f"><span>Goal weight (optional)</span><input class="in" id="pG" inputmode="decimal" value="${p.goalLb || ''}"></label>
    </div>
    <label class="f"><span>Activity level, not counting logged exercise</span><select class="in" id="pAct">${LEVELS.map(l => `<option value="${l[0]}"${l[0] === p.activity ? ' selected' : ''}>${l[1]}: ${l[2]}</option>`).join('')}</select></label>
    <label class="f"><span>Goal</span><select class="in" id="pRate">${RATES.map(r => `<option value="${r[0]}"${r[0] === p.rate ? ' selected' : ''}>${r[1]}</option>`).join('')}</select></label>
    <div class="card" id="pPrev"></div>
    <button class="btn" type="button" id="pSave">Save goals</button>`);
  let sex = p.sex;
  const read = () => ({ sex, age: num($('#pAge', sh).value), heightIn: num($('#pFt', sh).value) * 12 + num($('#pIn', sh).value), weightLb: num($('#pW', sh).value), activity: num($('#pAct', sh).value), rate: num($('#pRate', sh).value), goalLb: num($('#pG', sh).value) || '' });
  const valid = q => q.age >= 13 && q.age <= 100 && q.heightIn >= 48 && q.heightIn <= 90 && q.weightLb >= 70 && q.weightLb <= 600;
  const prev = () => {
    const q = read();
    if (!valid(q)) { $('#pPrev', sh).innerHTML = '<div class="mute small">Enter age, height, and weight to see your targets.</div>'; return; }
    const g = calcGoals(q);
    $('#pPrev', sh).innerHTML = `<div class="card-head"><h3>Daily target: ${fmt(g.cal)} cal</h3></div><div class="mute small">Maintenance is about ${fmt(g.tdee)} cal a day.${g.floored ? ` Raised to the ${q.sex === 'male' ? '1,500' : '1,200'} calorie minimum.` : ''}</div>
      <div class="macro-pills" style="margin-bottom:0"><div><b>${g.p}</b><span>Protein g</span></div><div><b>${g.c}</b><span>Carbs g</span></div><div><b>${g.f}</b><span>Fat g</span></div></div>`;
  };
  $('#pSex', sh).onclick = e => { const b = e.target.closest('button'); if (!b) return; sex = b.dataset.v; $$('#pSex button', sh).forEach(x => x.classList.toggle('on', x === b)); prev(); };
  $$('input,select', sh).forEach(i => i.addEventListener('input', prev));
  $('#pSave', sh).onclick = () => {
    const q = read();
    if (!valid(q)) { toast('Check your age, height, and weight'); return; }
    S.profile = q; S.goals = calcGoals(q); save(); closeTo(0); renderAll();
    toast(`Daily target set to ${fmt(S.goals.cal)} calories`);
  };
  prev();
}

// ---------- Recipes ----------
function recipeTotals(r) {
  const t = r.items.reduce((a, e) => ({ cal: a.cal + e.cal, p: a.p + e.p, c: a.c + e.c, f: a.f + e.f }), { cal: 0, p: 0, c: 0, f: 0 });
  const n = Math.max(1, r.servings || 1);
  return { t, per: { cal: t.cal / n, p: t.p / n, c: t.c / n, f: t.f / n } };
}
function renderRecipes() {
  const v = $('#view-recipes'), list = Object.values(S.recipes).sort((a, b) => a.name.localeCompare(b.name));
  v.innerHTML = `<h1 class="page-title">Recipes</h1>
    <button class="btn" type="button" id="newRec">${ICON.plus} New recipe</button>
    <div style="height:14px"></div>
    ${list.length ? `<div class="card"><div class="rows">${list.map(r => { const { per } = recipeTotals(r); return `<div class="row"><div class="main"><div class="name">${esc(r.name)}</div><div class="sub">${fmt(per.cal)} cal per serving · P ${r0(per.p)} C ${r0(per.c)} F ${r0(per.f)} · makes ${r.servings}</div></div><button class="link" type="button" data-edit="${r.id}">Edit</button><button class="add-mini" type="button" data-log="${r.id}" aria-label="Log ${esc(r.name)}">${ICON.plus}</button></div>`; }).join('')}</div></div>`
      : '<div class="card"><div class="empty">Save meals you make often. Add the ingredients once, set how many servings it makes, and log a serving any time.</div></div>'}`;
  $('#newRec', v).onclick = () => openRecipe();
  $$('[data-edit]', v).forEach(b => b.onclick = () => openRecipe(b.dataset.edit));
  $$('[data-log]', v).forEach(b => b.onclick = () => { const f = S.foods['rec:' + b.dataset.log]; if (f) openFood(f, { meal: guessMeal(), date: cur }); });
}
function openRecipe(id) {
  const r = id ? clone(S.recipes[id]) : { id: uid(), name: '', servings: 4, items: [] };
  const sh = openSheet(`${head(id ? 'Edit recipe' : 'New recipe', 'Cancel', '<button class="link" type="button" id="rSave">Save</button>')}
    <label class="f"><span>Recipe name</span><input class="in" id="rn" value="${esc(r.name)}" placeholder="e.g. Chicken burrito bowl" autocomplete="off"></label>
    <label class="f"><span>Number of servings it makes</span><input class="in" id="rs" inputmode="decimal" value="${r.servings}"></label>
    <div class="card"><div class="card-head"><h3>Ingredients</h3><button class="add-mini" type="button" id="rAdd" aria-label="Add ingredient">${ICON.plus}</button></div><div class="rows" id="rItems"></div></div>
    <div class="card" id="rTot"></div>
    ${id ? '<button class="btn danger" type="button" id="rDel">Delete recipe</button>' : ''}`, { full: true });
  const draw = () => {
    $('#rItems', sh).innerHTML = r.items.length ? r.items.map((e, i) => `<div class="row"><div class="main"><div class="name">${esc(e.name)}</div><div class="sub">${esc(e.detail)}</div></div><div class="cal">${fmt(e.cal)}</div><button class="star" type="button" data-rm="${i}" aria-label="Remove ingredient">${ICON.x}</button></div>`).join('') : '<div class="empty">Add each ingredient with the amount used in the whole recipe.</div>';
    $$('[data-rm]', sh).forEach(b => b.onclick = () => { r.items.splice(+b.dataset.rm, 1); draw(); });
    const { t, per } = recipeTotals(r);
    $('#rTot', sh).innerHTML = `<div class="card-head"><h3>Per serving: ${fmt(per.cal)} cal</h3></div><div class="mute small">Protein ${r0(per.p)} g · Carbs ${r0(per.c)} g · Fat ${r0(per.f)} g<br>Whole recipe: ${fmt(t.cal)} cal</div>`;
  };
  $('#rs', sh).oninput = e => { r.servings = Math.max(1, num(e.target.value) || 1); draw(); };
  $('#rAdd', sh).onclick = () => openSearch({ pick: e => { r.items.push(e); draw(); } });
  $('#rSave', sh).onclick = () => {
    r.name = $('#rn', sh).value.trim();
    if (!r.name) { toast('Give the recipe a name'); return; }
    if (!r.items.length) { toast('Add at least one ingredient'); return; }
    S.recipes[r.id] = r;
    const { per } = recipeTotals(r);
    const fid = 'rec:' + r.id, prevF = S.foods[fid];
    S.foods[fid] = { id: fid, name: r.name, brand: 'Recipe', src: 'recipe', def: 0, lastQty: prevF ? prevF.lastQty : 1, servings: [{ label: '1 serving', ...per }] };
    save(); closeTo(0); renderRecipes(); toast('Recipe saved');
  };
  const del = $('#rDel', sh);
  if (del) del.onclick = () => {
    if (!confirm(`Delete "${r.name}"? Past log entries stay, but the recipe will be gone.`)) return;
    delete S.recipes[r.id]; const fid = 'rec:' + r.id; delete S.foods[fid];
    S.favs = S.favs.filter(x => x !== fid); S.recent = S.recent.filter(x => x !== fid);
    save(); closeTo(0); renderRecipes(); toast('Recipe deleted');
  };
  draw();
}

// ---------- History ----------
let histRange = 7;
function renderHistory() {
  const v = $('#view-history');
  if (!S.goals) { v.innerHTML = '<h1 class="page-title">History</h1><div class="card"><div class="empty">Set up your goals first.</div></div>'; return; }
  const days = [], t0 = today();
  for (let i = histRange - 1; i >= 0; i--) { const k = addDays(t0, -i); days.push({ k, t: totals(k) }); }
  const logged = days.filter(d => d.t.n);
  const max = Math.max(S.goals.cal * 1.25, ...days.map(d => d.t.cal), 1);
  const avg = key => logged.length ? logged.reduce((a, d) => a + d.t[key], 0) / logged.length : 0;
  const under = logged.filter(d => d.t.cal <= S.goals.cal + d.t.ex).length;
  const lbl = k => { const d = dparse(k); return histRange === 7 ? d.toLocaleDateString(undefined, { weekday: 'narrow' }) : (d.getDate() % 5 === 0 ? d.getDate() : ''); };
  v.innerHTML = `<h1 class="page-title">History</h1>
    <div class="seg" id="hr" style="margin-bottom:14px"><button type="button" data-r="7" class="${histRange === 7 ? 'on' : ''}">7 days</button><button type="button" data-r="30" class="${histRange === 30 ? 'on' : ''}">30 days</button></div>
    <div class="card">
      <div class="card-head"><h3>Calories eaten</h3><span class="mute small">dashed line: goal ${fmt(S.goals.cal)}</span></div>
      <div class="chart"><div class="goal-line" style="bottom:calc(18px + ${S.goals.cal / max} * (100% - 26px))"></div>
        ${days.map(d => `<div class="col"><div class="b ${!d.t.n ? 'none' : d.t.cal > S.goals.cal + d.t.ex ? 'over' : ''}" style="height:${d.t.n ? d.t.cal / max * 100 : 1}%"></div><div class="d">${lbl(d.k)}</div></div>`).join('')}
      </div>
    </div>
    <div class="card"><div class="stats">
      <div><b>${fmt(avg('cal'))}</b><span>Avg cal</span></div><div><b>${r0(avg('p'))}</b><span>Avg protein</span></div>
      <div><b>${r0(avg('c'))}</b><span>Avg carbs</span></div><div><b>${r0(avg('f'))}</b><span>Avg fat</span></div>
    </div><p class="mute small" style="margin:12px 0 0;text-align:center">${logged.length ? `Within budget on ${under} of ${logged.length} logged days` : 'No days logged in this range yet'}</p></div>
    <div class="card"><div class="rows">${[...days].reverse().map(d => `<button class="row" type="button" data-k="${d.k}"><div class="main"><div class="name">${esc(dayLabel(d.k))}</div><div class="sub">${d.t.n ? `P ${r0(d.t.p)} · C ${r0(d.t.c)} · F ${r0(d.t.f)}${d.t.ex ? ' · exercise ' + fmt(d.t.ex) : ''}` : 'Not logged'}</div></div><div class="cal">${d.t.n ? fmt(d.t.cal) : ''}</div></button>`).join('')}</div></div>`;
  $('#hr', v).onclick = e => { const b = e.target.closest('button'); if (!b) return; histRange = +b.dataset.r; renderHistory(); };
  $$('[data-k]', v).forEach(b => b.onclick = () => { cur = b.dataset.k; showTab('today'); });
}

// ---------- Weight ----------
function renderWeight() {
  const v = $('#view-weight');
  const W = [...S.weights].sort((a, b) => a.date < b.date ? -1 : 1);
  const last = W[W.length - 1], first = W[0];
  const goal = S.profile && S.profile.goalLb;
  v.innerHTML = `<h1 class="page-title">Weight</h1>
    <div class="card">
      <div class="grid2">
        <label class="f"><span>Weight (lb)</span><input class="in" id="wv" inputmode="decimal" placeholder="${last ? r1(last.lb) : '150'}"></label>
        <label class="f"><span>Date</span><input class="in" id="wd" type="date" value="${today()}" max="${today()}"></label>
      </div>
      <button class="btn" type="button" id="wGo">Log weight</button>
    </div>
    ${W.length ? `<div class="card"><div class="stats" style="grid-template-columns:repeat(${goal ? 3 : 2},minmax(0,1fr))">
        <div><b>${r1(last.lb)}</b><span>Current lb</span></div>
        <div><b>${(last.lb - first.lb > 0 ? '+' : '') + r1(last.lb - first.lb)}</b><span>Change since ${dparse(first.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></div>
        ${goal ? `<div><b>${r1(Math.abs(last.lb - goal))}</b><span>lb to goal</span></div>` : ''}
      </div></div>
      ${W.length > 1 ? '<div class="card"><svg class="weight-chart" id="wChart"></svg></div>' : ''}
      <div class="card"><div class="rows">${[...W].reverse().map(w => `<div class="row"><div class="main"><div class="name">${r1(w.lb)} lb</div><div class="sub">${esc(dparse(w.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</div></div><button class="star" type="button" data-wd="${w.date}" aria-label="Delete entry">${ICON.x}</button></div>`).join('')}</div></div>`
      : '<div class="card"><div class="empty">Log your weight to see your trend. Your calorie target updates as your weight changes.</div></div>'}`;
  $('#wGo', v).onclick = () => {
    const lb = num($('#wv', v).value), date = $('#wd', v).value || today();
    if (lb < 70 || lb > 600) { toast('Enter a weight in pounds'); return; }
    S.weights = S.weights.filter(w => w.date !== date); S.weights.push({ date, lb });
    let msg = 'Weight logged';
    const latest = [...S.weights].sort((a, b) => a.date < b.date ? -1 : 1).pop();
    if (S.settings.autoGoals && S.profile && latest.date === date) {
      S.profile.weightLb = lb; const before = S.goals.cal; S.goals = calcGoals(S.profile);
      if (S.goals.cal !== before) msg = `Weight logged. Daily target is now ${fmt(S.goals.cal)} cal`;
    }
    save(); renderWeight(); toast(msg);
  };
  $$('[data-wd]', v).forEach(b => b.onclick = () => {
    if (!confirm('Delete this weight entry?')) return;
    S.weights = S.weights.filter(w => w.date !== b.dataset.wd); save(); renderWeight();
  });
  const svg = $('#wChart', v);
  if (svg) {
    const draw = () => {
      const w = svg.clientWidth || 320, h = 200, pad = { l: 36, r: 12, t: 14, b: 26 };
      const xs = W.map(x => dparse(x.date).getTime()), ys = W.map(x => x.lb).concat(goal ? [goal] : []);
      const x0 = Math.min(...xs), x1 = Math.max(...xs) || x0 + 1, y0 = Math.floor(Math.min(...ys) - 2), y1 = Math.ceil(Math.max(...ys) + 2);
      const X = t => pad.l + (x1 === x0 ? (w - pad.l - pad.r) / 2 : (t - x0) / (x1 - x0) * (w - pad.l - pad.r));
      const Y = v2 => pad.t + (1 - (v2 - y0) / (y1 - y0)) * (h - pad.t - pad.b);
      const pts = W.map((p, i) => `${X(xs[i]).toFixed(1)},${Y(p.lb).toFixed(1)}`).join(' ');
      const fd = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.innerHTML = `
        ${[y0, Math.round((y0 + y1) / 2), y1].map(t => `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)" stroke-width="1"/><text x="${pad.l - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="var(--mute)" stroke="none">${t}</text>`).join('')}
        ${goal ? `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="var(--mute)" stroke-dasharray="5 5" stroke-width="1.5"/><text x="${w - pad.r}" y="${Y(goal) - 5}" text-anchor="end" font-size="11" fill="var(--mute)" stroke="none">goal ${r1(goal)}</text>` : ''}
        <polyline points="${pts}" fill="none" stroke="var(--acc)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
        ${W.map((p, i) => `<circle cx="${X(xs[i])}" cy="${Y(p.lb)}" r="4" fill="var(--acc)" stroke="var(--bg)" stroke-width="2"/>`).join('')}
        <text x="${pad.l}" y="${h - 6}" font-size="11" fill="var(--mute)" stroke="none">${fd(x0)}</text>
        <text x="${w - pad.r}" y="${h - 6}" text-anchor="end" font-size="11" fill="var(--mute)" stroke="none">${fd(x1)}</text>`;
    };
    draw();
    if (window.ResizeObserver) { const ro = new ResizeObserver(draw); ro.observe(svg); }
  }
}

// ---------- Settings ----------
function renderSettings() {
  const v = $('#view-settings'), p = S.profile, g = S.goals;
  const sp = g ? g.split : { p: 30, c: 40, f: 30 };
  v.innerHTML = `<h1 class="page-title">Settings</h1>
    <div class="card">
      <div class="card-head"><h3>Goals</h3><button class="link" type="button" id="editProf">${p ? 'Edit' : 'Set up'}</button></div>
      ${g ? `<div class="rows">
        <div class="row"><div class="main">Daily calories</div><div class="cal">${fmt(g.cal)}</div></div>
        <div class="row"><div class="main">Protein / carbs / fat</div><div class="cal">${g.p} / ${g.c} / ${g.f} g</div></div>
        <div class="row"><div class="main">Plan</div><div class="cal">${esc((RATES.find(r => r[0] === p.rate) || [0, ''])[1])}</div></div>
      </div>` : '<div class="empty">No goals yet.</div>'}
      <label class="check" style="margin-top:6px"><input type="checkbox" id="autoG"${S.settings.autoGoals ? ' checked' : ''}><span>Update my calorie target when I log a new weight</span></label>
    </div>
    ${g ? `<div class="card">
      <div class="card-head"><h3>Macro split</h3><span class="mute small" id="spSum"></span></div>
      <div class="grid3">
        <label class="f"><span>Protein %</span><input class="in" id="sP" inputmode="numeric" value="${sp.p}"></label>
        <label class="f"><span>Carbs %</span><input class="in" id="sC" inputmode="numeric" value="${sp.c}"></label>
        <label class="f"><span>Fat %</span><input class="in" id="sF" inputmode="numeric" value="${sp.f}"></label>
      </div>
      <div class="seg" id="presets" style="margin-bottom:12px"><button type="button" data-s="30,40,30">Balanced</button><button type="button" data-s="40,30,30">High protein</button><button type="button" data-s="30,20,50">Lower carb</button></div>
      <button class="btn soft" type="button" id="spSave">Save split</button>
    </div>` : ''}
    <div class="card">
      <div class="card-head"><h3>Food search</h3></div>
      <p class="mute small" style="margin-top:0">Common foods come from USDA FoodData Central. The shared demo key allows only a few searches an hour. A free personal key takes a minute: sign up at <a href="https://fdc.nal.usda.gov/api-key-signup" target="_blank" rel="noopener" style="color:var(--acc)">fdc.nal.usda.gov/api-key-signup</a> and paste the key from your email here.</p>
      <label class="f"><span>USDA API key</span><input class="in" id="uKey" value="${esc(S.settings.usdaKey)}" placeholder="Using shared demo key" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <button class="btn soft" type="button" id="uSave">Save key</button>
    </div>
    <div class="card">
      <div class="card-head"><h3>Your data</h3></div>
      <p class="mute small" style="margin-top:0">Everything is stored only on this phone. Export a backup now and then so you never lose your history.</p>
      <div class="btn-row"><button class="btn ghost" type="button" id="exp">Export backup</button><label class="btn ghost">Import backup<input type="file" accept="application/json,.json" id="imp" hidden></label></div>
      <div class="btn-row"><button class="btn danger" type="button" id="wipe">Erase all data</button></div>
    </div>
    <p class="mute small" style="text-align:center">Keep Counting · Food data from USDA FoodData Central and Open Food Facts. Calorie targets and exercise burns are estimates.</p>`;
  $('#editProf', v).onclick = openProfile;
  $('#autoG', v).onchange = e => { S.settings.autoGoals = e.target.checked; save(); };
  if (g) {
    const sum = () => { const t = num($('#sP', v).value) + num($('#sC', v).value) + num($('#sF', v).value); $('#spSum', v).textContent = `Total ${t}%`; $('#spSum', v).style.color = t === 100 ? '' : 'var(--over)'; return t; };
    $$('#sP,#sC,#sF', v).forEach(i => i.oninput = sum); sum();
    $('#presets', v).onclick = e => { const b = e.target.closest('button'); if (!b) return; const [a, c, f] = b.dataset.s.split(','); $('#sP', v).value = a; $('#sC', v).value = c; $('#sF', v).value = f; sum(); };
    $('#spSave', v).onclick = () => {
      if (sum() !== 100) { toast('Percentages need to add up to 100'); return; }
      const split = { p: num($('#sP', v).value), c: num($('#sC', v).value), f: num($('#sF', v).value) };
      S.goals = Object.assign(S.goals, { split }, macroGrams(S.goals.cal, split)); save(); renderSettings(); toast('Macro targets updated');
    };
  }
  $('#uSave', v).onclick = () => { S.settings.usdaKey = $('#uKey', v).value.trim(); save(); toast(S.settings.usdaKey ? 'USDA key saved' : 'Using the shared demo key'); };
  $('#exp', v).onclick = async () => {
    const name = `keep-counting-backup-${today()}.json`;
    const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
    try {
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Keep Counting backup' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  $('#imp', v).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || typeof data !== 'object' || !('log' in data)) throw new Error('bad');
      if (!confirm('Replace everything in the app with this backup? Your current data will be overwritten.')) return;
      S = Object.assign(blank(), data); save(); renderAll(); toast('Backup restored');
    } catch (err) { toast('That file is not a Keep Counting backup'); }
    e.target.value = '';
  };
  $('#wipe', v).onclick = () => {
    if (!confirm('Erase all food logs, recipes, weights, and goals from this phone? This cannot be undone.')) return;
    if (!confirm('Are you sure? Consider exporting a backup first.')) return;
    S = blank(); save(); cur = today(); showTab('today'); toast('All data erased');
  };
}

// ---------- Navigation ----------
let tab = 'today';
function showTab(name) {
  tab = name;
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.body.classList.toggle('no-date', name !== 'today');
  $('#fab').classList.toggle('hide', name !== 'today' || !S.goals);
  ({ today: renderToday, recipes: renderRecipes, history: renderHistory, weight: renderWeight, settings: renderSettings })[name]();
  window.scrollTo(0, 0);
}
const renderAll = () => showTab(tab);
function shiftDay(n) { cur = addDays(cur, n); renderToday(); }

function init() {
  load();
  $$('#tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('#prevDay').onclick = () => shiftDay(-1);
  $('#nextDay').onclick = () => shiftDay(1);
  $('#dateLabel').onclick = () => { cur = today(); renderToday(); };
  $('#fab').onclick = () => openSearch({ meal: guessMeal() });
  // Swipe left/right on the Today view to change days
  let sx = 0, sy = 0, st = 0;
  const tv = $('#view-today');
  tv.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); }, { passive: true });
  tv.addEventListener('touchend', e => {
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (e.target.closest('.chips')) return;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - st < 600 && S.goals) shiftDay(dx < 0 ? 1 : -1);
  }, { passive: true });
  // Roll over to the new day if the app stays open past midnight
  let lastToday = today();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const t = today();
    if (t !== lastToday) { if (cur === lastToday) cur = t; lastToday = t; }
    renderAll();
  });
  showTab('today');
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
})();
