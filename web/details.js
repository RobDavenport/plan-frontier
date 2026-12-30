import { PLANS, directSources, UNITS, METRICS, metricFor, assessment, mixLabel, offerOrder, formatMoney as money, formatMultiplier as mult, releaseDate, adjustedTask } from './model.js';
import { escape as esc, dot, planName, speedLabel } from './ui.js';
import { directDetail } from './direct-rates.js';
import { coverage } from './usage.js';
import { providerLink } from './provider-links.js';

export const number = n => n == null ? '—' : n.toLocaleString('en-US', {maximumFractionDigits:1});
export const metricTitle = state => metricFor(state).short;
export const quantityLabel = state => state.unit === 'task' ? 'tasks' : 'million ' +
  ({mix:'tokens',input:'input tokens',output:'output tokens',cache:'cached input tokens'})[state.unit];
export const billLabel = state => state.quantity ? 'Monthly bill' : 'Cost per ' + UNITS[state.unit];
export const sourceName = id => ({opencode:'OpenCode',command:'Command Code',commandPlans:'Command Code plans',openkodo:'OpenKodo',mimo:'Xiaomi MiMo',vercel:'Vercel Token Pass',nexus:'Fireworks Nexus',routerplus:'RouterPlus',bench:'LiveBench'})[id] || METRICS[id]?.title;
export const when = date => new Date(date).toLocaleString('en-GB', {
  day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'
}) + ' UTC';
const link = (url, name) => '<a target="_blank" rel="noopener" href="'+esc(url)+'">'+esc(name)+'</a>';
const fact = (name,value) => '<div class="fact"><span>'+esc(name)+'</span><b>'+esc(value)+'</b></div>';
const compact = n => n ? '$'+Number(n.toFixed(4)).toLocaleString('en-US',{maximumFractionDigits:4}) : '—';
export const quota = r => r.credits ? number(r.credits/1000)+'B cr' : r.allowance ? compact(r.allowance) : '—';
const cap = (r, fraction=1) => r.credits ? quota(r) :
  r.allowance ? compact(r.allowance*fraction) : r.fee && !r.membership ? '—' : 'Metered';
const fmtRate = (value, factor) => {
  if (value == null) return '—';
  if (typeof value === 'object') return Object.entries(value).map(([k,v])=>esc(k)+' '+money(v*factor,true)).join(' · ');
  return money(value*factor,true);
};

export function whyMissing(p, state) {
  if(p.reported) return 'Cost not reported';
  if (p.free) return 'Free or limited access';
  if (state.heavy) return p.usage?.unavailable || (p.fee && !p.membership && !p.allowance && !p.credits ? 'Allowance pending' : 'Rate unavailable');
  if (p.membership && !state.quantity) return 'Set monthly usage';
  if (p.membership && !p.rate) return 'Rate unavailable';
  if ((p.credits || p.hardCap) && state.quantity && p.capacity && state.quantity>p.capacity) return 'Over quota';
  if (p.fee && !p.allowance && !p.credits) return 'Allowance pending';
  if (state.unit==='task' && !p.bench?.task && !p.bench?.usage) return 'Awaiting task data';
  if (state.unit==='task' && p.credits && !p.creditRate) return 'Token breakdown required';
  if (state.unit==='task' && !p.rate) return 'Token mix unknown';
  if ((state.unit==='cache' || (state.unit==='mix' && state.cached)) && !p.rate) return 'Cache rate unavailable';
  if (state.quantity && p.effective && !p.cost) return 'Top-up rate unknown';
  return 'Rate unavailable';
}

const heavyMoney = (n, precise=false) => Number.isFinite(n) ? n===0 ? '$0' : money(n,precise) : '—';
const heavyNumber = n => Number.isFinite(n) ? n.toLocaleString('en-US',{maximumFractionDigits:4}) : '—';
const coveredShare = r => esc(coverage(r.share));
const heavyPayg = r => r.usage?.limits ? r.usage.overflow : r.usage?.metered;
const capNames = {five:'5-hour',week:'Weekly',month:'Monthly'};

function duration(hours) {
  if (!Number.isFinite(hours)) return '—';
  if (hours>0 && hours*60<1) return 'under 1 min';
  const minutes=Number((hours*60).toFixed(2));
  const rest=Number((minutes%60).toFixed(2));
  return minutes<60 ? minutes+' min' : Math.floor(minutes/60)+' h'+(rest?' '+rest+' min':'');
}

function heavyBasis(state,usage,month) {
  const h=state.heavy;
  const interval=h.every ? ' every '+h.every+(h.every===1?' hour':' hours') : ' per active day';
  if(h.basis==='tasks') return '<p>'+heavyNumber(h.spend)+' attempts'+interval+' on each model. '+heavyNumber(month.volume)+' attempts this month, spread evenly across active hours. Fractional tasks represent average usage.</p>';
  const reference=[usage?.name || month?.name,usage?.reference || month?.reference].filter(Boolean).map(esc).join(' · ');
  const basis=h.basis==='tokens' ? heavyNumber(h.spend)+'M tokens'+interval+' on every model' :
    heavyMoney(h.spend,true)+interval+(h.basis==='each'?' at each model’s API rate':' at one reference API rate')+
    (reference?' · '+reference:'');
  const amount=usage?.amount ?? month?.volume;
  return '<p>'+basis+'. '+(Number.isFinite(amount)?'<b>'+heavyNumber(amount)+'M tokens</b> this month. ':'')+esc(mixLabel(state))+'.</p>';
}

