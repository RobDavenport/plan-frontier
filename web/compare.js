import { PLANS, GROUPS, metricFor, formatMoney as money } from './model.js';
import { dot, icon, legend, routeGroup, escape as esc } from './ui.js';
import { whyMissing } from './details.js';

export const normalize=txt=>txt.toLowerCase().replace(/[^a-z0-9]/g,'');
const fee=n=>n ? '$'+n.toLocaleString('en-US',{minimumFractionDigits:Number.isInteger(n)?0:2})+'/mo' : '';
// Equal prominence for each provider. Membership is explicit, independent of
// price, chart position, and whether the publisher has a referral program.
export const quick={
  command:{label:'Command Code',narrow:'Command',groups:['goat','pro','max10','max20','moat','team']},
  nexus:{label:'Fireworks Nexus',narrow:'Nexus',groups:['npro','nmax','nultra','nteam']},
  opencode:{label:'OpenCode',groups:['go','plus']},
  openkodo:{label:'OpenKodo',groups:['klite','kpro']},
  routerplus:{label:'RouterPlus',groups:['rpass','rplus','rmax']},
  vercel:{label:'Vercel',groups:['vpass','vplus']},
  mimo:{label:'Xiaomi MiMo',narrow:'MiMo',groups:['mlite','mstandard','mpro','mmax']},
  direct:{label:'Direct API',groups:['direct']},
  api:{label:'Reseller API',narrow:'Resale API',groups:['api']}
};

export function planButtons() {
  return '<button class="plan" data-plan="all">'+icon('grid',14)+'All<span class="wide-label">plans</span></button>'+
    Object.entries(quick).map(([id,{label,narrow,groups}])=>'<button class="plan" data-plan="'+id+'" aria-label="'+label+
      '" title="'+groups.map(g=>PLANS[g]?.title || label).join(', ')+'">'+dot(id)+
      '<span class="wide-label">'+label+'</span><span class="narrow-label">'+(narrow || label)+'</span></button>').join('')+
    '<button class="plan more-plans" id="more-plans" aria-haspopup="dialog" data-open="plan-picker">'+
      '<span class="wide-label" id="more-label">Choose plans</span><span class="narrow-label" id="more-short">Plans</span>'+icon('down',14)+'</button>';
}

export function moreLabel(plans) {
  const partial=Object.values(quick).some(({groups})=>
    groups.some(g=>plans.includes(g)) && !groups.every(g=>plans.includes(g)));
  if (!partial) return 'Choose plans';
  return plans.length===1?PLANS[plans[0]].short:plans.length+' plans';
}

export function planList(fees, plans) {
  const providers=Object.values(quick).filter(q=>q.groups.length>1).map(q=>[q.label,q.groups]);
  const apis=Object.values(quick).filter(q=>q.groups.length===1).map(q=>q.groups[0]);
  return [...providers,['Pay as you go',apis]].map(([title,ids])=>'<fieldset><legend>'+title+'</legend>'+ids.map(id=>{
    const label=quick[id]?.label || PLANS[id].title.slice(title.length+1);
    return '<div class="choice"><label>'+
      '<input type="checkbox" value="'+id+'"'+(plans.includes(id)?' checked':'')+'>'+dot(id)+
      esc(label)+'<span class="spacer"></span><span class="muted">'+(fee(fees[id]) || 'Metered')+'</span></label>'+
      '<button class="plain" data-only-plan="'+id+'" aria-label="Only '+esc(PLANS[id]?.title||label)+'">Only</button></div>';
  }).join('')+'</fieldset>').join('');
}

export function modelPrice(model, state) {
  const {row,best,available}=model;
  if (!available) return 'Outside selected plans';
  if (!best) return row.free?'Free preview':(state.heavy&&row.usage?.unavailable)||whyMissing(row,state);
  return money(best.cost)+(state.quantity?'/mo':state.unit==='task'?'/task':'/1M');
}

const heavyBill=(model,state)=>state.heavy&&model.available&&model.best?.bill!=null?money(model.best.bill)+'/mo':'';

export function pinButton(r, pins) {
  const on=pins.includes(r.key);
  const label=(on?'Remove from comparison':'Compare')+' · '+r.name;
  return '<button class="pin-toggle" data-pin="'+esc(r.key)+'" aria-pressed="'+on+'" title="'+esc(label)+
    '" aria-label="'+esc(label)+'">'+icon(on?'check':'plus',14)+'</button>';
}

const shortScore=(row,state)=>row.score==null?'No score':metricFor(state).short+' · '+row.score.toFixed(row.reported||row.estimated?3:1);

export function modelList(catalog, state, query) {
  const term=normalize(query);
  const rows=[...catalog.compared.values()].filter(m=>normalize(m.row.name+' '+m.key).includes(term));
  const rank=m=>(!m.available?16:0)+(m.row.free?8:0)+(!m.best?4:0)+
    (term&&!normalize(m.row.name).startsWith(term)?2:0)+(m.row.score==null?1:0);
  rows.sort((a,b)=>rank(a)-rank(b)||a.row.name.localeCompare(b.row.name,undefined,{numeric:true}));
  return rows.map(model=>{
    const {key,row,available}=model;
    const selected=state.pins.includes(key);
    const bill=heavyBill(model,state);
    const score=shortScore(row,state);
    const plan=row.reported?'':available?legend({...row,alternatives:catalog.byKey.get(key).filter(r=>state.plans.includes(r.group))},true)+' · ':'';
    return '<button class="model-option" aria-pressed="'+selected+'" data-pick="'+esc(key)+'"'+
      (bill?' title="'+esc(row.name+' · '+modelPrice(model,state)+' · '+bill)+'"':'')+'>'+
      '<span class="tick">'+icon(selected?'check':'plus',15)+'</span>'+
      '<span class="model-option-name">'+esc(row.name)+'<small>'+esc((bill?bill+' · ':'')+plan+score)+'</small></span>'+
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
    const choice={...row,alternatives:catalog.byKey.get(key).filter(r=>state.plans.includes(r.group))};
    const title=row.reported?(row.tokens==null?'Unknown output':Math.round(row.tokens).toLocaleString('en-US')+' out/task'):legend(choice,true);
    const bill=heavyBill(model,state);
    const score=shortScore(row,state);
    const plan=available?dot(routeGroup(choice))+esc(title)+(row.estimated?' · '+Math.round(row.tokens).toLocaleString('en-US')+' out/task'+
      (row.capacity?' · ~'+Math.floor(row.capacity).toLocaleString('en-US')+' tasks/mo':''):''):'No matching plan';
    const bar=best&&max?'<span class="cost-bar" style="width:'+Math.max(.7,best.cost/max*100)+'%"></span>':'';
    return '<div class="compare-row '+routeGroup(choice)+'"><button data-inspect="'+esc(row.uid)+'" title="Compare routes for '+
      esc(row.name+(bill?' · '+modelPrice(model,state)+' · '+bill:''))+'">'+
      '<span class="pin-model">'+esc(row.name)+'</span><span class="pin-plan">'+plan+(free&&best?' · free option':'')+'</span>'+
      '<span class="pin-score">'+esc(score)+'</span><span class="bar-track">'+bar+'</span>'+
      '<b class="pin-cost">'+esc(modelPrice(model,state))+'</b></button>'+
      '<button class="icon" aria-label="Remove '+esc(row.name)+'" data-remove="'+esc(key)+'">'+icon('close',15)+'</button></div>';
  }).join('');
}
