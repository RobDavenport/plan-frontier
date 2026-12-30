// Pricing and Pareto logic is independent of the UI and runs in Node tests too.
import { activeTier, isPeak, mimoOffPeak, mixedRate } from './token-rates.js';
import { priceHeavy } from './usage.js';
import { adjustedTask, arenaProfiles, heavyUnit, taskMetric } from './workload.js';
export { adjustedTask };
export { activeTier, isPeak, mimoOffPeak, mixedRate };
import { gameMetrics, selectedPart } from './benchmarks.js';
export const PLANS = {
  arena:{title:'Arena reported median',short:'Arena p50'},
  go:   { title: 'OpenCode Go', short: 'Go', source: 'opencode', api: 'oc', group: 'go' },
  plus: { title: 'OpenCode Go Plus', short: 'Go Plus', source: 'opencode', api: 'oc', group: 'plus' },
  goat: { title: 'Command Code GOAT', short: 'GOAT', source: 'command', api: 'cc', group: 'goat' },
  pro: { title: 'Command Code Pro', short: 'CC Pro', source: 'commandPlans', api: 'cc', group: 'pro' },
  max10: { title: 'Command Code Max 10×', short: 'Max 10×', source: 'commandPlans', api: 'cc', group: 'max10' },
  max20: { title: 'Command Code Max 20×', short: 'Max 20×', source: 'commandPlans', api: 'cc', group: 'max20' },
  team: { title: 'Command Code Team Pro', short: 'Team Pro', source: 'commandPlans', api: 'cc', group: 'team' },
  moat: { title: 'Command Code MOAT', short: 'MOAT', source: 'commandPlans', api: 'cc', group: 'moat' },
  klite: { title: 'OpenKodo Lite', short: 'Kodo Lite', source: 'openkodo', api: 'ok', group: 'klite' },
  npro:{title:'Fireworks Nexus Pro', short:'Nexus Pro', source:'nexus', group:'npro', hardCap:true},
  nmax:{title:'Fireworks Nexus Max', short:'Nexus Max', source:'nexus', group:'nmax', hardCap:true},
  nultra:{title:'Fireworks Nexus Ultra', short:'Nexus Ultra', source:'nexus', group:'nultra', hardCap:true},
  nteam:{title:'Fireworks Nexus Team', short:'Nexus Team', source:'nexus', group:'nteam', hardCap:true},
  rpass:{title:'RouterPlus Pass', short:'RouterPlus Pass', source:'routerplus', group:'rpass', api:'rp'},
  rplus:{title:'RouterPlus Pass Plus', short:'RouterPlus Plus', source:'routerplus', group:'rplus', api:'rp'},
  rmax:{title:'RouterPlus Pass Max', short:'RouterPlus Max', source:'routerplus', group:'rmax', api:'rp'},
  rp:{title:'RouterPlus Prepaid', short:'RouterPlus API', source:'routerplus', group:'api'},
  kpro: { title: 'OpenKodo Pro', short: 'Kodo Pro', source: 'openkodo', api: 'ok', group: 'kpro' },
  mlite: {title:'Xiaomi MiMo Lite', short:'MiMo Lite', source:'mimo', group:'mlite'},
  mstandard: {title:'Xiaomi MiMo Standard', short:'MiMo Standard', source:'mimo', group:'mstandard'},
  mpro: {title:'Xiaomi MiMo Pro', short:'MiMo Pro', source:'mimo', group:'mpro'},
  mmax: {title:'Xiaomi MiMo Max', short:'MiMo Max', source:'mimo', group:'mmax'},
  vpass:{title:'Vercel Token Pass', short:'Token Pass', source:'vercel', group:'vpass', hardCap:true},
  vplus:{title:'Vercel Token Pass Plus', short:'Pass Plus', source:'vercel', group:'vplus', hardCap:true},
  ok: { title: 'OpenKodo Wallet', short: 'Kodo Wallet', source: 'openkodo', group: 'api' },
  oc:   { title: 'OpenCode API', short: 'OpenCode API', source: 'opencode', group: 'api' },
  cc:   { title: 'Command Code API', short: 'Command Code API', source: 'command', group: 'api' },
  direct:{ title: 'Direct API', short: 'Direct API', group:'direct' }
};
export const AXES = {
  value: ['cost', 'score'], fast: ['cost', 'speed'], ability: ['speed', 'score'],
  space: ['cost', 'score', 'speed'], volume:['tokens','score']
};
export const UNITS = {
  mix: '1M tokens', task: 'task', input: '1M input tokens', output: '1M output tokens', cache: '1M cache reads'
};
export const GROUPS = [...new Set(Object.values(PLANS).map(plan=>plan.group).filter(Boolean))];
// Higher is better. Scores and "nearby" distances are in each source's own units.
export const METRICS = {
  coding: { title:'LiveBench · Coding', short:'Coding', axis:'Coding score', source:'bench', gap:5,
    description:'Code fixes evaluated with hidden tests', link:'https://livebench.ai/' },
  arenaPlans:{title:'Agent Arena · Plans',short:'Score',axis:'Agent Arena overall score',source:'arenaTasks',gap:.025,
    description:'Estimate plan cost and capacity from median output and adjustable input assumptions',
    link:'https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/tree/main/agent'},
  arenaTasks:{title:'Agent Arena · Tasks',short:'Score',axis:'Agent Arena overall score',source:'arenaTasks',gap:.025,
    description:'Median cost and output tokens per task by reasoning effort · independent of plans',
    link:'https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/tree/main/agent'},
  runs:{title:'Measured runs',short:'Runs',source:'runs',axis:'Task score',gap:5,
    ceiling:100,description:'Imported benchmark · one harness and task set'},
  agent: { title:'Agent Arena · Code', short:'Agent', axis:'Agent Arena coding index', source:'agent', gap:50,
    description:'How agents handle real coding sessions', link:'https://arena.ai/leaderboard/agent/code' },
  webdev: { title:'WebDev Arena', short:'WebDev', axis:'WebDev Arena rating', source:'webdev', gap:50,
    description:'Human preferences for generated websites', link:'https://arena.ai/leaderboard/code' },
  overall: { title:'LiveBench · Overall', short:'Overall', axis:'Overall score', source:'bench', gap:5,
    description:'Weighted results across LiveBench tests', link:'https://livebench.ai/' },
  epoch: { title:'Epoch AI · ECI', short:'ECI', axis:'Epoch Capabilities Index', source:'epoch', gap:5,
    description:'General capability across multiple benchmarks', link:'https://epoch.ai/eci' },
  text: { title:'Text Arena', short:'Text', axis:'Text Arena rating', source:'text', gap:50,
    description:'Human preferences adjusted for writing style', link:'https://arena.ai/leaderboard/text' },
  ...gameMetrics()
};