function heavyLimits(r) {
  const u=r.usage;
  if (!u?.limits) return '';
  const value=n=>Number.isFinite(n) ? r.credits ? heavyNumber(n)+'M credits' : heavyMoney(n,true) : '—';
  const rows=Object.entries(capNames).filter(([key])=>Number.isFinite(u.limits[key])).map(([key,label])=>
    '<tr><td>'+label+'</td><td>'+value(u.mostUsed?.[key])+'</td><td>'+value(u.limits[key])+'</td><td>'+
    (Number.isFinite(u.blocked?.[key])?heavyNumber(u.blocked[key])+(r.taskMode?'':'M'):'—')+'</td></tr>').join('');
  const reset=({
    fixed:'Five-hour and seven-day blocks start when billing begins.',
    monday:'Five-hour windows start at first use. Weekly caps reset Monday at 00:00 UTC.',
    first:'Five-hour and seven-day windows start at first use.',
    firstFive:'A fixed five-hour window starts at first use. No weekly cap.',
    monthly:'Monthly allowance only. No five-hour or weekly cap.',
    credits:'Credits have a hard monthly limit.'
  })[u.limits.clock];
  const first=u.first;
  const timing=first ? '<p><b>'+esc(capNames[first.cause] || 'Plan')+' cap first</b> after '+duration(first.worked)+' of work'+
    (first.worked===first.elapsed?'':' · '+duration(first.elapsed)+' elapsed since billing began')+'.</p>' :
    u.first===null && !u.unavailable ? '<p>No cap reached during this workload.</p>' : '';
  return timing+(rows?'<details><summary>Allowance and resets</summary><div class="break-table heavy-limits"><table><thead><tr><th>Window</th><th>Most used</th><th>Cap</th><th>'+(r.taskMode?'Tasks':'Tokens')+' over cap</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
    '<p class="fineprint">'+(reset?reset+' ':'')+(r.credits?'Credits are shared across models. Service stops when they run out.':'Caps measure metered spend. Tokens over a cap are outside the allowance.')+'</p></details>':'');
}

function heavyExplanation(r,state,month) {
  const u=r.usage;
  const available=Number.isFinite(r.bill) && Number.isFinite(r.cost) && !u?.unavailable;
  const payg=heavyPayg(r);
  const title=esc(planName(r));
  const included=!!u?.limits;
  const label=r.membership?'Membership fee plus metered usage':included?'Included plan':r.fee?'Subscription':'Metered API';
  let html='<strong>'+title+' · '+(available?heavyMoney(r.bill)+'/mo':esc(whyMissing(r,state)))+'</strong>';
  if (available) {
    html+='<p class="formula">'+heavyMoney(r.fee || 0)+' fee + '+heavyMoney(payg)+' PAYG = <b>'+heavyMoney(r.bill)+'/mo</b></p>'+
      '<p><b>'+heavyMoney(r.cost,true)+' per '+(r.taskMode?'task':'1M mixed tokens')+'</b> after fees and caps.</p>';
  } else if (Number.isFinite(r.fee) && r.fee>0) {
    html+='<p>'+heavyMoney(r.fee)+' monthly fee. No complete bill for this workload.</p>';
  }
  if (included) {
    html+='<p>'+label+' · '+(Number.isFinite(r.share)?'<b>'+coveredShare(r)+' covered</b>':'Coverage unknown')+
      (Number.isFinite(u.covered)?' · '+heavyNumber(u.covered)+(r.taskMode?' tasks':'M tokens')+' included':'')+'.</p>'+heavyLimits(r);
    if(r.taskMode) html+='<p>Estimated capacity without overflow: '+heavyNumber(u.capacity)+' tasks/month at a constant pace on this schedule.</p>';
    if (r.credits || u.unavailable==='Over quota') {
      html+='<p>Hard stop at quota. A separate API purchase is not included.</p>';
    } else if (u.unavailable==='Top-up rate unknown') {
      html+='<p>Extra usage has no verified same-provider rate.</p>';
    } else if (u.overflow>0) {
      html+='<p>Extra tokens use '+(u.api?esc(u.api):'the same provider’s API')+' at published PAYG rates.</p>';
    }
  } else if (r.membership) {
    html+='<p>MOAT charges a membership fee and meters every token at member rates. No usage is included.</p>';
  } else if (!r.fee) {
    html+='<p>Metered API · No subscription fee or included tokens.</p>';
  }
  if (r.credits && r.creditRates) {
    const rates=r.creditRates;
    html+='<p class="fineprint">Credits per token · '+heavyNumber(rates.input)+' input, '+heavyNumber(rates.cache)+' cache read, '+heavyNumber(rates.output)+' output.</p>';
  }
  if (Number.isFinite(r.apiCost) && Number.isFinite(r.apiBill)) {
    const delta=Math.abs(r.saving*100);
    const comparison=available && Number.isFinite(r.saving) ? (delta<.05?'Same bill as':number(delta)+'% '+(r.saving>0?'less':'more')+' than')+' the best published meter' : 'Best published meter';
    html+='<p>'+comparison+' · '+heavyMoney(r.apiBill)+'/mo at '+heavyMoney(r.apiCost,true)+(r.taskMode?' per task':' per 1M')+
      (r.apiNames?.length?' · '+esc(r.apiNames.join(' / ')):'')+'.</p>';
  }
  return html+'<details><summary>Pricing basis</summary>'+heavyBasis(state,u,month)+heavySchedule(state,month)+'</details>';
}

function heavySchedule(state,month) {
  const h=state.heavy;
  const dates=month?.origin && month?.end ? when(month.origin)+' to '+when(month.end) : esc(h.start)+' at '+h.at+' UTC';
  return '<p>'+dates+'. '+h.hours+' hours a day, '+h.days+' days a week from Monday'+
    (Number.isFinite(month?.workdays)?' · '+number(month.workdays)+' active days':'')+'.</p>';
}

