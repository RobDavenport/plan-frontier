// Pricing and Pareto logic is independent of the UI and runs in Node tests too.
export const PLANS = {
  go:   { title: 'OpenCode Go', short: 'Go', source: 'opencode', api: 'oc', group: 'go' },
  plus: { title: 'OpenCode Go Plus', short: 'Go Plus', source: 'opencode', api: 'oc', group: 'plus' },
  goat: { title: 'Command Code GOAT', short: 'GOAT', source: 'command', api: 'cc', group: 'goat' },
  oc:   { title: 'OpenCode API', short: 'OpenCode API', source: 'opencode', group: 'api' },
  cc:   { title: 'Command Code API', short: 'Command Code API', source: 'command', group: 'api' }
};
export const AXES = {
  value: ['cost', 'score'], fast: ['cost', 'speed'], ability: ['speed', 'score'],
  space: ['cost', 'score', 'speed']
};
export const UNITS = {
  mix: '1M tokens', task: 'coding task', input: '1M input tokens', output: '1M output tokens', cache: '1M cache reads'
};
export const GROUPS = ['go', 'plus', 'goat', 'api'];
// Higher is better. Scores and "nearby" distances are in each source's own units.
export const METRICS = {
  coding: { title:'LiveBench · Coding', short:'Coding', axis:'Coding score', source:'bench', gap:2,
    description:'Code fixes evaluated with hidden tests', link:'https://livebench.ai/' },
  agent: { title:'Agent Arena · Code', short:'Agent', axis:'Agent Arena coding index', source:'agent', gap:20,
    description:'How agents handle real coding sessions', link:'https://arena.ai/leaderboard/agent/code' },
  webdev: { title:'WebDev Arena', short:'WebDev', axis:'WebDev Arena rating', source:'webdev', gap:20,
    description:'Human preferences for generated websites', link:'https://arena.ai/leaderboard/code' },
  overall: { title:'LiveBench · Overall', short:'Overall', axis:'Overall score', source:'bench', gap:2,
    description:'Weighted results across LiveBench tests', link:'https://livebench.ai/' },
  epoch: { title:'Epoch AI · ECI', short:'ECI', axis:'Epoch Capabilities Index', source:'epoch', gap:2,
    description:'General capability across multiple benchmarks', link:'https://epoch.ai/eci' },
  text: { title:'Text Arena', short:'Text', axis:'Text Arena rating', source:'text', gap:20,
    description:'Human preferences adjusted for writing style', link:'https://arena.ai/leaderboard/text' }
};

export function assessment(data, release, key, metric) {
  const source = METRICS[metric].source;
  if (source !== 'bench') return data[source]?.scores[key];
  const tested = release.scores[key];
  if (tested?.[metric] != null) return { model:tested.model, score:tested[metric] };
}

export function isPeak(date = new Date()) {
  const hour = date.getUTCHours();
  return date.getUTCDay() % 6 !== 0 && ((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10));
}

export function adjustedTask(offer, bench) {
  if (!bench?.task || !bench.input || !bench.output) return null;
  // The benchmark reports aggregate task spend. A single scaling factor can
  // reprice both token types only when the two rate ratios agree (allow rounding).
  const x = offer.input / bench.input;
  const y = offer.output / bench.output;
  if (!x || !y || Math.max(x, y) / Math.min(x, y) > 1.005) return null;
  return bench.task * (x + y) / 2;
}

export function mixLabel({input=75,cached=0}) {
  return input+'% input'+(cached?' ('+cached+'% cached)':'')+', '+(100-input)+'% output';
}

export function mixedRate(offer, {input=75,cached=0}) {
  if (cached && !Number.isFinite(offer.cache)) return null;
  const reads=cached/100, share=input/100;
  const prompt=offer.input*(1-reads)+(reads ? offer.cache*reads : 0);
  return prompt*share + offer.output*(1-share);
}

export function offerPrice(offer, bench, fee, unit, peak, mix={}) {
  const factor = peak && offer.peak ? offer.peak : 1;
  const multiplier = fee ? (offer.allowance ? offer.allowance / fee : null) : 1;
  const base = unit === 'task' ? adjustedTask(offer, bench) :
    unit === 'mix' ? mixedRate(offer, mix) : offer[unit];
  const rate = base > 0 ? base * factor : null;
  const capacity = rate && offer.allowance ? offer.allowance / rate : null;
  const effective = rate && multiplier ? rate / multiplier : null;
  return { factor, fee, multiplier, rate, capacity, effective };
}

export function monthly(row, quantity, apiRate) {
  if (!row.effective) return null;
  if (!row.fee) return quantity * row.rate;
  // If the requested workload exceeds the cap, assume top-ups only through
  // this provider, at its separately published PAYG rate for the very same model.
  const extra = Math.max(0, quantity - row.capacity);
  if (extra && !apiRate) return null;
  return row.fee + extra * (apiRate || 0);
}

