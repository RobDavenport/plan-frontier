import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adjustedTask, measuredRuns } from '../web/workload.js';
import { GROUPS, priceCatalog, selectOffers } from '../web/model.js';
import { defaultUsage, meter } from '../web/usage.js';

const source={benchmark:'Fixture',release:'1',harness:'CLI v2'};
const attempt={id:'a',passed:true,seconds:25,input:100000,cache:200000,reasoning:50000,output:50000};
const low={model:'m',effort:'low',attempts:[attempt,{...attempt,id:'b',passed:false,seconds:15}]};
const high={model:'m',effort:'high',attempts:low.attempts.map(a=>({...a,passed:true,reasoning:150000,seconds:40}))};
const runs=measuredRuns({...source,runs:[low,high]});
const api={name:'M',plan:'oc',key:'m',id:'m',input:2,cache:1,output:6};
const data={runs,bench:{releases:[{release:'other',scores:{m:{coding:99,task:900}}}]},
  opencode:{fees:{go:10},windows:[.05,.3],offers:[api,{...api,plan:'go',allowance:100,peak:2}]}};
const state={unit:'task',period:'off',metric:'runs',plans:GROUPS,view:'value',filter:'all'};

test('Arena reports native medians, independent of plan prices and missing costs',()=>{
  const settings={...state,metric:'arenaTasks',plans:['go'],quantity:50};
  const catalog=priceCatalog({...data,arenaTasks:{scores:{
    a:{model:'M (Low)',score:-.1,task:.1,tokens:500},
    b:{model:'M (High)',score:.1,task:.2,tokens:1000},
    c:{model:'N',score:.2,tokens:900}
  }}},settings);
  assert.deepEqual(selectOffers(catalog,settings).frontier.map(p=>p.cost),[.1,.2]);
  assert.deepEqual(selectOffers(catalog,{...settings,view:'volume'}).frontier.map(p=>p.key),['a','c']);
  assert.equal(catalog.all[2].cost,null);
  assert.ok(catalog.all.every(p=>p.capacity==null && p.perSuccess==null && p.speed==null));
});

const arenaData={...data,arenaTasks:{scores:{
  low:{modelKey:'m',model:'M (Low)',score:-.1,task:999,tokens:100000},
  high:{modelKey:'m',model:'M (High)',score:.1,tokens:200000},
  unknown:{modelKey:'other',model:'Other',score:.7,tokens:500},
  incomplete:{modelKey:'m',model:'M',score:.2,task:1}
}}};
const arenaState={...state,metric:'arenaPlans'};
test('Arena reprices each effort from output and explicit assumptions independently of reported spend',()=>{
  const c=priceCatalog(arenaData,arenaState);
  assert.deepEqual([...c.byKey.keys()],['low','high']);
  const [low,high,plan]=c.all;
  assert.deepEqual([low.rate,high.rate,plan.capacity],[.75,1.35,100/.75]);
  assert.equal(plan.speed,null);
  assert.equal(plan.perSuccess,undefined);
  assert.equal(selectOffers(c,arenaState).frontier.length,2);
  assert.equal(adjustedTask({...api,cache:null},low.bench),null);
  assert.equal(priceCatalog(arenaData,{...arenaState,arenaInput:0}).all[0].rate,.6);
  assert.equal(priceCatalog(arenaData,{...arenaState,arenaCached:100}).all[0].rate,.7);
  assert.throws(()=>priceCatalog(arenaData,{...arenaState,arenaCached:101}));
});

test('Arena estimates use the scheduled cap and matching API rate for extra attempts',()=>{
  const heavy={...defaultUsage(),basis:'tasks',start:'2026-02-02',hours:5,days:1,every:0,spend:10};
  const settings={...arenaState,heavy,arenaInput:200000,arenaCached:0,period:'peak'};
  const plan=priceCatalog(arenaData,settings).all[2];
  assert.deepEqual([plan.capacity,plan.share,plan.bill],[10,.25,40]);
  const noApi={...arenaData,opencode:{...data.opencode,offers:data.opencode.offers.slice(1)}};
  assert.equal(priceCatalog(noApi,settings).all[0].cost,null);
  assert.equal(priceCatalog(noApi,{...arenaState,quantity:200}).all[0].cost,null);
});