function heavyRates(state) {
  if(state.period==='fixed') return 'Only routes with fixed rates are included.';
  return state.period==='off' ? 'Fixed off-peak rates apply throughout.' :
    state.period==='peak' ? 'Fixed peak rates apply throughout.' :
    'Scheduled rates use each hour’s peak or off-peak price.';
}

function heavyMethod(state,month) {
  return '<h3>Heavy usage</h3><div class="explainer">'+heavyBasis(state,null,month)+heavySchedule(state,month)+
    (month?.missing?'<p>API reference unavailable. A matching workload cannot be priced.</p>':'')+
    '<p>Monthly bill = fee + PAYG. Divide by '+(state.unit==='task'?'attempts':'millions of mixed tokens')+' for the effective price. Covered is the share of usage paid for by the allowance.</p></div>'+
    '<details><summary>How the workload is priced</summary>'+
    '<p>Usage is spread evenly over active hours for one billing month in UTC. Each week starts on Monday and uses the first '+state.heavy.days+' days. A daily amount is spread across the workday. An interval amount sets an hourly pace. '+heavyRates(state)+'</p>'+
    '<p>Each model converts the same dollar pace at its own standard direct API rate, or the lowest complete reseller quote if direct pricing is missing. Token volumes can differ. A reference model converts dollars once for all models. A token pace gives every model the same volume.</p>'+
    '<p>Plans draw down dollar allowances or credits. Five-hour and weekly limits reset on their own schedules, using rolling or fixed windows as published. Monthly pools renew at the billing boundary. The first cap shows working time and, when different, elapsed time including breaks.</p>'+
    '<p>Extra tokens are priced at the same provider’s matching PAYG rate. This estimate assumes funded top-ups. Actual charges depend on your settings. Hard stops and missing rates leave the bill unpriced. Credit plans stop at quota.</p>'+
    '<p>Metered APIs charge for all tokens. MOAT adds a membership fee. Savings compare the entire bill with the lowest published matching API bill, even outside your filters. Prices are in USD before tax and processing fees.</p></details>';
}

function creditExplanation(r,state) {
  const units=UNITS[state.unit];
  const cr=n=>n.toLocaleString('en-US',{maximumFractionDigits:4});
  const unitPrice=r.cost ? money(r.cost,true)+' per '+(state.quantity?'month':units) : whyMissing(r,state);
  const {input,cache,output}=r.creditRates;
  const usage=state.unit==='mix'?'At '+mixLabel(state)+', ':'';
  const calc=r.creditRate?
    '<p>'+usage+cr(r.credits)+'M monthly credits ÷ '+cr(r.creditRate)+'M credits per '+units+
    ' = <b>'+cr(r.capacity)+' × '+units+'</b>.</p>'+
    '<p>'+money(r.fee)+' monthly fee ÷ '+cr(r.capacity)+' = <b>'+money(r.effective,true)+'</b> per '+units+
    (r.multiplier?' at full use ('+mult(r.multiplier)+' the usage of the same spend on Xiaomi’s direct API)':'')+'.</p>':'';
  return '<strong>'+esc(PLANS[r.plan].title)+' · '+unitPrice+'</strong>'+
    '<p>Credits per token · '+cr(input)+' input, '+cr(cache)+' cache read, '+cr(output)+' output. '+
    (r.factor<1?'Applying the '+mult(r.factor)+' night rate.':'Standard rate.')+'</p>'+calc+
    '<p>The credit pool is shared. When it runs out, service stops. Switching to a separate API key is a separate purchase.</p>';
}

function priceExplanation(r,state,month) {
  if (state.heavy && !r.free) return heavyExplanation(r,state,month);
  if (r.credits) return creditExplanation(r,state);
  if (r.free) return '<strong>Limited free access</strong><p>'+(r.freeUntil?'Promotion listed until '+esc(r.freeUntil)+'. The table shows regular prices. ':'')+'Free previews and restricted routes can change or end. They are excluded from the paid frontier.</p>';
  if (r.membership) {
    const estimate=r.cost?money(r.fee)+' membership + '+number(state.quantity)+' × '+money(r.rate,true)+' = <b>'+money(r.cost)+'/mo</b>.':
      state.quantity?'No price for this unit. Try a token price.':'Enter a volume in Pricing → My usage to include the fee in your comparison.';
    return '<strong>Command Code MOAT · '+money(r.fee)+'/month plus usage</strong><p>'+estimate+'</p>'+
      '<p>Metered at member prices with no included allowance. This assumes an individual membership, without stacking it on another plan.</p>';
  }
  if (r.fee && !r.allowance) return '<strong>Waiting for an allowance</strong><p>There is no verified cap for this plan and model yet.</p>';
  if (r.hardCap && r.capacity && state.quantity>r.capacity) return '<strong>Over quota</strong><p>This volume exceeds the monthly pass allowance.</p>';
  if (!r.effective) {
    const why = r.bench?.usage?'Missing token counts or required provider rates.':r.bench?.task ? 'Input and output rates changed by different proportions. A task cost would require a token breakdown the benchmark does not provide.' :
      'There is no comparable task cost for this model in the selected release.';
    return '<strong>'+whyMissing(r,state)+'</strong><p>'+(state.unit==='task'?why:'A comparable per-token rate is unavailable.')+
      ' Available token prices are below.</p>';
  }
  let math='';
  if (r.fee) {
    math='<p class="formula">'+cap(r)+' allowance ÷ '+compact(r.fee)+' fee = <b>'+mult(r.multiplier)+'</b> usage</p>'+
      '<p class="formula">'+money(r.rate,true)+' ÷ '+mult(r.multiplier)+' = <b>'+money(r.effective,true)+'</b> per '+UNITS[state.unit]+'</p>';
    if (state.quantity) {
      const extra=Math.max(0,state.quantity-r.capacity);
      math += '<p>'+compact(r.fee)+' monthly fee'+(extra ? ' + '+number(extra)+' extra '+quantityLabel(state)+
        (r.topup?' at '+money(r.topup,true)+' each':' without a verified top-up rate') : ' covers this workload')+'.</p>';
    }
    if (r.api && r.cost) {
      const delta = Math.abs(r.saving*100);
      const comparison = delta < .05 ? 'Same price as' :
        number(delta)+'% '+(r.saving>0?'less':'more')+' than';
      math += '<p>'+comparison+' the lowest matching API price of '+money(r.apiCost,true)+' ('+esc(r.apiNames.join(' / '))+').</p>';
    }
  } else {
    math = '<p>Pay only for the usage you consume. There is no subscription fee.</p>';
    if (state.quantity) math += '<p>'+number(state.quantity)+' × '+money(r.rate,true)+' = '+money(r.cost)+'</p>';
  }
  if (state.unit==='mix') {
    const prompt=state.input/100, reads=state.cached/100;
    const pieces=[[prompt*(1-reads),r.input,'input'],[prompt*reads,r.cache,'cached'],[1-prompt,r.output,'output']];
    const terms=pieces.filter(([share])=>share).map(([share,rate,label])=>
      Number((share*100).toFixed(2))+'% × '+money(rate*r.factor,true)+' '+label);
    math += '<p>Token mix · '+mixLabel(state)+'</p><p>'+terms.join(' + ')+' = '+money(r.rate,true)+' metered per million.</p>';
  }
  if (state.unit==='task' && !r.bench.usage) {
    const base = r.bench.task, factor=adjustedTask(r,r.bench)*r.factor/base;
    math += '<p>LiveBench recorded '+money(base,true)+' per coding task across '+r.bench.tasks+' tasks. '+
      (Math.abs(factor-1)>.00001?'This route’s token rates are '+mult(factor)+' the benchmark rates. ':'')+
      'Estimated metered cost is '+money(r.rate,true)+' per task.</p>';
  }
  return '<strong>'+esc(r.vendor?r.vendor+' direct':PLANS[r.plan].title)+' · '+(r.cost ? money(r.cost,!state.quantity)+' '+(state.quantity?'per month':'per '+UNITS[state.unit]) : 'Top-up rate missing')+'</strong>'+math;
}