export function metricFor(state) {
  const metric=METRICS[state.metric];
  const part=selectedPart(metric,state.part);
  if(!part) return metric;
  return {...metric, short:part, title:metric.title+' · '+part, axis:part+' score / 100'};
}

export function assessment(data, release, key, metric, part='') {
  const source = METRICS[metric].source;
  if (source !== 'bench') {
    const result=data[source]?.scores[key];
    if(!result || !selectedPart(METRICS[metric],part)) return result;
    const score=result.parts?.[part];
    // A missing subscore stays missing. An overall confidence interval never
    // describes a single component.
    if(Number.isFinite(score)) return {...result,score,low:undefined,high:undefined};
    return;
  }
  const tested = release.scores[key];
  if (tested?.[metric] != null) return { model:tested.model, score:tested[metric] };
}


export function mixLabel({input=75,cached=0}) {
  return input+'% input'+(cached?' ('+cached+'% cached)':'')+', '+(100-input)+'% output';
}


// MiMo grants credits, measured here in millions. Each token type draws
// different credits. A USD multiplier is only meaningful for a chosen mix.
function creditPrice(offer, bench, fee, state, factor) {
  const weights=offer.creditRates;
  const base=state.unit==='task'?(bench?.usage?adjustedTask(weights,bench):null):
    state.unit==='mix'?mixedRate(weights,state):weights[state.unit];
  const creditRate=base>0?base*factor:null;
  const capacity=creditRate?offer.credits/creditRate:null;
  return {factor, fee, creditRate, capacity, effective:capacity?fee/capacity:null};
}


