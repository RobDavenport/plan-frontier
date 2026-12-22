import { PLANS, GROUPS, AXES, UNITS, METRICS, metricFor, assessment, mixLabel, priceCatalog, selectOffers, liveBenchRecovery, isPeak, mimoOffPeak, formatMoney as money, formatMultiplier as mult, releaseDate } from './model.js';
import { icon, escape as esc, badge, legend, dot, routeGroup, planName } from './ui.js';
import { rawRow, rateColumns, officialRows } from './direct-rates.js';
import { benchmarkGuide, selectedPart } from './benchmarks.js';
import { createChart } from './chart.js';
import { defaultUsage, readUsage, writeUsage, billingCycle, coverage } from './usage.js';
import { planButtons, planList, moreLabel, pinButton, pinRows, pinTags, modelList, normalize, quick } from './compare.js';
import { priceDetail, quota, methodology, metricTitle, number, quantityLabel, whyMissing, when, sourceName } from './details.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const data = JSON.parse($('#snapshot').textContent);
const latest = data.bench.releases[0].release;
const providers=[data.opencode,data.command,data.commandPlans,data.openkodo,data.mimo];
const fees=Object.assign({},...providers.map(c=>c.fees));
const availableKeys=new Set(providers.flatMap(c=>c.offers.map(r=>r.key)));
const defaults = {metric:'coding', part:'', view:'value', unit:'mix', input:75, cached:0, filter:'near', period:'auto',
  plans:GROUPS, quantity:null, heavy:null, release:latest, pins:[], only:'0',table:'picks'};
const state = readHash();
const table = {sort:'cost', dir:1, limit:35};
const settings = $('#settings').elements;
const chart = createChart($('#plot'), showModel, changeView);
let catalog, selection, selected, toastTimer;
let lastHeavy=state.heavy;
const periodHint= $('#period-hint').textContent;

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const state = {...defaults};
  const valid = {metric:Object.keys(METRICS),view:Object.keys(AXES),unit:Object.keys(UNITS),
    filter:['front','near','all'],period:['auto','peak','off'],table:['picks','catalog','direct'],
    release:data.bench.releases.map(d=>d.release)};
  for (const [key,options] of Object.entries(valid)) {
    if (options.includes(h.get(key))) state[key]=h.get(key);
  }
  if (selectedPart(METRICS[state.metric],h.get('part'))) state.part=h.get('part');
  const plans=GROUPS.filter(k=>h.get('plans')?.split(',').includes(k));
  if (plans.length) state.plans=plans;
  state.pins=[...new Set((h.get('pins')||'').split(',').filter(k=>availableKeys.has(k)))];
  if (state.pins.length && h.get('only')==='1') state.only='1';
  const qty=Number(h.get('quantity'));
  if (qty>=.01 && qty<=1000000 && (state.unit!=='task' || Number.isInteger(qty))) state.quantity=qty;
  for (const [key,min,max] of [['input',1,99],['cached',0,100]]) {
    const value=Number(h.get(key));
    if (h.has(key) && Number.isInteger(value) && value>=min && value<=max) state[key]=value;
  }
  state.heavy=readUsage(h);
  if (state.heavy) {state.unit='mix';state.quantity=null;}
  return state;
}

function writeHash() {
  const params=new URLSearchParams();
  for (const k of Object.keys(defaults)) {
    if (k!=='heavy' && String(state[k])!==String(defaults[k])) params.set(k,state[k]);
  }
  if (state.heavy) writeUsage(params,state.heavy);
  const url=location.pathname+location.search+(params.size?'#'+params:'');
  try {history.replaceState(null,'',url);} catch { /* some local viewers restrict history */ }
}

function pressed(attribute, selected) {
  for (const b of $$('[data-'+attribute+']')) {
    b.setAttribute('aria-pressed',String(b.dataset[attribute]===selected));
  }
}
function toast(message) {
  $('#toast').textContent=message;
  $('#toast').hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('#toast').hidden=true,3000);
}
function handleTheme() {
  const dark=document.documentElement.dataset.theme==='dark';
  const label=dark?'Switch to light mode':'Switch to dark mode';
  $('#theme').innerHTML=icon(dark?'sun':'moon',18);
  $('#theme').setAttribute('aria-label',label);
  $('#theme').title=label;
}

function freshness() {
  const now=Date.now();
  const age=Math.max(0,Math.floor((now-Date.parse(data.checked))/60000));
  const label=age<1?'just now':age<60?age+'m ago':age<1440?Math.floor(age/60)+'h ago':Math.floor(age/1440)+'d ago';
  const stale = data.stale.length>0 || age>=1440;
  $('#freshness').innerHTML='<i class="status'+(stale?' warn':'')+'"></i>'+(stale?'Check sources':'Checked '+label);
  $('#freshness').title='Last refresh · '+when(data.checked);
  $('#notice').hidden=!stale;
  $('#notice').textContent=data.stale.length?'Using the last verified data for '+data.stale.map(n=>data[n]?.vendor||sourceName(n)).join(', ')+'. Check timestamps in How it works.':
    'This snapshot is over 24 hours old. Last checked '+when(data.checked)+'.';
}