function rateTable(r,heavy) {
  const full=!heavy && r.fee && !r.membership && !r.free;
  const items = [['Input','input'],['Output','output'],['Cached input','cache'],['Cache write','write']];
  return '<h3>'+esc(planName(r))+' · USD per 1M tokens</h3><div class="break-table"><table><thead><tr><th>Token type</th><th>Metered</th>'+
    (full ? '<th>Full usage</th>' : '')+'</tr></thead><tbody>'+
    items.filter(([,field])=>r[field]!=null).map(([name,field]) =>
      '<tr><td>'+name+'</td><td>'+fmtRate(r[field],r.factor)+'</td>'+
      (full?'<td>'+(r.multiplier?fmtRate(r[field],r.factor/r.multiplier):'—')+'</td>':'')+'</tr>'
    ).join('')+'</tbody></table></div>';
}

const testedAs = result => [result.model,result.harness,result.modality,result.tested].filter(Boolean).map(esc).join(' · ');

function scoreSummary(data, catalog, r, state) {
  const scores=Object.entries(METRICS).map(([id,metric])=>{
    const active=id===state.metric;
    const result=assessment(data,catalog.release,r.key,id,active?state.part:'');
    if (result?.score==null) return '';
    const fmt=n=>metric.source==='arenaTasks'?n.toFixed(3):number(n);
    const range=result.low!=null?' · interval '+fmt(result.low)+'–'+fmt(result.high):'';
    return '<button class="other-score" data-assessment="'+id+'" aria-pressed="'+(state.metric===id)+'">'+
      '<span>'+(active?metricFor(state).title:metric.title)+'<small>'+testedAs(result)+range+'</small></span><b>'+
      result.score.toFixed(metric.source==='arenaTasks'?3:metric.game?2:1)+'</b></button>';
  }).join('');
  return '<h3>Benchmark results</h3>'+(scores?
    '<div class="score-list">'+scores+'</div><p class="fineprint">Choose a score to redraw the chart. Compare scores within one benchmark. Intervals come from the original sources.</p>':
    '<p class="fineprint">No verified match yet. This model stays in All prices until a benchmark matches its version.</p>');
}

function arenaEstimate(r,state,series) {
  const {input,cache,output}=r.bench.usage;
  const scenario=(label,uncached,cached)=>{
    const base=adjustedTask(r.creditRates || r,{estimated:true,usage:{input:uncached,cache:cached,output}});
    if(!base) return label+': rate unavailable';
    const rate=base*r.factor, pool=r.credits || r.allowance;
    return label+': '+(r.credits?number(rate*1e6)+' credits':money(rate,true))+'/task'+
      (pool?' · '+number(pool/rate)+' tasks/mo':'');
  };
  return '<p><b>Approximate.</b> Assumes '+number(input)+' uncached and '+number(cache)+' cached input tokens per task. Median output is billed once; reasoning split and elapsed time are unknown. Hosts, effort availability and task mix may differ.</p>'+
    '<p>'+link(series.source,'Agent Arena')+' · '+esc(series.published)+' · IPS interval '+r.bench.low.toFixed(3)+' to '+r.bench.high.toFixed(3)+
    (r.bench.task!=null?' · Separate reported median cost: '+money(r.bench.task,true):' · No reported cost')+'.</p>'+
    (r.free||state.heavy?'':'<details><summary>Input and cache sensitivity</summary><p>Metered usage before fees and reset limits, at the selected rate. Scenarios are illustrative.</p><p>'+
      [scenario('Output alone',0,0),scenario('Selected inputs',input,cache),scenario('No cache',input+cache,0),scenario('All cached',0,input+cache)].join('<br>')+'</p></details>');
}