test('pinned Pi release contains matching attempts, failures and disjoint token totals',()=>{
  const pi=measuredRuns(JSON.parse(readFileSync(new URL('../data/pi.json',import.meta.url))));
  assert.equal(Object.keys(pi.scores).length,2);
  for(const row of Object.values(pi.scores)) {
    assert.equal(row.tasks,60);
    assert.equal(row.success,59/60);
    assert.ok(row.usage.cache>0 && row.usage.reasoning>0);
    assert.ok(row.seconds>0);
  }
  const kimi=pi.scores['kimi-k-3--effort-high'];
  assert.equal(Math.round(kimi.tokens*60),3935170);
});

test('efforts compete independently with actual usage, mean elapsed time and binary outcomes',()=>{
  const catalog=priceCatalog(data,state);
  const [a,b]=catalog.all;
  assert.deepEqual([a.rate,a.speed,a.score,a.perSuccess],[1,20,50,2]);
  assert.deepEqual([b.rate,b.speed,b.score,b.perSuccess],[1.6,40,100,1.6]);
  assert.equal(catalog.byKey.size,2);
  assert.equal(selectOffers(catalog,state).frontier.length,2);
  assert.deepEqual(selectOffers(catalog,{...state,view:'fast'}).frontier.map(r=>r.speed),[20]);
  assert.equal(priceCatalog(data,{...state,quantity:2}).all[0].perSuccess,2);
});

test('partial telemetry, missing cache prices and incompatible cohorts fail closed',()=>{
  const partial={...attempt,score:80,passed:undefined,cache:undefined,seconds:undefined};
  const result=Object.values(measuredRuns({...source,runs:[{...low,attempts:[partial]}]}).scores)[0];
  assert.equal(result.success,null);
  assert.equal(result.seconds,null);
  assert.equal(adjustedTask(api,result),null);
  assert.equal(adjustedTask({...api,cache:null},{usage:attempt}),null);
  assert.equal(adjustedTask({...api,cache:null},{usage:{...attempt,cache:0}}),.8);
  assert.throws(()=>measuredRuns({...source,runs:[low,{...high,attempts:[attempt]}]}));
  assert.throws(()=>measuredRuns({...source,runs:[low,low]}));
});

test('equal attempts hit window caps and pay the same-model API for overflow',()=>{
  const heavy={...defaultUsage(),basis:'tasks',start:'2026-02-02',hours:5,days:1,every:0,spend:10};
  const catalog=priceCatalog(data,{...state,heavy,period:'peak'});
  const [apiLow,apiHigh,plan]=catalog.all;
  assert.equal(apiLow.usage.amount,40);
  assert.equal(apiHigh.usage.amount,40);
  assert.equal(plan.capacity,10);
  assert.equal(plan.share,.25);
  assert.equal(plan.bill,40);
  assert.equal(plan.perSuccess,2);
  assert.equal(catalog.all[3].capacity,6.25);
  assert.equal(catalog.all[3].bill,64);
});

test('scheduled capacity respects uneven credit rates even when the request exceeds quota',()=>{
  const limits={month:9,five:Infinity,week:Infinity,clock:'credits'};
  const report=meter([{h:0},{h:1}],[10,10],[1,2],null,limits);
  assert.equal(report.capacity,6);
  assert.equal(report.unavailable,'Over quota');
});

test('credit capacity uses measured cache and night weights and never scales aggregate dollars',()=>{
  const mimo={fees:{mlite:5},offPeakFactor:.8,offers:[{...api,plan:'mlite',creditRates:api,credits:40}]};
  const priced=priceCatalog({...data,mimo},state).all.find(r=>r.credits);
  assert.equal(priced.capacity,50);
  const heavy={...defaultUsage(),basis:'tasks',start:'2026-02-02',hours:5,days:1,every:0,spend:10};
  const scheduled=priceCatalog({...data,mimo},{...state,heavy}).all.find(r=>r.credits);
  assert.equal(scheduled.capacity,50);
  assert.equal(scheduled.bill,5);
  const bench={releases:[{scores:{m:{input:2,output:6,task:1,coding:88}}}]};
  const aggregate=priceCatalog({...data,bench,mimo},{...state,metric:'coding',heavy}).all.find(r=>r.credits);
  assert.equal(aggregate.cost,null);
  assert.equal(aggregate.capacity,null);
});