function usageLoad() {
  const load={basis:settings.basis.value,start:settings.start.value};
  for (const key of ['spend','every','hours','days','at']) load[key]=Number(settings[key].value);
  return load;
}
function usageAmount(value,tokens) {
  const amount=value.toLocaleString('en-US',{maximumSignificantDigits:6});
  return tokens?amount+'M tokens':'$'+amount;
}
function usagePace(load) {
  return usageAmount(load.spend,load.basis==='tokens')+(load.every?' every '+load.every+'h':' per workday')+
    ' · '+load.hours+'h/day · '+load.days+' days/week';
}
function usageEstimate(load,cycle,name) {
  const days=cycle.workdays+' workdays · ';
  if (load.basis==='tokens') return days+usageAmount(cycle.amount,true)+'/mo for every model.';
  if (load.basis==='each') return days+usageAmount(cycle.amount,false)+'/mo before discounts · Token volume varies by model.';
  if (cycle.missing || !name) return days+'API reference unavailable.';
  const amount=cycle.volume!=null?usageAmount(cycle.volume,true):'Same token volume';
  return days+amount+' for all models based on '+usageAmount(cycle.amount,false)+'/mo at '+name+' API rates.';
}
function referenceModels(basis) {
  const group=$('#reference-models');
  group.replaceChildren();
  const models=new Map();
  for (const r of catalog.all) {
    if (!r.free && !r.fee && r.input>0 && r.output>0) models.set(r.key,r.name);
  }
  for (const [key,name] of [...models].sort((a,b)=>a[1].localeCompare(b[1]))) group.append(new Option(name,key));
  if (basis!=='each' && basis!=='tokens' && !models.has(basis)) {
    const option=new Option('API reference unavailable · '+basis,basis);
    option.dataset.missing='true';
    group.append(option);
  }
}
function showSettings(options) {
  settings.unit.value=options.unit;
  settings.input.value=options.input;
  settings.cached.value=options.cached;
  const load=options.heavy || (options!==defaults && lastHeavy) || defaultUsage();
  referenceModels(load.basis);
  for (const key of ['basis','spend','every','hours','days','at','start']) settings[key].value=load[key];
  settings.usage.value=options.heavy?'heavy':options.quantity?'monthly':'full';
  settings.amount.value=options.quantity??100;
  settings.period.value=options.period;
  settings.release.value=options.release;
  settingHelp(true);
}
function settingHelp(reset=false) {
  const monthly=settings.usage.value==='monthly';
  const heavy=settings.usage.value==='heavy';
  const form=$('#settings'), more=$('#price-more');
  if (reset===true || form.classList.contains('heavy')!==heavy) more.open=!heavy;
  form.classList.toggle('heavy',heavy);
  more.querySelector('summary').hidden=!heavy;
  $('#unit-choice').hidden=settings.unit.disabled=heavy;
  for (const id of ['heavy-fields','cycle-fields']) {
    const fields=$('#'+id);
    fields.hidden=fields.disabled=!heavy;
  }
  $('#usage-hint').hidden=heavy;
  settings.period.querySelector('[value=auto]').textContent=heavy?'Scheduled rates':'Current rates';
  $('#period-hint').textContent=heavy?'Scheduled rates apply peak and off-peak prices hour by hour.':periodHint;
  const tasks=!heavy && settings.unit.value==='task';
  const mix=heavy || settings.unit.value==='mix';
  const preview=$('#usage-preview');
  preview.hidden=!heavy;
  if (heavy) {
    const load=usageLoad();
    const option=settings.basis.selectedOptions[0];
    for (const b of $$('[data-spend]')) {
      const active=load.basis!=='tokens' && load.spend===Number(b.dataset.spend) && load.every===(load.spend===20?3:0);
      b.setAttribute('aria-pressed',String(active));
    }
    $('#spend-label').textContent=load.basis==='tokens'?'Million tokens':'API spend (USD)';
    const valid=['spend','hours','days','start'].every(key=>settings[key].validity.valid);
    preview.textContent=valid?usageEstimate(load,billingCycle(load,settings.period.value),
      option && !option.dataset.missing?option.textContent:null):'Enter a valid amount and schedule.';
  }
  $('#mix-controls').hidden=!mix;
  settings.input.disabled=settings.cached.disabled=!mix;
  if (mix && settings.input.validity.valid && settings.cached.validity.valid) {
    const input=settings.input.valueAsNumber, cached=settings.cached.valueAsNumber;
    $('#mix-hint').textContent=number(input*10000)+' input tokens ('+number(cached*input*100)+' cached) and '+
      number((100-input)*10000)+' output tokens per million.';
  } else $('#mix-hint').textContent='';
  $('#amount-row').hidden=!monthly;
  settings.amount.disabled=!monthly;
  settings.amount.min=tasks?1:.01;
  settings.amount.step=tasks?1:'any';
  $('#amount-units').textContent=quantityLabel({unit:settings.unit.value})+' per month';
  $('#usage-hint').textContent=monthly?
    'Compare monthly bills at the same volume. Extra usage is priced at the same provider’s API rate where available.':
    'Compare unit prices assuming you spend the full allowance on one model. A partially used subscription costs more per unit.';
}