export function priceDetail(data, catalog, r, state, tied=[]) {
  if(r.reported) {
    const series=data.arenaTasks;
    return '<div class="facts">'+fact('Overall score',r.score.toFixed(3))+
      fact('Median cost / task',money(r.cost,true))+fact('Median output / task',number(r.tokens))+'</div>'+
      '<p>Reported interval: '+r.result.low.toFixed(3)+' to '+r.result.high.toFixed(3)+'. The overall score is a relative rating.</p>'+
      '<p>Cost and output are separate medians across observed tasks. Tasks may vary between models. These figures cannot recover input, cache hits, elapsed time, or mean spend for a subscription.</p>'+
      '<p>'+link(series.source,'Agent Arena · overall')+' · '+esc(series.published)+' · '+esc(series.credit)+'</p>';
  }
  const routes = [...catalog.byKey.get(r.key)].sort(offerOrder);
  const src = data[r.sourceId || PLANS[r.plan].source];
  const [five,week] = src.planWindows?.[r.plan] || src.windows || [];
  const metric=metricFor(state);
  const earlier = data.bench.releases.filter(d=>d.scores[r.key]?.[metric.source==='bench'?state.metric:'coding']!=null && d.release!==catalog.release.release);
  const score = r.score!=null?r.score.toFixed(r.estimated?3:metric.game?2:1)+
    (state.metric==='gamedev'?'%':metric.source==='bench'||metric.ceiling===100?'/100':''):'No match';
  const facts = '<div class="facts">'+fact(metric.title,score)+
    (r.estimated?fact('Median output / task',number(r.tokens)):fact(r.taskMode?'Time per task':'Est. speed',speedLabel(r)))+
    (state.heavy ? (Number.isFinite(r.usage?.amount)?fact(r.taskMode?'Monthly tasks':'Monthly tokens',heavyNumber(r.usage.amount)+(r.taskMode?'':'M')):'') :
      r.capacity ? fact('Included '+quantityLabel(state),number(r.capacity)) : '')+'</div>';
  const options = !r.bench && earlier.length ? '<p class="fineprint">Tested on LiveBench '+earlier.slice(0,2).map(d=>
    '<button class="inline" data-release="'+d.release+'">'+releaseDate(d.release)+'</button>').join(' and ')+'. Select a release to switch the entire chart.</p>':'';
  const rows=routes.map(p=>'<tr data-route="'+esc(p.uid)+'" class="'+(r.uid===p.uid?'current':'')+'">'+
    '<td><button class="route" aria-pressed="'+(p.uid===r.uid)+'">'+dot(p.group)+esc(planName(p))+'</button></td>'+
    (state.heavy ? '<td>'+coveredShare(p)+'</td><td>'+(p.free || p.usage?.unavailable?'—':heavyMoney(heavyPayg(p)))+'</td><td>'+
      (p.free?'Limited':heavyMoney(p.bill))+'</td><td><strong>'+(p.free?'—':heavyMoney(p.cost,true))+'</strong></td>' :
      '<td>'+(p.fee?compact(p.fee):'—')+'</td><td>'+cap(p)+'</td>'+
      '<td>'+(p.fee?mult(p.multiplier):'—')+'</td><td><strong>'+(p.free?'Free':p.membership&&!state.quantity?'Fee + use':money(p.cost,!state.quantity))+'</strong></td>')+'</tr>').join('');
  const equal=routes.filter(p=>p.cost!=null && r.cost!=null && Math.abs(p.cost-r.cost)<1e-10 && p.uid!==r.uid);
  const tiedRates=equal.length?'<p class="fineprint">Same price at this workload · '+
    equal.map(p=>'<button class="inline" data-route="'+esc(p.uid)+'">'+esc(planName(p))+'</button>').join(', ')+'</p>':'';
  const limitations=[];
  if (r.peak && !state.heavy) limitations.push((r.factor>1?'Peak':'Off-peak')+' prices apply. The peak rate is '+mult(r.peak)+' the base rate.');
  if (r.peakRates && !state.heavy) limitations.push(r.offRates?'Peak rates apply.':'Off-peak rates apply.');
  if (r.holiday && (r.peak || r.peakRates) && !state.heavy) limitations.push('Chinese public holiday pricing applies.');
  if (state.heavy && (r.peak || r.peakRates)) limitations.push(heavyRates(state));
  if (r.plan==='team') limitations.push('Team Pro shows one seat.');
  if (r.plan==='moat' && src.annualMoat) limitations.push('MOAT also advertises '+money(src.annualMoat)+'/month paid yearly.');
  if (r.tiered) limitations.push('Longer contexts may cost more.');
  if (r.training) limitations.push('This route may train on submitted data.');
  if (r.restricted || r.key==='muse-ember-1-1') limitations.push('Regional restrictions may apply.');
  const max=src.maxCaps?.[r.plan];
  const allowance=src===data.nexus?
    '<p class="fineprint">Estimated using Fireworks Standard rates and '+cap(r)+' of shared open-model usage per month'+
    (r.plan==='nteam'?' per seat':'')+'. The five-hour limit is unpublished, so heavy usage is unavailable.</p>':
    src===data.routerplus && r.fee?
    '<p class="fineprint">'+(src.paused?'New passes paused. Existing passes renew. ':'')+
    cap(r)+' per month at peak list rates all day. No five-hour or weekly cap. Estimates assume a renewal with prepaid overflow. First-day restrictions may apply to new passes.</p>':
    r.hardCap?'<p class="fineprint">Shared team allowance: '+cap(r)+' per month if used only for this model. '+
    (five?cap(r,five)+' per five hours from first use.':'No five-hour cap.')+
    ' No weekly cap. DeepSeek uses off-peak rates 24/7. Estimates assume a Token Pass-only key. Standard keys can fall back to paid Gateway credits at variable rates.</p>':
    !state.heavy && r.allowance ? '<p class="fineprint">If you only use this model, you get up to '+
    (max?compact(max[0]):cap(r,five))+' per 5 hours, '+
    (max?compact(max[1]):cap(r,week))+' per week and '+cap(r)+' per month. '+
    (max?'Max has separate standard and premium limits.':'Switching models draws from the same pool.')+'</p>':'';
  const threshold = !state.heavy && r.api && r.effective && r.fee && r.effective<r.api ?
    '<p class="fineprint">Below about <b>'+number(r.fee/r.api)+' '+quantityLabel(state)+'</b> per month the lowest listed API costs less than the subscription fee.</p>':'';
  const source=({go:0,plus:0,oc:1,goat:0,cc:1,pro:0,max10:1,max20:1,moat:2,team:3,ok:0,klite:1,kpro:1,mlite:0,mstandard:0,mpro:0,mmax:0,vpass:0,vplus:0,rpass:0,rplus:0,rmax:0,rp:0,npro:2,nmax:2,nultra:2,nteam:2})[r.plan];
  const exact=r.estimated?arenaEstimate(r,state,data.arenaTasks):state.metric==='runs'?'<p>'+esc(data.runs.benchmark+' · '+data.runs.release.slice(0,8)+' · '+data.runs.harness+' · '+r.bench.effort)+' · '+r.bench.tasks+' attempts. Mean tokens per attempt: '+
    Object.entries(r.bench.usage).map(([key,n])=>key+' '+number(n)).join(', ')+'. Reasoning billed at output rates.'+
    (r.bench.success!=null?' Pass rate: '+coverage(r.bench.success)+'.':'')+
    (r.perSuccess?' Estimated cost per success: '+money(r.perSuccess,true)+'.':'')+'</p>'+
    (data.runs.source?'<p>'+link(data.runs.source,'Pi build sessions')+' · '+(r.bench.model==='kimi-k-3'?'DeepInfra':'Together')+'. Reported reasoning is included in billed output. A zero reasoning counter may reflect undisclosed reasoning.</p>':''):
    r.taskMode && r.bench?'<p>LiveBench · '+esc(r.bench.model)+' · '+number(r.bench.tasks)+' attempts · '+number(r.bench.tokens)+' output tokens per attempt. Inference time excludes tools. Coding awards partial credit; pass rate unknown. See '+link(catalog.release.source+'notes.json','release notes')+' for effort and fallback settings.</p>':
    (r.result && metric.source!=='bench')?'<p class="fineprint">'+
    link(metric.link,metric.title)+' tested '+testedAs(r.result)+(r.result.low!=null?' · interval '+
      number(r.result.low)+'–'+number(r.result.high):'')+'.</p>':'';
  const samePoint=tied.length?'<p class="fineprint">Same chart position · '+tied.map(other=>
    '<button class="inline" data-route="'+esc(other.uid)+'">'+esc(other.name)+'</button>').join(', ')+'</p>':'';
  const rawFirst=state.table==='direct'||r.vendor;
  const raw=directDetail(data,routes);
  return (rawFirst?raw:'')+facts+exact+options+samePoint+'<div class="explainer">'+priceExplanation(r,state,catalog.usage)+'</div>'+
    tiedRates+'<h3>Compare every route</h3><div class="break-table'+(state.heavy?' heavy-routes':'')+'"><table><thead><tr><th>Route</th>'+
      (state.heavy?'<th>Covered</th><th>PAYG/mo</th><th>Bill/mo</th><th>'+(r.taskMode?'$/task':'$/1M')+'</th>':
        '<th>Fee/mo</th><th>Usage/mo</th><th>×</th><th>'+(state.quantity?'Bill/mo':state.unit==='task'?'$/task':'$/1M')+'</th>')+
      '</tr></thead><tbody>'+rows+'</tbody></table></div>'+
    '<p class="fineprint">Select a row to check its calculation. All routes are shown, including plans outside your filter.</p>'+
    allowance+threshold+(r.vendor || r.credits?'':(state.heavy?'<details><summary>Published token rates</summary>':'')+
      rateTable(r,state.heavy)+'<p class="fineprint">Standard text rates. '+limitations.join(' ')+'</p>'+(state.heavy?'</details>':''))+
    (rawFirst?'':raw)+scoreSummary(data,catalog,r,state)+'<p class="fineprint">'+
    (r.vendor?link(src.page,r.vendor+' API pricing'):link(src.sources[source],PLANS[r.plan].title+' pricing'))+
    (r.fee?' · '+providerLink(PLANS[r.plan].source):'')+
    (r.bench && !r.estimated && state.metric!=='runs'?' · '+link('https://livebench.ai/','LiveBench 2.0')+' · '+releaseDate(catalog.release.release):'')+'</p>';
}