export function offerPrice(offer, bench, fee, unit, peak, mix={}) {
  const factor = peak && offer.peak ? offer.peak : 1;
  const multiplier = fee ? (offer.allowance ? offer.allowance / fee : null) : 1;
  const base = unit === 'task' ? adjustedTask(offer, bench) :
    unit === 'mix' ? mixedRate(offer, mix) : offer[unit];
  const rate = base > 0 && !offer.free ? base * factor : null;
  const capacity = rate && offer.allowance ? offer.allowance / rate : null;
  const effective = rate && multiplier ? rate / multiplier : null;
  return { factor, fee, multiplier, rate, capacity, effective };
}

export function monthly(row, quantity, apiRate) {
  if (row.membership) return row.rate ? row.fee + row.rate * quantity : null;
  if (!row.effective) return null;
  if (row.credits || row.hardCap) return quantity<=row.capacity ? row.fee : null;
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

// Providers publish token prices with different tier systems. Only the actual
// default interactive tier competes on the chart. All tiers remain inspectable.
export function directSources(data) {
  return Object.entries(data).filter(([id,source])=>id.startsWith('direct') && source?.rates);
}


export function directCatalog(data, providers, state, peak, now) {
  const models=new Map(), offers=[];
  let nextChange=Infinity;
  for (const provider of providers) {
    for (const offer of provider.offers) if(!models.has(offer.key)) models.set(offer.key,offer.name);
  }
  const today=now.toISOString().slice(0,10);
  for(const [sourceId,source] of directSources(data)) {
    const holiday=sourceId==='directDeepSeek' && state.period==='auto' && data.openkodo?.holidays?.includes(today);
    for (const [key,{model,tiers}] of Object.entries(source.rates)) {
      // Keep the same model universe as the plan and reseller catalogs.
      if(!models.has(key)) continue;
      const tier=activeTier(tiers,peak&&!holiday,now);
      if(!tier) continue;
      if(tier.until) nextChange=Math.min(nextChange,Date.parse(tier.until));
      offers.push({...tier,plan:'direct', sourceId, vendor:source.vendor, directId:model,
        id:sourceId+'/'+key, key, name:models.get(key), tiers, holiday});
    }
  }
  return {fees:{},offers,nextChange};
}

export function priceCatalog(data, state, now = new Date()) {
  if (state.heavy) state={...state,unit:heavyUnit(state.heavy),quantity:null};
  const taskMode=state.unit==='task';
  const runs=state.metric==='runs'?data.runs:state.metric==='arenaPlans'?arenaProfiles(data.arenaTasks,state):null;
  const peak = state.period === 'auto' ? isPeak(now) : state.period === 'peak';
  const release = data.bench.releases.find(r => r.release === state.release) || data.bench.releases[0];
  // Independent reported figures: no route, allowance, time, or token mix
  // can be inferred from medians. Include settings even before a price feed lists them.
  if(state.metric==='arenaTasks') {
    const all=Object.entries(data.arenaTasks.scores).map(([key,result])=>({
      key,uid:key,id:key,name:result.model,result,reported:true,plan:'arena',group:'arena',
      score:result.score,cost:result.task??null,tokens:result.tokens??null
    }));
    const byKey=new Map(all.map(row=>[row.key,[row]]));
    return {release,all,byKey,compared:compareModels(byKey,state),nextChange:Infinity};
  }
  const all = [], byKey = new Map();
  const providers=[data.opencode, data.command, data.commandPlans, data.openkodo,data.mimo,data.vercel,data.nexus,data.routerplus].filter(Boolean);
  const night=state.period==='auto'?mimoOffPeak(now):!peak;
  const direct=directCatalog(data,providers,state,peak,now);
  for (const catalog of [...providers,direct]) {
    const dayOff = state.period==='auto' && catalog.holidays?.includes(now.toISOString().slice(0,10));
    const offers=runs?catalog.offers.flatMap(base=>(runs.variants[base.key] || []).map(key=>({
      ...base,key,id:base.id+'/'+key,name:runs.scores[key].estimated?runs.scores[key].model:base.name+' ('+runs.scores[key].effort+')'
    }))):catalog.offers;
    for(const raw of offers) {
      const offer=raw.peakRates && peak && !dayOff ? {...raw,...raw.peakRates,offRates:raw} : raw;
      // Exclude variable routes before finding PAYG references or pricing overflow.
      if(state.period==='fixed' && (offer.peakRates || offer.peak>1 || (offer.credits && catalog.offPeakFactor!==1) ||
        offer.tiers?.some(t=>t.peakOnly!=null || (t.until && Date.parse(t.until)>now.getTime())))) continue;
      const key=offer.key;
      const holiday=offer.holiday || dayOff;
      const bench = runs ? runs.scores[key] :
        taskMode && !taskMetric(state.metric)?null:release.scores[key];
      const result = runs ? bench : assessment(data, release, key, state.metric, state.part);
      const fee=catalog.fees[offer.plan] ?? 0;
      const rate = offer.credits ? creditPrice(offer,bench,fee,state,night?catalog.offPeakFactor:1) :
        offerPrice(offer, bench, fee, state.unit, peak && !holiday, state);
      const divisor = offer.membership ? 1 : rate.multiplier;
      const net = key => offer.credits ? offer.creditRates[key]*rate.factor*fee/offer.credits :
        offer.free ? 0 : divisor ? offer[key]*rate.factor/divisor : null;
      const row = { ...offer, ...rate, bench, holiday, group: PLANS[offer.plan].group, hardCap:PLANS[offer.plan].hardCap,
        uid: offer.plan + '/' + offer.id, result, score: result?.score ?? null,
        netInput: net('input'), netOutput: net('output'),
        taskMode,estimated:!!bench?.estimated,tokens:taskMode?bench?.tokens:null, speed: taskMode ? bench?.seconds || null :
          bench?.seconds && bench.tokens ? bench.tokens / bench.seconds : null };
      if (!byKey.has(row.key)) byKey.set(row.key, []);
      byKey.get(row.key).push(row);
      all.push(row);
    }
  }
  for (const rows of byKey.values()) {
    const best = cheapestApi(rows);
    const directRate = rows.find(r=>r.plan==='direct')?.rate;
    for (const row of rows) {
      if (row.credits) row.multiplier = directRate && row.effective ? directRate / row.effective : null;
      const route = PLANS[row.plan].api && cheapestApi(rows, PLANS[row.plan].api);
      row.topup = route?.rate ?? null;
      row.api = best?.rate ?? null;
      row.apiPlan = best?.plan;
      row.apiNames = best ? [...new Set(rows.filter(r=>!r.fee && r.rate===best.rate)
        .map(r=>r.vendor ? r.vendor+' direct' : PLANS[r.plan].title))].sort() : [];
      row.cost = state.quantity ? monthly(row, state.quantity, row.topup) : row.effective;
      row.apiCost = row.api ? row.api * (state.quantity || 1) : null;
      row.saving = row.cost && row.apiCost ? 1 - row.cost / row.apiCost : null;
    }
  }
  const usage=state.heavy?priceHeavy(data,byKey,state,PLANS):null;
  for(const row of all) if(taskMode && row.cost!=null && row.bench?.success>0)
    row.perSuccess=row.cost/(state.quantity || 1)/row.bench.success;
  return { all, byKey, peak, night, release, usage, nextChange:direct.nextChange, compared:compareModels(byKey,state) };
}

export const offerOrder = (a,b) => (a.cost ?? Infinity)-(b.cost ?? Infinity) ||
  a.fee-b.fee || (b.allowance || 0)-(a.allowance || 0) || (b.credits || 0)-(a.credits || 0) ||
  PLANS[a.plan].title.localeCompare(PLANS[b.plan].title) || a.uid.localeCompare(b.uid);

export function compareModels(byKey, state) {
  const models=new Map();
  for (const [key,offers] of byKey) {
    const rows=offers.filter(r=>r.reported || state.plans.includes(r.group)).sort(offerOrder);
    const best=rows.find(r=>!r.free && r.cost!=null);
    const row=best || rows.find(r=>!r.free) || rows[0] || offers[0];
    models.set(key,{key,row,best,available:rows.length>0,free:rows.find(r=>r.free)});
  }
  return models;
}

// Compare the metrics that are actually visible. Ties survive. Deduplicate only
// for display so every equivalent route remains available in the price breakdown.
const quantize = n => Number(n.toPrecision(11));
export function dominates(a, b, axes) {
  let strict = false;
  for (const axis of axes) {
    const lower=axis==='cost' || axis==='tokens' || (axis==='speed' && a.taskMode);
    const diff = (quantize(a[axis]) - quantize(b[axis])) * (lower ? -1 : 1);
    if (diff < 0) return false;
    strict ||= diff > 0;
  }
  return strict;
}

// Measure proximity to the displayed segments, not just the winners at their
// endpoints. One radius corresponds to a 25% price ratio, 15% speed or the
// benchmark's own score tolerance. Hidden axes cannot affect the result.
function frontierDistance(p, frontier, axes, gap, log) {
  const offset = q => axes.map(axis => {
    if (axis === 'cost' && log) return Math.log(q.cost / p.cost) / Math.log(1.25);
    const step = axis === 'score' ? gap : Math.abs(p[axis]) * (axis === 'speed' ? .15 : .2);
    return (q[axis] - p[axis]) / (step || 1);
  });
  let previous, distance = Infinity;
  for (const q of frontier) {
    const v = offset(q);
    distance = Math.min(distance, Math.hypot(...v));
    // In 3D the frontier is a set of offers. There is no line between them.
    if (axes.length === 2 && previous) {
      const [x,y] = previous, dx = v[0]-x, dy = v[1]-y;
      const t = Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy || 1)));
      distance = Math.min(distance, Math.hypot(x+t*dx,y+t*dy));
    }
    previous = v;
  }
  return distance;
}