function chooseTopic(topic) {
  pressed('topic',topic);
  for(const group of $$('[data-board-group]')) group.hidden=group.dataset.boardGroup!==topic;
  $('#more-3d').hidden=topic!=='games';
  $('#score-source').hidden=!!METRICS[state.metric].game!==(topic==='games');
}

function showBenchmarks() {
  chooseTopic(METRICS[state.metric].game?'games':'core');
  // Picking a benchmark on the speed-only chart opens cost vs. score.
  const axes=state.view==='fast'?AXES.value:selection.axes;
  const eligible=selection.rows.filter(r=>!r.free && (!r.fee || r.allowance || r.credits || (r.membership && (state.quantity || state.heavy))) &&
    ((!state.heavy && !axes.includes('cost')) || r.cost!=null) && (!axes.includes('speed') || r.speed!=null));
  const keys=[...new Set(eligible.map(r=>r.key))];
  for (const [id,metric] of Object.entries(METRICS)) {
    const models=keys.filter(key=>assessment(data,catalog.release,key,id)).length;
    const b=$('#benchmark-list [data-metric="'+id+'"]');
    b.querySelector('.coverage').textContent=models+(models===1?' model':' models');
    b.setAttribute('aria-pressed',String(state.metric===id));
    b.title=metric.title+' · '+models+' matching models';
  }
  $('#coverage').textContent='Counts reflect the selected plans and available results. '+
    (state.view==='fast'?'Choosing a benchmark opens Cost vs. score. ':'Scores stay on each source’s own scale. ')+
    (state.unit==='task' || axes.includes('speed') ? 'Task cost and speed require LiveBench data.':'');
  const metric=METRICS[state.metric];
  $('#score-source').innerHTML='<a target="_blank" rel="noopener" href="'+metric.link+'">View '+metric.title+' source</a>';
}

function openDialog(id,options=state) {
  const elem=$('#'+id);
  if (id==='pricing') showSettings(options);
  if (id==='benchmarks') showBenchmarks();
  if (id==='model-picker') {
    $('#find-model').value='';
    refreshPicker();
  }
  if (id==='plan-picker') {
    $('#plan-list').innerHTML=planList(fees,state.plans);
    planCount();
  }
  if (id==='method') $('#method-body').innerHTML=methodology(data,catalog,state);
  if (!elem.open) elem.showModal();
  elem.scrollTop=0;
}
function showModel(row, change=false) {
  selected=row;
  const body=$('#model-body');
  $('#model-title').textContent=row.name;
  const group=selection.points.find(p=>p.alternatives.some(r=>r.uid===row.uid));
  const tied=[...new Set((group?.alternatives || []).map(r=>r.key))]
    .filter(key=>key!==row.key).map(key=>group.alternatives.find(r=>r.key===key));
  body.innerHTML=priceDetail(data,catalog,row,state,tied);
  if(!change) openDialog('breakdown');
  else $('#breakdown').scrollTop=0;
}
function setExpanded(expand) {
  $('#graph').classList.toggle('expanded',expand);
  const label=expand?'Exit expanded chart':'Expand chart';
  $('#expand').setAttribute('aria-label',label);
  $('#expand').title=label;
  $('#expand').innerHTML=icon(expand?'shrink':'full',17);
  $('#expand').focus({preventScroll:true});
  for (const k of ['.masthead','.intro','#plans','#pinned','.meta','#choices','footer']) $(k).inert=expand;
}

function changeView(view) {
  state.view=view;
  update();
}
function drawPlans() {
  $('#plans').innerHTML=planButtons();
}
function selectPlan(plan) {
  const groups=quick[plan]?.groups || GROUPS;
  const active=groups.every(g=>state.plans.includes(g));
  if (plan==='all') state.plans=GROUPS;
  else if (state.plans.length===GROUPS.length) state.plans=GROUPS.filter(g=>groups.includes(g));
  else {
    const plans=GROUPS.filter(g=>groups.includes(g)?!active:state.plans.includes(g));
    state.plans=plans.length?plans:GROUPS;
  }
  update();
}

function checkedPlans() {
  return $$('#plan-list input:checked').map(el=>el.value);
}
function planCount() {
  const count=checkedPlans().length;
  $('#apply-plans').disabled=!count;
  $('#plan-count').textContent=count+' selected';
}
function refreshPicker() {
  $('#model-list').innerHTML=modelList(catalog,state,$('#find-model').value);
  $('#model-list').scrollTop=0;
  $('#pin-tags').innerHTML=pinTags(catalog,state.pins);
  $('#picker-count').textContent=state.pins.length+' selected';
}
function togglePin(key) {
  state.pins=state.pins.includes(key)?state.pins.filter(k=>k!==key):[...state.pins,key];
  if (!state.pins.length) state.only='0';
  update();
}
function renderPins() {
  $('#pinned').hidden=!state.pins.length;
  $('#only-pinned').checked=state.only==='1';
  $('#pin-count').textContent=state.pins.length;
  $('#pin-rows').innerHTML=pinRows(catalog,state);
  const keys=new Set(selection.visible.flatMap(p=>p.alternatives.map(a=>a.key)));
  const missing=state.pins.filter(k=>!keys.has(k));
  const note=$('#pin-note');
  note.hidden=!missing.length;
  if (missing.length) {
    const model=catalog.compared.get(missing[0]);
    const {row}=model;
    const reason=!model.available?'is outside the selected plans':
      selection.axes.includes('score') && row.score==null?'has no '+metricFor(state).title+' score':
      selection.axes.includes('speed') && row.speed==null?'has no matching speed data':
      'has no comparable paid price for this workload';
    note.textContent=missing.length===1?row.name+' '+reason+' and stays off the chart.':
      missing.length+' models are missing a price or measurement for this view. Available prices are shown above.';
  }
  for (const b of $$('[data-filter]')) b.disabled=state.only==='1';
}