export function cheapestApi(rows, provider) {
  return rows.filter(r => !r.fee && r.rate && !r.free && (!provider || r.plan === provider))
    .sort((a,b) => a.rate - b.rate)[0];
}

export function priceCatalog(data, state, now = new Date()) {
  const peak = state.period === 'auto' ? isPeak(now) : state.period === 'peak';
  const release = data.bench.releases.find(r => r.release === state.release) || data.bench.releases[0];
  const all = [], byKey = new Map();
  for (const catalog of [data.opencode, data.command]) {
    for (const offer of catalog.offers) {
      const bench = release.scores[offer.key];
      const result = assessment(data, release, offer.key, state.metric);
      const rate = offerPrice(offer, bench, catalog.fees[offer.plan] ?? 0, state.unit, peak, state);
      const row = { ...offer, ...rate, bench, group: PLANS[offer.plan].group,
        uid: offer.plan + '/' + offer.id, result, score: result?.score ?? null,
        netInput: rate.multiplier ? offer.input * rate.factor / rate.multiplier : null,
        netOutput: rate.multiplier ? offer.output * rate.factor / rate.multiplier : null,
        speed: bench?.seconds && bench.tokens ? bench.tokens / bench.seconds : null };
      if (!byKey.has(row.key)) byKey.set(row.key, []);
      byKey.get(row.key).push(row);
      all.push(row);
    }
  }
  for (const rows of byKey.values()) {
    const best = cheapestApi(rows);
    for (const row of rows) {
      const route = cheapestApi(rows, PLANS[row.plan].api);
      row.topup = route?.rate ?? null;
      row.api = best?.rate ?? null;
      row.apiPlan = best?.plan;
      row.cost = state.quantity ? monthly(row, state.quantity, row.topup) : row.effective;
      row.apiCost = row.api ? row.api * (state.quantity || 1) : null;
      row.saving = row.cost && row.apiCost ? 1 - row.cost / row.apiCost : null;
    }
  }
  return { all, byKey, peak, release };
}

// Compare the metrics that are actually visible. Ties survive. Deduplicate only
// for display so every equivalent route remains available in the price breakdown.
const quantize = n => Number(n.toPrecision(11));
export function dominates(a, b, axes) {
  let strict = false;
  for (const axis of axes) {
    const diff = (quantize(a[axis]) - quantize(b[axis])) * (axis === 'cost' ? -1 : 1);
    if (diff < 0) return false;
    strict ||= diff > 0;
  }
  return strict;
}

export function isNearby(p, frontier, axes, gap=2) {
  // Measure distance to the boundary, including gaps between frontier points.
  // These tolerances classify the original point, never change its coordinates.
  const test = { cost: p.cost * .8, speed: p.speed * 1.15, score: p.score + gap };
  return !frontier.some(q => dominates(q, test, axes));
}

export function selectOffers(catalog, state) {
  const axes = AXES[state.view];
  const rows = catalog.all.filter(r => state.plans.includes(r.group));
  const groups = new Map();
  for (const r of rows) {
    if (r.free || (r.fee && !r.allowance) || !axes.every(a => Number.isFinite(r[a]))) continue;
    const k = axes.map(a => quantize(r[a])).join('|');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const points = Array.from(groups.values(), alternatives => {
    // For an exact tie prefer the least commitment, then the larger allowance.
    alternatives.sort((a,b) => (a.cost ?? Infinity) - (b.cost ?? Infinity) ||
      a.fee - b.fee || (b.allowance || 0) - (a.allowance || 0) || a.uid.localeCompare(b.uid));
    return { ...alternatives[0], alternatives };
  });
  points.sort((a,b) => a[axes[0]] - b[axes[0]] || b[axes[1]] - a[axes[1]]);
  const frontier = points.filter(p => !points.some(q => dominates(q, p, axes)));
  for (const p of points) {
    p.front = frontier.includes(p);
    p.near = !p.front && isNearby(p, frontier, axes, METRICS[state.metric].gap) &&
      !points.some(q => p.key === q.key && q.cost < p.cost);
  }
  const visible = points.filter(p => p.front || state.filter === 'all' || (state.filter === 'near' && p.near));
  return { visible, frontier, points, rows, axes };
}

export function formatMoney(value, precise = false) {
  if (!Number.isFinite(value)) return '—';
  if (!value) return '$0';
  const digits = Math.max(2, Math.min(8, 3 - Math.floor(Math.log10(Math.abs(value)))));
  return '$' + value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: value >= 1 ? (precise ? 4 : 2) : digits
  });
}

export function formatMultiplier(n) {
  return n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }) + '×';
}

export function releaseDate(id) {
  return new Date(id.slice(0,4) + '-' + id.slice(4,6) + '-' + id.slice(6,8) + 'T00:00:00Z')
    .toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
}