export function methodology(data, catalog, state) {
  const release = catalog.release;
  const example = !state.heavy && catalog.all.filter(r=>state.plans.includes(r.group) && r.fee && r.allowance &&
    r.output>0 && r.cost>0 && r.score!=null && (state.only!=='1' || state.pins.includes(r.key))).sort(offerOrder)[0];
  const math = example?.multiplier ?
    '<div class="explainer"><strong>'+esc(example.name)+' · '+esc(PLANS[example.plan].title)+'</strong><p>'+cap(example)+' of usage ÷ '+compact(example.fee)+
    ' a month = '+mult(example.multiplier)+'. At full use, '+money(example.output*example.factor,true)+' per million output tokens becomes '+
    money(example.output*example.factor/example.multiplier,true)+'.</p></div>' : '';
  const scorePath=release.source;
  return '<h3>How to read the line</h3>'+
    '<p>Each dot is a model at a specific price. On the cost and score chart, move right to see the next score you can buy. A point makes the frontier if no other choice matches or beats every visible metric and improves at least one.</p>'+
    '<p>Lower costs and task times are better. Higher scores and token throughput are better. Identical points share a marker. The lowest fee breaks price ties. The line connects available choices, with no intermediate prices implied.</p>'+
    '<p>Nearby shows grey offers close to the line, including different prices for the same model. It measures the shortest distance to each segment in the chart’s scale. One step is a 1.25× price ratio on a log axis (20% on a linear axis), 15% speed or '+METRICS[state.metric].gap+' points on '+METRICS[state.metric].title+'. Combined distance must be within one step. In 3D we use the nearest frontier dot. All shows every comparable offer.</p>'+
    '<p>3D uses all three metrics at once. A model can earn a spot through speed even if another model scores higher for less. Follow the arrows toward better values. Select a highlight to trace one model to the axes. Return to a two-axis tab for an exact comparison.</p>'+
    '<p>Use Compare models or + in the price table to keep a model on screen. Rings show selected choices at their original prices. Only selected recalculates the frontier within your list. A missing score or speed never becomes a zero.</p>'+
    (state.heavy ? heavyMethod(state,catalog.usage) :
    '<h3>What a subscription buys</h3><p>Divide the model’s published monthly allowance by the plan fee to get its usage multiplier. Divide the metered price by that multiplier to estimate the effective unit price when you use the whole allowance on that model.</p>'+math+
    '<p>Xiaomi MiMo uses credits per token. Divide the monthly credits by the credits needed for one workload unit, then divide the monthly fee by that capacity. Its multiplier compares this effective rate with Xiaomi’s direct API for the same mix. We exclude plans whose quota cannot cover the requested volume.</p>'+
    '<p>Using half of one model’s allowance generally leaves half for the others. Command Code Max distinguishes standard and premium limits. Five-hour and weekly caps apply. Prices use standard monthly USD fees before tax and processing charges.</p>'+
    '<p>Best PAYG is the lowest matching metered rate from the model developer, OpenCode, Command Code or OpenKodo. It is the reference for savings, even when an API filter is off. Only the same provider’s reseller API can cover subscription overages.</p>')+
    '<p>Fixed rates only removes time-dependent routes before comparing prices, top-ups and API references. Vercel Token Pass bills DeepSeek at flat off-peak rates. Token Pass limits each five-hour window to 20% from first use. Plus has only a monthly cap. Both share the allowance across the team. Select “Restrict to Token Pass only” to prevent paid fallback.</p>'+
    '<p>Direct rates shows the model developer’s text prices in USD per million tokens. Each model uses the standard interactive tier for short prompts and the active rate window, including published temporary prices. The model panel lists other verified tiers. Cache writes, storage, batch pricing, priority service and region surcharges are outside the default estimate.</p>'+
    (state.heavy?'<p>Monthly membership prices apply. Team Pro is per seat.</p>':'<p>MOAT has a fee and metered usage. It joins the comparison when you enter a monthly workload. We use the monthly price in the plans table and show its separate annual offer in the details. Team Pro is per seat.</p>')+
    '<p>The default million tokens contain 750,000 uncached input and 250,000 output tokens. This is an example workload. Set your input share and the share of input served from cache in Pricing. The weighted price is the sum of each token fraction times its rate. A missing required rate excludes that route.</p>'+
    (state.heavy?'':'<p>My usage compares a fixed monthly volume. A subscription costs its full fee plus any excess at the same provider’s matching PAYG rate. It assumes top-ups are enabled and use is spread out. Unknown overage prices are left out. One coding task can take many prompts.</p>')+
    '<h3>Scores, costs and speed</h3>'+
    (data.runs?.source?'<p>'+link(data.runs.source,'Pi · App builds')+' uses 5 builds for each of 12 JavaScript frameworks, including failures. The score is the share passing tests. Cost per pass divides average cost by the observed pass fraction. Time includes tools. We price recorded input, cache reads and total output at each route’s standard rates. Cache hits, context tiers and available effort settings can differ across providers.</p>':'')+
    '<p>Choose one benchmark at a time. '+link('https://livebench.ai/','LiveBench 2.0')+' ('+releaseDate(release.release)+') tests code fixes with hidden tests. Overall uses LiveBench’s suite weights. '+link(METRICS.epoch.link,'Epoch AI’s Capabilities Index')+' estimates general capability across benchmarks.</p>'+
    '<p>Agent Arena Tasks compares published overall scores with median USD or output tokens per task. Each reasoning setting stays separate, including models without a plan listing. Tasks may differ across models. Medians cannot be added, divided to recover a token rate, or used as average allowance consumption. Nearby uses 0.025 score units here.</p>'+
    '<p>Agent Arena Plans approximates a repeated task at each setting’s median output plus the same assumed input and cache budget. Pricing lets you change both. Each count uses its matching rate; output includes any assumed reasoning. Missing required rates exclude that route. Actual monthly consumption depends on the full distribution. IPS does not measure the probability of success.</p>'+
    '<p>'+link(METRICS.agent.link,'Agent Arena Code')+' measures agent performance in coding sessions. '+link(METRICS.webdev.link,'WebDev Arena')+' and '+link(METRICS.text.link,'Text Arena')+' use human preferences for websites and text. Text ratings are style controlled. For these score-only views we use the highest named effort available. Tested settings may differ from your route.</p>'+
    '<h3>Games &amp; 3D</h3>'+
    '<p>GameDevBench measures first-attempt passes on 333 tasks in existing Godot games. GameCraft-Bench grades replayed runs of 140 new 2D Godot games. GRAIL-small uses the mean score on 12 Three.js games from Table 6A. This is a small sample.</p>'+
    '<p>GRAIL Graphics uses Table 2B. The graphics and physics test has nine tasks. WebGL 2 has five. We multiply completed-run means by 100. Timeouts are excluded, so higher scores can mask reliability issues. These are small samples.</p>'+
    '<p>Frontier3DBench weights Blender objects and scenes at 30% each and Unreal Engine worlds at 40%. Switch categories above the plot to see the reported scores separately. Studio3d combines geometry checks with an AI judge. Its mean reward and interval are multiplied by 100. Image to UI uses Arena votes on interfaces built from screenshots.</p>'+
    '<p>These are results for the tested agents and settings. Scores can depend on the tools and effort used. Cost and speed use the same workload and coding data as the other charts. Neither estimates a whole game build.</p>'+
    '<p>Each comparison uses native scores from one source. A small lead can fall inside the published uncertainty interval. The line uses point estimates. Unmatched versions and ambiguous scores stay unranked.</p>'+
    '<p>We divide LiveBench coding spend by attempts and scale by the mean input and output price ratios only if they agree within 0.5%. This assumes comparable cache discounts. The coding input, cache and reasoning split is unavailable, so these estimates cannot price token credits. Context tiers and cache writes can change bills. Task time measures inference only. Full allowance assumes all funds can be used. Heavy usage estimates the maximum even pace that fits every window, without a concurrency or latency limit.</p>'+
    '<p>Token views show average output tokens divided by average seconds. Pi measures elapsed time including tools. Other views use LiveBench coding inference as a separate throughput reference, even for independent ratings. It cannot predict how long other tasks take. Missing values stay in All prices and are omitted from the affected chart.</p>'+
    '<p>Prices follow each provider’s UTC schedule. Peak rates apply on weekdays from 01:00 to 04:00 and 06:00 to 10:00 for affected models. OpenKodo and the direct DeepSeek API use off-peak rates on Chinese public holidays. Xiaomi MiMo plans use 0.8× credits daily from 16:00 to midnight. Forced Peak and Off-peak compare each provider’s own windows. Free previews are excluded from the paid frontier.</p>'+
    '<h3>Sources &amp; freshness</h3><p>Checks run every six hours. New models can appear before comparable benchmark results. A failed check preserves the last verified source.</p><ul>'+
    '<li>'+link(data.opencode.sources[2],'OpenCode Go & Go Plus')+' · '+link(data.opencode.sources[0],'Go feed')+' · '+link(data.opencode.sources[1],'API feed')+'<br>'+when(data.opencode.checked)+'</li>'+
    '<li>'+link(data.command.sources[0],'GOAT eligibility')+' · '+link(data.command.sources[1],'Rates & calculator')+' · '+link(data.command.sources[2],'Limits')+'<br>'+when(data.command.checked)+'</li>'+
    '<li>'+link(data.commandPlans.sources[0],'Command Code Pro')+' · '+link(data.commandPlans.sources[1],'Max')+' · '+link(data.commandPlans.sources[2],'MOAT')+' · '+link(data.commandPlans.sources[3],'Team Pro')+'<br>'+when(data.commandPlans.checked)+'</li>'+
    '<li>'+link(data.openkodo.sources[1],'OpenKodo billing')+' · '+link(data.openkodo.sources[0],'Plan & wallet rates')+'<br>'+when(data.openkodo.checked)+'</li>'+
    '<li>'+link(data.mimo.sources[0],'Xiaomi MiMo credit plans')+'<br>'+when(data.mimo.checked)+'</li>'+
    '<li>'+link(data.nexus.sources[0],'Fireworks Nexus plans')+' ? '+link(data.nexus.sources[1],'Open models')+' ? '+link(data.nexus.sources[2],'Standard rates')+'<br>'+when(data.nexus.checked)+'</li>'+
    '<li>'+link(data.routerplus.sources[0],'RouterPlus Pass and prepaid rates')+'<br>'+when(data.routerplus.checked)+'</li>'+
    '<li>'+link(data.vercel.sources[0],'Vercel Token Pass pricing and limits')+'<br>'+when(data.vercel.checked)+'</li>'+
    directSources(data).map(([,s])=>'<li>'+link(s.page,s.vendor+' direct API')+'<br>'+when(s.checked)+'</li>').join('')+
    '<li>'+link(scorePath+'table.csv','LiveBench scores')+' · '+link(scorePath+'cost.csv','Task costs')+
    (Object.values(release.scores).some(r=>r.seconds)?' · '+link(scorePath+'llm_time.csv','Inference time'):'')+
    '<br>'+when(data.bench.checked)+'</li>'+
    (data.runs?.source?'<li>'+link(data.runs.source,'Pi builds · pinned release')+' · '+esc(data.runs.credit)+'<details><summary>License</summary><p>'+esc(data.runs.license)+'</p></details></li>':'')+
    Object.entries(METRICS).filter(([id,m])=>m.source===id && id!=='runs').map(([id,m])=>
      '<li>'+link(m.link,m.title)+' · '+link(data[id].source,'Results')+'<br>'+esc(data[id].credit)+
      (data[id].run?' · '+esc(data[id].run):'')+
      (data[id].published?' · published '+esc(data[id].published):'')+'<br>'+when(data[id].checked)+'</li>').join('')+'</ul>'+
    '<p>Scores adapted from '+link('https://livebench.ai/','LiveBench')+', the '+link('https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset','Arena Leaderboard Dataset')+' and '+link(METRICS.epoch.link,'Epoch AI, Epoch Capabilities Index')+' under '+link('https://creativecommons.org/licenses/by/4.0/','CC BY 4.0')+'. We match model names and calculate prices, speed and frontiers here. Providers have equal standing. Referral links, if present, are labeled and never affect prices, scores or sorting.</p>';
}