function recoveryMessage(recovery) {
  const speed=state.view!=='value';
  const issue=recovery.models || state.view==='ability'?'No speed data for the scored models':
    speed?'No matching task prices and speed':'No matching task prices';
  const label=speed?' timed model':' priced model';
  const cost=recovery.models?'Cost vs. score · '+recovery.models+(recovery.models===1?' model':' models'):'Change pricing';
  return '<b>'+issue+'</b><span>LiveBench · '+releaseDate(catalog.release.release)+'</span>'+
    '<button class="button" id="reset-empty">'+cost+'</button>'+
    (recovery.release?'<button class="inline" id="other-timing">Use '+releaseDate(recovery.release)+' data · '+
      recovery.matches+label+(recovery.matches===1?'':'s')+'</button>':'');
}

function update(preserve=false) {
  if (state.heavy) lastHeavy=state.heavy;
  catalog=priceCatalog(data,state);
  selection=selectOffers(catalog,state);
  renderPins();
  pressed('metric',state.metric);
  pressed('view',state.view);
  pressed('filter',state.filter);
  const all=state.plans.length===GROUPS.length;
  const chosen=moreLabel(state.plans);
  $('#more-label').textContent=chosen;
  $('#more-short').textContent=chosen==='Choose plans'?'Plans':state.plans.length===1?'1 plan':chosen;
  $('#more-plans').setAttribute('aria-pressed',String(chosen!=='Choose plans'));
  $('#more-plans').setAttribute('aria-label','Choose plans, '+state.plans.length+' selected');
  for (const b of $$('[data-plan]')) {
    const groups=quick[b.dataset.plan]?.groups || GROUPS;
    const n=groups.filter(id=>state.plans.includes(id)).length;
    b.setAttribute('aria-pressed',all ? String(b.dataset.plan==='all') :
      b.dataset.plan==='all' || !n ? 'false' : n===groups.length?'true':'mixed');
  }
  const metric=METRICS[state.metric];
  $('#benchmark-label').textContent=metric.title;
  $('#benchmark-button').setAttribute('aria-label','Choose benchmark, '+metric.title);
  $('#price-label').textContent=state.heavy?'Heavy usage':state.quantity?'My usage':'Pricing';
  $('#usage-shortcut').textContent=state.heavy?'Full allowance':lastHeavy?'Heavy usage':'Try heavy usage';
  $('#usage-note').hidden=!state.heavy;
  $('#usage-note').textContent=state.heavy?usageEstimate(state.heavy,catalog.usage,catalog.usage.name):'';
  $('#subtitle').textContent=state.heavy?usagePace(state.heavy)+' · '+
    (state.heavy.basis==='each'?'API spend per model':state.heavy.basis==='tokens'?'Same tokens for all models':
      catalog.usage.missing?'API reference unavailable':(catalog.usage.name || state.heavy.basis)+' API spend'):state.quantity ?
    'Estimated monthly bill for '+number(state.quantity)+' '+quantityLabel(state)+'.' :
    'Prices assume full plan usage.';
  const n=selection.frontier.length;
  const distinct=new Set(selection.points.flatMap(p=>p.alternatives.map(r=>r.key))).size;
  $('#count').innerHTML=icon('chart')+n+' on frontier';
  const nearby=selection.visible.filter(p=>!p.front && !p.pinned).length;
  const extra=state.only==='1'?distinct+' plotted':state.filter==='near'?nearby+' nearby':
    state.filter==='all'?selection.points.length+' points':distinct+' models';
  $('#details-link').innerHTML=esc(extra)+icon('info',14);
  $('#gesture').textContent=state.view==='space'?'Drag to rotate · Shift-drag to pan':'Select a model for pricing · Scroll to zoom';
  const hasMiMo=selection.rows.some(r=>r.credits);
  const otherWindows=selection.rows.some(r=>r.peak || r.peakOnly!=null);
  const time=state.period!=='auto'?(catalog.peak?'Peak':'Off-peak')+' rates':
    state.heavy?'Scheduled rates':hasMiMo && otherWindows && catalog.night===catalog.peak?'Current rates':
    hasMiMo && !otherWindows?(catalog.night?'Off-peak now':'Standard now'):(catalog.peak?'Peak now':'Off-peak now');
  $('#rate-info').innerHTML=icon('filter',14)+' '+esc(state.heavy?'Heavy usage':state.quantity?number(state.quantity)+' '+quantityLabel(state)+'/mo':'Full allowance')+
    (state.unit==='mix'?' · '+mixLabel(state):'')+
    ' · '+time;
  const series=data[metric.source];
  const guide=$('#benchmark-guide');
  guide.innerHTML=benchmarkGuide(metric,state,series,releaseDate(catalog.release.release));
  guide.hidden=!guide.innerHTML;
  const date=series.run ? new Date(series.run+'-01T00:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'}) : metric.source==='bench'?releaseDate(catalog.release.release):
    (series.published?'':'checked ')+releaseDate((series.published || series.checked.slice(0,10)).replaceAll('-',''));
  $('#release-info').innerHTML=(metric.source==='bench'?'LiveBench 2.0':metric.title)+' · '+date+icon('down',13);
  const empty=$('#empty');
  if (!selection.visible.length) {
    const recovery=liveBenchRecovery(data,catalog,state);
    const noTime=state.view!=='value' && !selection.rows.some(r=>r.speed);
    const membership=state.plans.length===1 && state.plans[0]==='moat' && !state.quantity && !state.heavy;
    const paid=selection.rows.filter(r=>!r.free);
    const over=state.heavy?paid.length && paid.every(r=>r.usage?.unavailable==='Over quota'):
      selection.rows.length && selection.rows.every(r=>r.credits && r.capacity && state.quantity>r.capacity);
    const unavailable=state.heavy && (catalog.usage.missing || (paid.length && paid.every(r=>r.usage?.unavailable)));
    empty.innerHTML=state.heavy && catalog.usage.missing?'<b>API reference unavailable</b><span>Choose another reference or enter a token volume.</span>'+
       '<button class="button" id="reset-empty">Adjust usage</button>':
       over?'<b>Monthly quota exceeded</b><span>These plans stop when their credits run out. Try a lower volume or include API prices.</span>'+
       '<button class="button" id="reset-empty">Adjust usage</button>':
       unavailable?'<b>No price for this workload</b><span>Try a lower volume or include other plans.</span>'+
       '<button class="button" id="reset-empty">Adjust usage</button>':
       membership?'<b>MOAT has a fixed fee plus usage</b><span>Set a monthly volume to include the membership in your bill.</span>'+
       '<button class="button" id="reset-empty">Set monthly usage</button>':
       recovery?recoveryMessage(recovery):
       '<b>'+(noTime?'No speed data for this selection':'No comparable results')+'</b><span>'+
       (noTime?'This release or plan has no matching timing results.':'Try a different unit, plan or benchmark release.')+
       '</span><button class="button" id="reset-empty">Show default comparison</button>';
    if ($('#other-timing')) $('#other-timing').onclick=()=>{state.release=recovery.release;update();};
    $('#reset-empty').onclick=()=>{
      if (unavailable || (state.heavy && over)) openDialog('pricing');
      else if (membership || over) {openDialog('pricing');settings.usage.value='monthly';settingHelp();settings.amount.focus();}
      else if (recovery?.models) changeView('value');
      else if (recovery) openDialog('pricing');
      else if (state.pins.length) {state.only='0';state.view='value';state.plans=GROUPS;state.unit='mix';update();}
      else {Object.assign(state,defaults);update();}
    };
  }
  chart.update(selection,{...state},preserve);
  table.limit=35;
  renderTable();
  writeHash();
}