export function isNearby(p, frontier, axes, gap=5, log=false) {
  return frontierDistance(p,frontier,axes,gap,log) <= 1 + 1e-9;
}

export function selectOffers(catalog, state) {
  const axes = AXES[state.view];
  const pinned=new Set(state.pins || []);
  const only=state.only==='1' && pinned.size;
  const rows = catalog.all.filter(r => (r.reported || state.plans.includes(r.group)) && (!only || pinned.has(r.key)));
  const groups = new Map();
  for (const r of rows) {
    if (r.free || (r.fee && !r.allowance && !r.credits && !(r.membership && (state.quantity || state.heavy))) ||
        (state.heavy && !r.cost) || !axes.every(a => Number.isFinite(r[a]))) continue;
    const k = axes.map(a => quantize(r[a])).join('|');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const points = Array.from(groups.values(), alternatives => {
    // For an exact tie prefer the least commitment, then the larger allowance.
    alternatives.sort(offerOrder);
    const pin=alternatives.find(r=>pinned.has(r.key) && catalog.compared?.get(r.key)?.row.uid===r.uid);
    return { ...(pin || alternatives[0]), alternatives, pinned:!!pin };
  });
  points.sort((a,b) => a[axes[0]] - b[axes[0]] || b[axes[1]] - a[axes[1]]);
  const frontier = points.filter(p => !points.some(q => dominates(q, p, axes)));
  const gap=METRICS[state.metric].gap;
  // Keep the price transform identical across Frontier, Nearby and All.
  const prices=axes.includes('cost') ? points.map(p=>p.cost) : [];
  const logCost=prices.length>0 && Math.min(...prices)>0 && Math.max(...prices)/Math.min(...prices)>=6;
  for (const p of points) {
    p.front = frontier.includes(p);
    p.near = !p.front && isNearby(p,frontier,axes,gap,logCost);
  }
  const visible = points.filter(p => p.front || p.pinned || (!only && (state.filter === 'all' ||
    (state.filter === 'near' && p.near))));
  return { visible, frontier, points, rows, axes, logCost };
}

// An independent benchmark can have scores but no matching LiveBench data.
// Offer another release only when it produces a real chart with these settings.
export function liveBenchRecovery(data,catalog,state) {
  if(state.metric==='runs' || METRICS[state.metric].source==='arenaTasks' || (state.unit==='task' && !taskMetric(state.metric))) return;
  const needsSpeed=['space','ability'].includes(state.view);
  if (!needsSpeed && !(state.view==='value' && state.unit==='task')) return;
  const count=chart=>new Set(chart.points.flatMap(p=>p.alternatives.map(r=>r.key))).size;
  const models=needsSpeed ? count(selectOffers(catalog,{...state,view:'value'})) : 0;
  const fallback=models?{models}:undefined;
  if (METRICS[state.metric].source==='bench' || (!models && state.unit!=='task')) return fallback;
  for (const {release} of data.bench.releases) {
    if (release===catalog.release.release) continue;
    const option={...state,release};
    const matches=count(selectOffers(priceCatalog(data,option),option));
    if (matches) return {models,release,matches};
  }
  return fallback;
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
