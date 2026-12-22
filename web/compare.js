import { PLANS, GROUPS, METRICS, formatMoney as money } from './model.js';
import { dot, icon, legend, escape as esc } from './ui.js';
import { whyMissing } from './details.js';

export const quick=['go','plus','goat','kgo','api'];
export const normalize=txt=>txt.toLowerCase().replace(/[^a-z0-9]/g,'');
const planLabels={go:'OpenCode Go',plus:'Go Plus',goat:'Command Code GOAT',kgo:'OpenKodo Go',api:'Pay as you go'};
const narrow={go:'OC Go',plus:'Go Plus',goat:'GOAT',kgo:'Kodo Go',api:'PAYG'};
const fee=n=>n ? '$'+n.toLocaleString('en-US',{minimumFractionDigits:Number.isInteger(n)?0:2})+'/mo' : '';
const planGroups=[['OpenCode',['go','plus']],['Command Code',['goat','pro','max10','max20','moat','team']],
  ['OpenKodo',['klite','kgo','kpro']],['API rates',['api']]];

export function planButtons(fees) {
  return '<button class="plan" data-plan="all">'+icon('grid',14)+'All<span class="wide-label">plans</span></button>'+
    quick.map(g=>'<button class="plan" data-plan="'+g+'" aria-label="'+(PLANS[g]?.title||planLabels[g])+
      (fees[g]?', $'+fees[g]+' per month':'')+'">'+dot(g)+
      '<span class="wide-label">'+planLabels[g]+'</span><span class="narrow-label">'+narrow[g]+'</span>'+
      (fees[g]?'<span class="fee">'+fee(fees[g])+'</span>':'')+'</button>').join('')+
    '<button class="plan more-plans" id="more-plans" aria-haspopup="dialog" data-open="plan-picker">'+
      '<span id="more-label">More plans</span>'+icon('down',14)+'</button>';
}

export function moreLabel(plans) {
  const hidden=plans.filter(k=>!quick.includes(k));
  if(!hidden.length || plans.length===GROUPS.length) return 'More plans';
  if(hidden.length===1) return PLANS[hidden[0]].short;
  return '+'+hidden.length+' plans';
}

export function planList(fees, plans) {
  return planGroups.map(([title,ids])=>'<fieldset><legend>'+title+'</legend>'+ids.map(id=>{
    const label=id==='api'?'Pay as you go':PLANS[id].title.slice(title.length+1);
    return '<div class="choice"><label>'+
      '<input type="checkbox" value="'+id+'"'+(plans.includes(id)?' checked':'')+'>'+dot(id)+
      esc(label)+'<span class="spacer"></span><span class="muted">'+(fee(fees[id]) || 'Metered')+'</span></label>'+
      '<button class="plain" data-only-plan="'+id+'" aria-label="Only '+esc(PLANS[id]?.title||label)+'">Only</button></div>';
  }).join('')+'</fieldset>').join('');
}

export function modelPrice(model, state) {
  const {row,best,available}=model;
  if (!available) return 'Outside selected plans';
  if (!best) return row.free?'Free preview':whyMissing(row,state);
  return money(best.cost)+(state.quantity?'/mo':state.unit==='task'?'/task':'/1M');
}

export function pinButton(r, pins) {
  const on=pins.includes(r.key);
  const label=(on?'Remove from comparison':'Compare')+' · '+r.name;
  return '<button class="pin-toggle" data-pin="'+esc(r.key)+'" aria-pressed="'+on+'" title="'+esc(label)+
    '" aria-label="'+esc(label)+'">'+icon(on?'check':'plus',14)+'</button>';
}

export function modelList(catalog, state, query) {
  const term=normalize(query);
  const rows=[...catalog.compared.values()].filter(m=>normalize(m.row.name+' '+m.key).includes(term));
  const rank=m=>(!m.available?16:0)+(m.row.free?8:0)+(!m.best?4:0)+
    (term&&!normalize(m.row.name).startsWith(term)?2:0)+(m.row.score==null?1:0);
  rows.sort((a,b)=>rank(a)-rank(b)||a.row.name.localeCompare(b.row.name,undefined,{numeric:true}));
  return rows.map(model=>{
    const {key,row,available}=model;
    const selected=state.pins.includes(key);
    const score=row.score==null?'No score':METRICS[state.metric].short+' '+row.score.toFixed(1);
    const plan=available?PLANS[row.plan].short+' · ':'';
    return '<button class="model-option" aria-pressed="'+selected+'" data-pick="'+esc(key)+'">'+
      '<span class="tick">'+icon(selected?'check':'plus',15)+'</span>'+
      '<span class="model-option-name">'+esc(row.name)+'<small>'+esc(plan+score)+'</small></span>'+
      '<span class="model-option-price">'+esc(modelPrice(model,state))+'</span></button>';
  }).join('') || '<p class="zero">No matching model. Try another name.</p>';
}

export function pinTags(catalog, pins) {
  return pins.map(key=>'<button data-pick="'+esc(key)+'" aria-label="Remove '+esc(catalog.compared.get(key).row.name)+
    '">'+esc(catalog.compared.get(key).row.name)+icon('close',13)+'</button>').join('');
}

export function pinRows(catalog, state) {
  const models=state.pins.map(k=>catalog.compared.get(k));
  const max=Math.max(0,...models.map(m=>m.best?.cost || 0));
  return models.map(model=>{
    const {key,row,best,available,free}=model;
    const title=row.fee ? legend({...row,alternatives:catalog.byKey.get(key).filter(r=>state.plans.includes(r.group))}) : PLANS[row.plan].short;
    const score=row.score==null?'No score':METRICS[state.metric].short+' '+row.score.toFixed(1);
    const plan=available?dot(row.group)+esc(title):'No matching plan';
    const bar=best&&max?'<span class="cost-bar" style="width:'+Math.max(.7,best.cost/max*100)+'%"></span>':'';
    return '<div class="compare-row '+row.group+'"><button data-inspect="'+esc(row.uid)+'" title="Compare routes for '+esc(row.name)+'">'+
      '<span class="pin-model">'+esc(row.name)+'</span><span class="pin-plan">'+plan+(free&&best?' · free option':'')+'</span>'+
      '<span class="pin-score">'+esc(score)+'</span><span class="bar-track">'+bar+'</span>'+
      '<b class="pin-cost">'+esc(modelPrice(model,state))+'</b></button>'+
      '<button class="icon" aria-label="Remove '+esc(row.name)+'" data-remove="'+esc(key)+'">'+icon('close',15)+'</button></div>';
  }).join('');
}