function columns(picks) {
  if (state.heavy) return [
    ['name','Model'], ['plan',picks?'Best route':'Route'], ['share','Covered'], ['metered','PAYG/mo'],
    ['bill','Bill/mo'], ['cost','Cost / 1M'], ['speed','Tok/s'], ['score',metricTitle(state)]
  ];
  const price=state.quantity?'Bill / mo':state.unit==='task'?'Cost / task':'Cost / 1M';
  return [
    ['name','Model'], ['plan',picks?'Best route':'Route'], ['capacity','Allowance'],
    ['multiplier','Multiplier'], ...(picks ? [['apiCost','Best PAYG']] :
      [['netInput','Input / 1M'],['netOutput','Output / 1M']]),
    ['cost',price], ...(picks ? [['speed','Tok/s']] : []), ['score',metricTitle(state)]
  ];
}

function metered(r) {
  return r.usage?.metered ?? r.usage?.overflow ?? null;
}
function tableRow(r,picks,index) {
  const cost=r.free?'Free':money(r.cost);
  const save=picks && r.fee && r.saving > .001?' <small class="discount">'+number(r.saving*100)+'% less</small>':'';
  const rate=state.heavy?coverage(r.share):r.fee && !r.free?mult(r.multiplier):'—';
  const tag = picks ? legend(r) : planName(r);
  const name = esc(r.name);
  const ties=picks ? new Set(r.alternatives.map(p=>p.key)).size-1 : 0;
  const subline = !r.cost && !r.free ? '<small>'+esc(r.usage?.unavailable || whyMissing(r,state))+'</small>':
    ties ? '<small>+'+ties+' tied model'+(ties>1?'s':'')+'</small>' : '';
  return '<tr data-row="'+index+'">'+
    '<td data-col="name"><span class="model-cell">'+pinButton(r,state.pins)+'<button class="model-name" aria-label="Compare '+name+' on '+esc(tag)+'">'+name+'</button></span>'+
    '<span class="mobile-plan">'+dot(routeGroup(r))+esc(tag)+(state.heavy?(r.share!=null?' · '+esc(rate)+' covered':''):r.fee && r.multiplier && !r.free?' · '+rate:'')+'</span>'+subline+'</td>'+
    '<td data-col="plan">'+badge(r,true)+'</td>'+
    (state.heavy?'<td data-col="share">'+esc(rate)+'</td>'+
      '<td data-col="metered">'+money(metered(r))+'</td><td data-col="bill">'+money(r.bill)+'</td>':
    '<td data-col="capacity">'+quota(r)+(r.credits || r.allowance?'/mo':'')+'</td>'+
    '<td data-col="multiplier"><span class="'+(r.multiplier>1?'mult':'muted')+'">'+rate+'</span></td>'+
    (picks ? '<td class="muted" data-col="apiCost">'+money(r.apiCost)+'</td>' :
      '<td data-col="netInput">'+money(r.netInput)+'</td><td data-col="netOutput">'+money(r.netOutput)+'</td>'))+
    '<td data-col="cost" class="rate"><strong>'+cost+'</strong>'+save+'</td>'+
    (picks || state.heavy ? '<td data-col="speed" class="muted">'+(r.speed?Math.round(r.speed):'—')+'</td>' : '')+
    '<td data-col="score"><strong>'+(r.score==null?'—':r.score.toFixed(1))+'</strong></td>'+
    '<td>'+icon('chevron',15)+'</td></tr>';
}

function renderTable() {
  const search=normalize($('#search').value);
  const picks=state.table==='picks'&&!search, direct=state.table==='direct';
  pressed('table',direct?'direct':picks?'picks':'catalog');
  $('#prices').classList.toggle('heavy',!!state.heavy&&!direct);
  $('#prices').classList.toggle('listing',!state.heavy&&!picks&&!direct);
  $('#prices').classList.toggle('raw-api',direct);
  $('#catalog-note').hidden=!!state.heavy||picks||direct;
  $('#direct-note').hidden=!direct;
  $('#npicks').textContent=selection.frontier.length;
  const match=r=>normalize(r.name+' '+r.id+' '+PLANS[r.plan].title+' '+(r.vendor||'')).includes(search);
  const catalogRows=selection.rows.filter(match);
  const official=officialRows(catalog,selection).filter(r=>normalize(r.name+' '+(r.vendor||'Unknown')+' '+(r.directId||'')).includes(search));
  $('#nrates').textContent=catalogRows.length;
  $('#nraw').textContent=official.filter(r=>r.vendor).length;
  const cols=direct?rateColumns:columns(picks);
  if (direct && !cols.some(([key])=>key===table.sort)) {table.sort='name';table.dir=1;}
  if (!cols.some(([key])=>key===table.sort)) {
    table.sort='cost';
    table.dir=1;
  }
  $('#prices thead').innerHTML='<tr>'+cols.map(([key,title])=>{
    const active=table.sort===key;
    const direction=table.dir>0?'ascending':'descending';
    return '<th scope="col" data-col="'+key+'"'+(active?' aria-sort="'+direction+'"':'')+'><button data-sort="'+key+'">'+
      title+(active?icon(table.dir>0?'up':'down',13):'')+'</button></th>';
  }).join('')+'<th aria-label="Open details"></th></tr>';
  const value = r => direct && !r.vendor && table.sort!=='name' ? null :
    !direct && table.sort==='metered'?metered(r):
    table.sort==='plan'?planName(r):table.sort==='capacity'?(r.credits || r.allowance):r[table.sort];
  table.rows = (direct?official:picks?[...selection.frontier]:catalogRows).sort((a,b)=>{
    // The allowance column uses two currencies. Keep credit plans together.
    if(table.sort==='capacity' && !!a.credits!==!!b.credits) return a.credits?1:-1;
    // Unknown rates remain searchable at the end, in both sort directions.
    if(direct && !!a.vendor!==!!b.vendor) return a.vendor?-1:1;
    const x=value(a), y=value(b);
    if (x==null || y==null) return (x==null)-(y==null) || a.name.localeCompare(b.name);
    return table.dir*(typeof x==='string'?x.localeCompare(y):x-y) || a.name.localeCompare(b.name);
  });
  $('#prices tbody').innerHTML=table.rows.slice(0,table.limit).map((r,i)=>direct?
    rawRow(data,r,i,pinButton(r,state.pins)):tableRow(r,picks,i)).join('');
  $('#more').hidden=table.rows.length<=table.limit;
  $('#more').textContent='Show '+Math.min(50,Math.max(0,table.rows.length-table.limit))+' more';
  $('#noresults').hidden=!!table.rows.length;
  $('#noresults').innerHTML='<b>'+(search?'No matches in the selected plans':'No frontier picks for these filters')+'</b>'+
    '<button class="button" id="all-offers">Browse all offers</button>';
  $('#all-offers').onclick=()=>{state.table='catalog';$('#search').value='';selectPlan('all');};
}

function bindUi() {
  $('#plan-list').onchange=planCount;
  $('#plan-list').onclick=e=>{
    const only=e.target.closest('[data-only-plan]');
    if (only) {state.plans=[only.dataset.onlyPlan];$('#plan-picker').close();update();}
  };
  for (const action of ['all','none']) $('#select-'+action).onclick=()=>{
    for(const input of $$('#plan-list input')) input.checked=action==='all';
    planCount();
  };
  $('#apply-plans').onclick=()=>{const plans=checkedPlans();state.plans=GROUPS.filter(g=>plans.includes(g));$('#plan-picker').close();update();};
  $('#find-model').oninput=refreshPicker;
  $('#find-model').onkeydown=e=>{
    if (e.key==='Enter' || e.key==='ArrowDown') {
      e.preventDefault();
      const first=$('#model-list [data-pick]');
      if (e.key==='Enter') first?.click();
      else first?.focus();
    }
  };
  const pick=e=>{
    const control=e.target.closest('[data-pick]');
    if(!control)return;
    togglePin(control.dataset.pick);
    $('#find-model').value='';
    refreshPicker();
    $('#find-model').focus({preventScroll:true});
  };
  $('#model-list').onclick=pick;
  $('#pin-tags').onclick=pick;
  $('#finish-picks').onclick=()=>$('#model-picker').close();
  $('#only-pinned').onchange=e=>{state.only=e.target.checked?'1':'0';update();};
  $('#clear-pins').onclick=()=>{state.pins=[];state.only='0';update();};
  $('#pin-rows').onclick=e=>{
    const remove=e.target.closest('[data-remove]'), info=e.target.closest('[data-inspect]');
    if(remove) togglePin(remove.dataset.remove);
    if(info) showModel(catalog.all.find(r=>r.uid===info.dataset.inspect));
  };
  $('.skip').onclick=e=>{e.preventDefault();$('#choices').focus();};
  const headings={coding:'Coding',overall:'General',gamedev:'Game development',frontier3d:'3D &amp; visual design'};
  $('#benchmark-list').innerHTML=['core','games'].map(topic=>
    '<div data-board-group="'+topic+'">'+
    Object.entries(METRICS).filter(([,m])=>!!m.game===(topic==='games')).map(([id,metric])=>
      (headings[id]?'<h3>'+headings[id]+'</h3>':'')+
      '<button class="bench-option" data-metric="'+id+'"><span class="tick">'+icon('check',16)+'</span>'+
      '<span class="bench-name">'+metric.title+'</span><span class="coverage"></span>'+
      '<span class="bench-desc">'+metric.description+'</span></button>').join('')+'</div>').join('');
  for(const b of $$('[data-topic]')) b.onclick=()=>chooseTopic(b.dataset.topic);
  $('#benchmark-guide').onclick=e=>{
    const b=e.target.closest('[data-part]');
    if(!b) return;
    state.part=b.dataset.part;
    update();
    if(!e.detail) $('#benchmark-guide [aria-pressed=true]').focus({preventScroll:true});
  };
  for (const node of $$('[data-icon]')) node.innerHTML=icon(node.dataset.icon,node.classList.contains('icon')?18:16);
  $('#theme').onclick=()=>{
    const mode=document.documentElement.dataset.theme==='dark'?'light':'dark';
    document.documentElement.dataset.theme=mode;
    try {localStorage.setItem('pf-theme',mode);} catch {}
    handleTheme();
  };
  $('#home').onclick=e=>{
    e.preventDefault(); Object.assign(state,defaults);
    state.table='picks';table.sort='cost';table.dir=1;$('#search').value='';update();
  };
  $('#plans').onclick=e=>{
    const button=e.target.closest('[data-plan]');
    if (button) selectPlan(button.dataset.plan);
  };
  for (const b of $$('[data-open]')) b.onclick=()=>openDialog(b.dataset.open);
  for (const b of $$('[data-view]')) b.onclick=()=>changeView(b.dataset.view);
  for (const b of $$('[data-filter]')) b.onclick=()=>{state.filter=b.dataset.filter;update();};
  for (const b of $$('[data-metric]')) b.onclick=()=>{
    if(state.metric!==b.dataset.metric) state.part='';
    state.metric=b.dataset.metric;
    if(state.view==='fast') state.view='value';
    $('#benchmarks').close();
    update();
  };
  for (const b of $$('[data-table]')) b.onclick=()=>{
    table.limit=35;state.table=b.dataset.table;$('#search').value='';
    table.sort=state.table==='direct'?'name':'cost';table.dir=1;renderTable();writeHash();
  };
  $('#expand').onclick=()=>setExpanded(!$('#graph').classList.contains('expanded'));
  for (const dialog of $$('dialog')) {
    dialog.querySelector('.close').onclick=()=>dialog.close();
    dialog.addEventListener('click',e=>{
      const rect=dialog.getBoundingClientRect();
      if(e.target===dialog&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)) dialog.close();
    });
  }
  settings.release.innerHTML=data.bench.releases.map((r,i)=>'<option value="'+r.release+'">'+releaseDate(r.release)+(i?'':' · Latest')+'</option>').join('');
  settings.every.add(new Option('Per workday','0'));
  for (let h=0;h<24;h++) {
    settings.every.add(new Option('Every '+(h+1)+'h',String(h+1)));
    settings.at.add(new Option(String(h).padStart(2,'0')+':00',String(h)));
  }
  for (const b of $$('[data-spend]')) b.onclick=()=>{
    settings.spend.value=b.dataset.spend;
    settings.every.value=b.dataset.spend==='20'?'3':'0';
    if (settings.basis.value==='tokens') settings.basis.value='each';
    settingHelp();
  };
  $('#usage-shortcut').onclick=()=>{
    if (state.heavy) {
      state.heavy=null;
      update();
    } else if (lastHeavy) {
      Object.assign(state,{heavy:lastHeavy,unit:'mix',quantity:null});
      update();
    } else openDialog('pricing',{...state,heavy:defaultUsage()});
  };
  $('#price-more').addEventListener('invalid',()=>{$('#price-more').open=true;},true);
  $('#settings').oninput=settingHelp;
  $('#settings').onchange=settingHelp;
  $('#settings').onsubmit=e=>{
    e.preventDefault();
    const heavy=settings.usage.value==='heavy'?usageLoad():null;
    Object.assign(state,{heavy,period:settings.period.value,unit:heavy?'mix':settings.unit.value,
      input:settings.input.valueAsNumber || defaults.input,cached:settings.cached.valueAsNumber || 0,
      quantity:settings.usage.value==='monthly'?settings.amount.valueAsNumber:null,
      release:settings.release.value});
    $('#pricing').close();
    update();
  };
  $('#defaults').onclick=()=>showSettings(defaults);
  $('#model-body').onclick=e=>{
    const route=e.target.closest('[data-route]'), release=e.target.closest('[data-release]');
    const alternative=e.target.closest('[data-assessment]');
    if (alternative) {
      if(state.metric!==alternative.dataset.assessment) state.part='';
      state.metric=alternative.dataset.assessment;
      if (state.view==='fast') state.view='value';
      $('#breakdown').close();
      update();
    }
    if (route) {
      const row=catalog.all.find(p=>p.uid===route.dataset.route);
      showModel(row,true);
      if(e.detail===0) $('#model-body .current .route').focus({preventScroll:true});
    }
    if (release) {
      if (METRICS[state.metric].source!=='bench') state.metric='coding';
      state.part='';
      state.release=release.dataset.release;
      state.view='value';
      const id=selected.uid;
      update();
      showModel(catalog.all.find(p=>p.uid===id),true);
    }
  };
  $('#prices').onclick=e=>{
    if (e.target.closest('a')) return;
    const pin=e.target.closest('[data-pin]');
    if (pin) {
      const key=pin.dataset.pin;
      togglePin(key);
      toast(state.pins.includes(key)?'Added to comparison above the chart':'Removed from comparison');
      if (!e.detail) $('#prices [data-pin="'+key+'"]')?.focus({preventScroll:true});
      return;
    }
    const head=e.target.closest('[data-sort]'), row=e.target.closest('[data-row]');
    if (head) {
      const key=head.dataset.sort;
      table.dir=table.sort===key?-table.dir:['score','speed','capacity','multiplier','share'].includes(key)?-1:1;
      table.sort=key;
      renderTable();
      if(e.detail===0) $('#prices [aria-sort] button').focus({preventScroll:true});
    }
    if (row) showModel(table.rows[+row.dataset.row]);
  };
  $('#prices').onpointerover=e=>{
    const row=e.target.closest('[data-row]');
    if (row) chart.highlight(table.rows[+row.dataset.row].uid);
  };
  $('#prices').onpointerleave=()=>chart.highlight();
  $('#search').oninput=()=>{table.limit=35;renderTable();};
  $('#more').onclick=()=>{table.limit+=50;renderTable();};
  document.addEventListener('keydown',e=>{
    if ($('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key==='Escape'&&$('#graph').classList.contains('expanded')) setExpanded(false);
    if (e.key==='/' && document.activeElement!==$('#search') && !$('#graph').classList.contains('expanded')) {
      e.preventDefault();openDialog('model-picker');
    }
  });
  $('#download').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    a.download='plan-frontier-'+data.checked.slice(0,10)+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $('#share').onclick=async()=>{
    const url=location.protocol==='file:'?'https://robdavenport.github.io/plan-frontier/'+location.hash:location.href;
    try { await navigator.clipboard.writeText(url);toast('View link copied'); }
    catch { window.prompt('Copy this view link',url); }
  };
  window.addEventListener('hashchange',()=>{Object.assign(state,readHash());update();});
}

function checkClock() {
  freshness();
  if((state.period==='auto' && (isPeak()!==catalog.peak || mimoOffPeak()!==catalog.night)) || Date.now()>=catalog.nextChange) {
    update();
    if ($('#breakdown').open) showModel(catalog.all.find(r=>r.uid===selected.uid),true);
  }
}

drawPlans();
bindUi();
handleTheme();
freshness();
update();
if (state.table==='direct') $('#choices').scrollIntoView();
setInterval(checkClock,60000);
document.addEventListener('visibilitychange',()=>{if (!document.hidden) checkClock();});
