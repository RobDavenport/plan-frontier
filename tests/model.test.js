import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  adjustedTask, offerPrice, monthly, priceCatalog, selectOffers, dominates, isNearby,
  isPeak, GROUPS, AXES, UNITS, METRICS, mixedRate, formatMoney
} from '../web/model.js';
import { boundsFor, neutral, zoomAt, project3d, scale, ticks, placeLabels } from '../web/geometry.js';
import { escape, legend } from '../web/ui.js';
import { defaultUsage, readUsage, writeUsage, billingCycle, meter } from '../web/usage.js';

const settings = {plans:GROUPS, period:'off', metric:'coding', unit:'task', view:'value', filter:'front'};
const go={plan:'go',id:'m',key:'m',name:'M',input:.15,output:.6,cache:.003,allowance:100,peak:2};
const bench={input:.3,output:1.2,task:.3,seconds:40,tokens:8000,coding:62,overall:77};
const plus={...go,plan:'plus',allowance:200};
const api={...go,plan:'oc',input:.12,output:.48,cache:.0024,peak:1,allowance:null};
const fake={opencode:{fees:{go:10,plus:40},offers:[go,plus,api]},
  command:{fees:{goat:10},offers:[]},bench:{releases:[{release:'01',scores:{m:bench}}]}};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);

test('reprice the benchmark before applying the plan multiplier',()=>{
  close(adjustedTask(go,bench),.15);
  const [g,p,a]=priceCatalog(fake,settings).all;
  assert.equal(g.multiplier,10);
  assert.equal(p.multiplier,5);
  close(g.cost,.015);close(p.cost,.03);close(a.cost,.12);
  close(g.saving,.875);
  close(g.capacity,100/.15);
  assert.equal(g.speed,40);
  assert.equal(priceCatalog(fake,{...settings,unit:'mix'}).all[0].speed,200);
  assert.equal(g.score,62);
  assert.equal(priceCatalog(fake,{...settings,metric:'overall'}).all[0].score,77);
  close(priceCatalog(fake,{...settings,period:'peak'}).all[0].cost,.03);
  close(priceCatalog(fake,{...settings,period:'peak'}).all[2].cost,.12);
});

test('rate ratios, unknown cache prices and missing caps cannot fabricate prices',()=>{
  assert.equal(adjustedTask({...go,output:.7},bench),null);
  assert.equal(adjustedTask(go,{}),null);
  assert.equal(offerPrice({...go,cache:undefined},bench,10,'cache',false).effective,null);
  assert.equal(offerPrice({...go,allowance:null},bench,10,'input',false).effective,null);
  close(offerPrice(go,null,10,'cache',true).effective,.0006);
  close(offerPrice(go,null,10,'input',false).effective,.015);
  close(offerPrice(plus,null,40,'output',false).effective,.12);
});

test('mixed token rate uses a share of input for cache hits, then applies a single multiplier',()=>{
  close(mixedRate(go,{}),.75*.15+.25*.6);
  close(mixedRate(go,{input:80,cached:25}),.6*.15+.2*.003+.2*.6);
  close(offerPrice(go,null,10,'mix',true,{input:80,cached:25}).effective,(.6*.15+.2*.003+.2*.6)*2/10);
  assert.equal(mixedRate({...go,cache:null},{input:95,cached:1}),null);
  close(mixedRate({...go,cache:null},{input:95,cached:0}),.95*.15+.05*.6);
});

test('alternate scores never borrow a LiveBench result, cost or speed',()=>{
  const example={...fake,epoch:{scores:{m:{model:'M',score:153.78}}},text:{scores:{}}};
  const s={...settings,metric:'epoch',unit:'mix'};
  const catalog=priceCatalog(example,s);
  assert.equal(catalog.all[0].score,153.78);
  assert.equal(priceCatalog(example,{...s,metric:'text'}).all[0].score,null);
  const independent={...example,bench:{releases:[{release:'02',scores:{}}]}};
  const rows=priceCatalog(independent,s);
  assert.equal(rows.all[0].speed,null);
  close(rows.all[0].cost,catalog.all[0].cost);
  assert.equal(selectOffers(rows,s).frontier.length,1);
  assert.equal(selectOffers(rows,{...s,view:'space'}).frontier.length,0);
  const axis=scale([1150,1520],'score',.1);
  assert.ok(ticks(axis,0,1,340,55,'score').some(t=>t>1200));
  assert.ok(isNearby({cost:1.1,score:1420},[{cost:1,score:1438}],AXES.value,METRICS.text.gap));
  assert.ok(!isNearby({cost:1.1,score:1420},[{cost:1,score:1438}],AXES.value,METRICS.coding.gap));
  assert.ok(!isNearby({cost:1.5,score:1420},[{cost:1,score:1438}],AXES.value,METRICS.text.gap));
});

test('monthly bill includes the full fee, then only same-provider overflow',()=>{
  const [g,p,a]=priceCatalog(fake,settings).all;
  close(monthly(g,400,g.topup),10);
  close(monthly(g,1000,g.topup),50);
  close(monthly(p,1000,p.topup),40);
  close(monthly(a,100,a.topup),12);
  assert.equal(monthly(g,1000,null),null);
  const planFor=n=>selectOffers(priceCatalog(fake,{...settings,quantity:n}),settings).frontier[0].plan;
  assert.equal(planFor(10),'oc');
  assert.equal(planFor(100),'go');
  assert.equal(planFor(1000),'plus');
});

test('a membership with no allowance is charged once and only appears at a known volume',()=>{
  const membership={...go,plan:'moat',membership:true,allowance:null};
  const data={...fake,commandPlans:{fees:{moat:10},offers:[membership]}};
  const s={...settings,unit:'input',plans:['moat']};
  const cat=priceCatalog(data,s);
  assert.equal(selectOffers(cat,s).points.length,0);
  const monthly=priceCatalog(data,{...s,quantity:250});
  close(selectOffers(monthly,{...s,quantity:250}).frontier[0].cost,47.5);
  assert.equal(monthly.byKey.get('m').find(r=>r.plan==='moat').multiplier,null);
});

test('holiday off-peak applies to OpenKodo alone and can be overridden',()=>{
  const k={...go,plan:'kpro'},now=new Date('2026-10-01T07:00Z');
  const data={...fake,openkodo:{fees:{kpro:9.90},offers:[k],holidays:['2026-10-01']}};
  const s={...settings,unit:'input',period:'auto'};
  const cat=priceCatalog(data,s,now);
  assert.equal(cat.all[0].factor,2);
  assert.equal(cat.all.at(-1).factor,1);
  assert.equal(priceCatalog(data,{...s,period:'peak'},now).all.at(-1).factor,2);
});

test('pinning shows the cheapest matching route, leaves the line intact and keeps unscored prices',()=>{
  const rival={...go,key:'rival',id:'rival',name:'Rival',input:.3};
  const pending={...go,key:'awaiting',id:'awaiting',name:'Awaiting'};
  const data={...fake,opencode:{...fake.opencode,offers:[go,plus,api,rival,pending]},
    bench:{releases:[{release:'01',scores:{m:bench,rival:{coding:30}}}]}};
  const s={...settings,unit:'input',pins:['rival','awaiting']};
  const cat=priceCatalog(data,s);
  const normal=selectOffers(cat,s);
  assert.deepEqual(normal.frontier.map(p=>p.key),['m']);
  assert.deepEqual(normal.visible.filter(p=>p.pinned).map(p=>p.key),['rival']);
  assert.equal(cat.compared.get('awaiting').best.cost,.015);
  assert.equal(cat.compared.get('awaiting').row.score,null);
  assert.deepEqual(selectOffers(cat,{...s,only:'1'}).frontier.map(p=>p.key),['rival']);
  const selected=priceCatalog(data,{...s,plans:['api']});
  assert.equal(selected.compared.get('rival').available,false);
  assert.equal(selected.compared.get('rival').best,undefined);
});

test('boundaries are UTC, half-open, weekdays only',()=>{
  for (const [time,exp] of [['00:59',false],['01:00',true],['03:59',true],['04:00',false],
    ['05:59',false],['06:00',true],['09:59',true],['10:00',false]]) {
    assert.equal(isPeak(new Date('2026-12-22T'+time+':00Z')),exp);
  }
  for (const day of ['19','20']) assert.equal(isPeak(new Date('2026-12-'+day+'T02:00:00Z')),false);
});

function point(key,cost,score,speed,extra={}) {
  return {key,cost,score,speed,uid:key,plan:'oc',group:'api',fee:0,...extra};
}
const points = [point('cheap',1,30,20),point('better',2,70,50),point('fast',3,68,100),
  point('slow',4,65,2),point('same',2,70,70),point('unknown',.1,null,10)];
const choose=(opts={},all=points)=>selectOffers({all},{...settings,...opts});
test('dominance is projection-specific, exact ties stay reachable',()=>{
  const v=choose();
  assert.deepEqual(v.frontier.map(r=>r.key),['cheap','better']);
  assert.deepEqual(v.frontier[1].alternatives.map(r=>r.key),['better','same']);
  assert.ok(!dominates(points[4],points[1],AXES.value));
  assert.ok(dominates(points[4],points[1],AXES.space));
  assert.deepEqual(choose({view:'space'}).frontier.map(r=>r.key),['cheap','same','fast']);
  assert.deepEqual(choose({view:'ability'}).frontier.map(r=>r.key),['same','fast']);
  assert.equal(choose({view:'fast'}).frontier[0].key,'unknown');
});

test('frontier recalculates after plan selection, ignores free promotions and null data',()=>{
  const promo=point('promo',0,100,500,{free:true});
  const paid=point('onplan',5,55,5,{group:'go',plan:'go',fee:10,allowance:100});
  const rows=[promo,paid,...points];
  assert.equal(choose({plans:['go']},rows).frontier[0].key,'onplan');
  assert.equal(choose({},rows).points.some(r=>r.key==='promo'),false);
  assert.equal(choose({plans:['plus']},rows).visible.length,0);
});

test('nearby follows every segment in log space, keeping distinct routes but merging exact coincidences',()=>{
  const a=point('a',1,60,100), b=point('b',20,65,120), c=point('c',100,90,140);
  const closeRoutes=[1.05,1.1,1.2,1.3,1.8,2,3,5,7].map((cost,i)=>({...a,cost,uid:'a'+i}));
  const high=point('c',108,90,140,{uid:'higher'}), duplicate={...high,uid:'duplicate'};
  const all=[a,...closeRoutes,b,c,high,duplicate,point('far',40,45,20)];
  const near=choose({filter:'near'},all);
  assert.equal(near.logCost,true);
  assert.deepEqual(near.frontier.map(p=>p.key),['a','b','c']);
  assert.equal(near.visible.length,13);
  assert.equal(near.visible.at(-1).alternatives.length,2);
  assert.equal(choose({filter:'all'},all).visible.length,14);
  assert.equal(choose({},all).visible.length,3);
  const half=point('mid',10,70,20), line=[point('low',1,40,20),point('high',100,100,20)];
  assert.ok(isNearby(half,line,AXES.value,2,true));
  assert.ok(!isNearby(half,line,AXES.value,2,false));
  assert.ok(!isNearby(half,line,AXES.space,2,true));
});

test('proximity uses the displayed axes and never manufactures frontier points',()=>{
  const leader=point('leader',2,70,100);
  const items=[leader,point('score',2.1,69,1),point('speed',2.1,20,97),
    point('ability',100,69,99),point('all',2.05,68,98)];
  for(const [view,key] of [['value','score'],['fast','speed'],['ability','ability'],['space',null]]) {
    const chosen=choose({view,filter:'near'},items);
    assert.deepEqual(chosen.frontier.map(p=>p.key),['leader']);
    assert.deepEqual(chosen.visible.map(p=>p.key).sort(),['leader',key,'all'].filter(Boolean).sort());
  }
});

test('tie labels never pair one plan’s cap with another’s fee',()=>{
  const a=point('x',1,70,50,{plan:'go',group:'go',fee:10,allowance:100});
  const b={...a,plan:'plus',group:'plus',fee:40,allowance:400};
  assert.equal(legend({...a,alternatives:[a,b]}),'Go');
  assert.equal(legend({...a,alternatives:[a,{...a,plan:'goat',group:'goat'}]}),'Go / GOAT');
});

test('geometry keeps cursor position stable during zoom and separates labels',()=>{
  const c=neutral(),b=boundsFor(740,430);
  zoomAt(c,2,b.cx+55,b.cy+10,b);
  close(c.dx,-55); close(c.dy,-10);
  zoomAt(c,0,b.cx,b.cy,b);
  close(c.zoom,1);close(c.dx,0);close(c.dy,0);
  const line=scale([.01,40],'cost',.06);assert.equal(line.log,true);
  for (const v of [.01,1,40]) close(line.value(line.position(v)),v);
  const project=project3d(c,b);
  assert.ok(project(0,.5,1).y < project(0,.5,0).y);
  assert.ok(project(0,.5,0).y < project(1,.5,0).y);
  assert.ok(project(0,1,0).y < project(0,0,0).y);
  const marks=[280,286,294].map(x=>({x,y:110,width:120,height:31,front:true}));
  const labels=placeLabels(marks,b,[],false);
  assert.equal(labels.length,3);
  for (const {box:a} of labels) for (const {box:d} of labels) if (a!==d) {
    assert.ok(a.x+a.w<=d.x || d.x+d.w<=a.x || a.y+a.h<=d.y || d.y+d.h<=a.y);
  }
});

test('outputs escape provider labels, preserve sub-cent values and missing data',()=>{
  assert.equal(escape('<x "test">'),'&lt;x &quot;test&quot;&gt;');
  assert.equal(formatMoney(null),'—');
  assert.equal(formatMoney(.000314),'$0.000314');
});

test('credit packages reprice the mix, keep their own UTC clock and stop at the monthly cap',()=>{
  const item={plan:'mlite',key:'m',id:'m',name:'MiMo',credits:4100,creditRates:{input:300,cache:2.5,output:600}};
  const data={...fake,mimo:{offers:[item],fees:{mlite:6},offPeakFactor:.8},
    directXiaomi:{vendor:'Xiaomi',rates:{m:{model:'m',tiers:[
      {tier:'Standard',input:.435,cache:.0036,output:.87}]}}}};
  const s={...settings,unit:'mix',input:75,cached:0,period:'auto',plans:['mlite']};
  const at=(hour,extra={})=>priceCatalog(data,{...s,...extra},new Date('2026-12-26T'+hour+':00Z')).compared.get('m').row;
  const day=at('15:59'), night=at('16:00');
  close(day.creditRate,375);
  close(day.capacity,4100/375);
  close(day.effective,6*375/4100);
  close(day.multiplier,(.435*.75+.87*.25)/day.effective);
  close(night.creditRate,300);
  close(night.netInput,300*.8*6/4100);
  close(night.netOutput,600*.8*6/4100);
  close(at('00:00').creditRate,375);
  close(at('01:00',{period:'off'}).creditRate,300);
  close(at('17:00',{period:'peak'}).creditRate,375);
  close(at('15:00',{cached:100}).creditRate,2.5*.75+600*.25);
  close(at('00:00',{unit:'cache'}).creditRate,2.5);
  assert.equal(at('00:00',{unit:'task'}).cost,null);
  assert.equal(at('15:59',{quantity:12}).cost,null);
  assert.equal(at('16:00',{quantity:12}).cost,6);
  assert.equal(monthly(day,day.capacity,100),6);
  assert.equal(monthly(day,day.capacity+.01,100),null);
  assert.equal(selectOffers(priceCatalog(data,s),s).frontier[0].plan,'mlite');
});

const heavy={basis:'each',spend:20,every:3,hours:8,days:5,at:9,start:'2026-01-31'};
const caps={five:Infinity,week:Infinity,month:Infinity,clock:'fixed'};

test('heavy billing clamps month end and schedules active weekdays in UTC',()=>{
  const {origin,end,slots,workdays,perHour,amount}=billingCycle(heavy);
  assert.equal(origin.toISOString(),'2026-01-31T09:00:00.000Z');
  assert.equal(end.toISOString(),'2026-02-28T09:00:00.000Z');
  assert.equal(workdays,20);
  assert.equal(slots.length,160);
  assert.deepEqual(slots.slice(0,9).map(s=>s.h),[48,49,50,51,52,53,54,55,72]);
  assert.equal(slots[40].h,216);
  close(perHour,20/3);close(amount,160*20/3);
  const daily=billingCycle({...heavy,every:0,days:3,hours:4});
  assert.equal(daily.workdays,12);
  close(daily.perHour,5);close(daily.amount,240);
});

test('heavy sharing preserves daily and interval workloads and rejects invalid numbers',()=>{
  const now=new Date('2026-03-02T12:00Z');
  assert.equal(defaultUsage(now).start,'2026-03-02');
  for (const basis of ['each','tokens','m']) for (const every of [0,1,24]) {
    const load={...heavy,basis,every,spend:37,hours:6,days:4,at:11};
    const params=new URLSearchParams();
    writeUsage(params,load);
    assert.deepEqual(readUsage(new URLSearchParams(params.toString()),now),load);
    for (const bad of ['NaN','Infinity','-1']) {
      const invalid=new URLSearchParams(params.toString().replace('37',bad));
      const parsed=readUsage(invalid,now);
      assert.ok(!parsed || (Number.isFinite(parsed.spend) && parsed.spend>0 && parsed.spend!==37));
    }
  }
});

test('heavy caps split an hour and charge each overflow at its own top-up rate',()=>{
  const {slots,perHour}=billingCycle(heavy);
  const report=meter(slots.slice(0,2),[perHour,perHour],[1,1],[2,3],{...caps,five:6});
  assert.equal(report.first.cause,'five');
  close(report.first.worked*60,54);close(report.first.elapsed,48.9);
  close(report.covered,6);close(report.blocked.five,2*perHour-6);
  close(report.used,6);close(report.overflow,(perHour-6)*2+perHour*3);
});

test('fixed blocks follow billing time while first-request windows expire after five hours',()=>{
  const {slots}=billingCycle({...heavy,start:'2026-02-02',hours:10});
  const run=clock=>meter([slots[3],slots[5],slots[8]],[1,1,1],[1,1,1],[2,2,2],{...caps,clock,five:1});
  assert.equal(run('fixed').first.elapsed,8);
  for (const clock of ['first','monday']) {
    const r=run(clock);
    assert.equal(r.first.elapsed,5);
    close(r.covered,2);close(r.overflow,2);
  }
});

test('Monday resets differ from seven days since first use and neither resets the month',()=>{
  const {slots}=billingCycle({...heavy,start:'2026-02-01',days:7,hours:1});
  const run=limits=>meter([slots[0],slots[1],slots[7]],[1,1,1],[1,1,1],[1,1,1],{...caps,week:1,...limits});
  const first=run({clock:'first'}), monday=run({clock:'monday'});
  assert.equal(first.first.cause,'week');
  close(first.first.worked,1);close(first.first.elapsed,24);
  close(first.blocked.week,1);close(first.covered,2);
  close(monday.first.elapsed,168);close(monday.blocked.week,1);
  const monthly=run({clock:'monday',week:3,month:1.5});
  assert.equal(monthly.first.cause,'month');
  close(monthly.blocked.month,1.5);close(monthly.covered,1.5);
});

test('unknown top-ups matter only on overflow and credits stop at the cap',()=>{
  const slots=billingCycle(heavy).slots.slice(0,1);
  const run=(volume,clock='fixed',rate=null)=>meter(slots,[volume],[2],[rate],{...caps,month:6,clock});
  assert.equal(run(3).first,null);
  assert.equal(run(4).unavailable,'Top-up rate unknown');
  assert.equal(run(4,'credits',1).unavailable,'Over quota');
  assert.equal(run(3,'credits').first,null);
});

const heavyData={opencode:{fees:{go:10},windows:[.2,.5],offers:[
  {...go,input:.01,output:.01,cache:.01,allowance:1000,peak:1},
  {...api,input:1,output:1,cache:1},
  {...api,key:'n',id:'n',name:'N',input:2,output:2,cache:null}]},
  directExample:{vendor:'Example',rates:{
    m:{model:'m',tiers:[{tier:'Standard',input:2,output:2,cache:2}]},
    n:{model:'n',tiers:[{tier:'Standard',input:4,output:4,cache:4}]}}},
  bench:{releases:[{release:'01',scores:{m:bench,n:{...bench,coding:70}}}]}};
const heavyState={...settings,unit:'mix',input:75,cached:0,heavy:{...heavy,every:0}};

test('heavy spend uses direct list rates per model or one shared reference volume',()=>{
  const each=priceCatalog(heavyData,heavyState);
  assert.equal(each.usage.workdays,20);
  close(each.usage.amount,400);
  const check=(catalog,key,amount,bills)=>{
    const rows=catalog.byKey.get(key);
    assert.equal(rows.length,Object.keys(bills).length);
    for (const r of rows) {
      close(r.usage.amount,amount);
      close(r.bill,bills[r.plan]);close(r.cost,bills[r.plan]/amount);
    }
  };
  check(each,'m',200,{go:10,oc:200,direct:400});
  check(each,'n',100,{oc:200,direct:400});
  const fallback=priceCatalog({...heavyData,directExample:null},heavyState);
  check(fallback,'n',200,{oc:400});
  const s={...heavyState,plans:['go'],heavy:{...heavyState.heavy,basis:'n'}};
  const shared=priceCatalog(heavyData,s);
  close(shared.usage.volume,100);
  check(shared,'m',100,{go:10,oc:100,direct:200});
  check(shared,'n',100,{oc:200,direct:400});
});

test('heavy missing references and unknown cache rates cannot produce prices or points',()=>{
  const unavailable=r=>{
    assert.ok(r.usage.unavailable);
    assert.equal(r.cost,null);assert.equal(r.bill,null);
  };
  const s={...heavyState,heavy:{...heavyState.heavy,basis:'missing'}};
  const missing=priceCatalog(heavyData,s);
  assert.ok(missing.usage.missing);
  missing.all.forEach(unavailable);
  assert.equal(selectOffers(missing,s).points.length,0);
  const cached={...heavyState,cached:25,heavy:{...heavyState.heavy,basis:'m'}};
  const catalog=priceCatalog(heavyData,cached);
  const rows=catalog.byKey.get('n');
  unavailable(rows.find(r=>r.plan==='oc'));
  close(rows.find(r=>r.plan==='direct').bill,800);
  const {points}=selectOffers(catalog,cached);
  assert.ok(points.length);
  assert.ok(points.every(p=>p.alternatives.every(r=>!r.usage.unavailable)));
});

test('heavy catalog uses the requested workload and ranks effective mixed prices',()=>{
  const data=JSON.parse(readFileSync(new URL('../data/catalog.json',import.meta.url)));
  const s={...settings,unit:'mix',quantity:null,period:'auto',heavy:{...heavy,basis:'tokens',every:0}};
  const catalog=priceCatalog(data,s);
  close(catalog.usage.volume,400);
  const priced=catalog.all.filter(r=>r.cost>0 && r.usage);
  assert.ok(priced.some(r=>r.usage.first && r.usage.overflow>0));
  assert.ok(priced.some(r=>r.usage.metered>0));
  for (const r of priced) {
    close(r.usage.amount,400);close(r.cost,r.bill/400);
    if (r.usage.limits) {
      close(r.bill,r.fee+r.usage.overflow);close(r.share,r.usage.covered/400);
    } else close(r.bill,r.fee+r.usage.metered);
    if (r.apiBill>0) {
      close(r.apiCost,r.apiBill/400);close(r.saving,1-r.bill/r.apiBill);
    }
  }
  const {frontier,points,axes}=selectOffers(catalog,s);
  assert.ok(frontier.length);
  for (const a of frontier) assert.ok(!points.some(b=>dominates(b,a,axes)));
  assert.ok(points.every(r=>!r.usage?.unavailable));
});

test('fixed rates exclude variable subscriptions, API references, direct tiers and night credits',()=>{
  const variable={...api,peak:2};
  const data={...fake,opencode:{...fake.opencode,offers:[go,variable]},
    directDeepSeek:{vendor:'DeepSeek',rates:{m:{model:'M',tiers:[{...api,peakOnly:false},{...api,peakOnly:true}]}}},
    mimo:{fees:{mlite:5},offPeakFactor:.8,offers:[{...api,plan:'mlite',credits:20,creditRates:api}]},
    vercel:{fees:{vpass:5},offers:[{...go,plan:'vpass',peak:undefined,allowance:50}]}};
  const catalog=priceCatalog(data,{...settings,period:'fixed'});
  assert.deepEqual(catalog.all.map(r=>r.plan),['vpass']);
  assert.equal(catalog.all[0].api,null);
});

test('Token Pass uses flat rates with a first-use five-hour limit, Plus has only a monthly cap',()=>{
  const vercel={fees:{vpass:5,vplus:20},planWindows:{vpass:[.2,null],vplus:[null,null]},
    offers:['vpass','vplus'].map((plan,i)=>({...api,output:1,plan,allowance:50*(1+i)}))};
  const rows=opts=>priceCatalog({...fake,vercel},{...settings,unit:'output',...opts}).all.filter(r=>r.hardCap);
  for(const period of ['peak','off','auto','fixed']) {
    assert.deepEqual(rows({period}).map(r=>r.cost),[.1,.2]);
    assert.deepEqual(rows({period,quantity:51}).map(r=>r.cost),[null,20]);
  }
  const heavy={...defaultUsage(),start:'2026-02-02',basis:'tokens',hours:5,days:1,spend:11,every:0};
  const [pass,plus]=rows({heavy,input:1,cached:0});
  assert.equal(pass.usage.first.cause,'five');
  assert.equal(pass.cost,null);
  assert.equal(pass.usage.limits.week,Infinity);
  assert.equal(plus.usage.limits.five,Infinity);
  assert.equal(plus.bill,20);
  assert.equal(rows({heavy:{...heavy,spend:26},input:1,cached:0})[1].usage.first.cause,'month');
});

test('OpenKodo uses each peak price independently, including cached input',()=>{
  const k={...go,plan:'kpro',peak:undefined,peakRates:{input:.3,output:1.2,cache:.0075}};
  const data={...fake,openkodo:{fees:{kpro:20},offers:[k],holidays:['2026-10-01']}};
  const read=(period,unit='cache')=>priceCatalog(data,{...settings,period,unit,input:50,cached:100},
    new Date('2026-10-01T07:00Z')).all.find(r=>r.plan==='kpro');
  close(read('peak').rate,.0075);
  close(read('peak','mix').rate,(1.2+.0075)/2);
  close(read('auto').rate,.003);
  assert.equal(read('fixed'),undefined);
});

test('every bundled projection has a valid frontier for its available metrics',()=>{
  const data=JSON.parse(readFileSync(new URL('../data/catalog.json',import.meta.url)));
  const all=priceCatalog(data,{...settings,unit:'mix',quantity:100}).all;
  assert.ok(all.length>100);
  for(const plan of GROUPS) {
    const routes=all.filter(r=>r.group===plan);
    assert.ok(routes.length && routes.some(r=>r.cost>0 || ((r.credits || r.hardCap) && r.capacity<100 && r.cost===null)));
  }
  for (const unit of Object.keys(UNITS)) for(const metric of Object.keys(METRICS)) {
    const s={...settings,unit,metric};
    const catalog=priceCatalog(data,s);
    for(const view of Object.keys(AXES)) {
      const {frontier,points,axes}=selectOffers(catalog,{...s,view});
      if (points.length) assert.ok(frontier.length);
      for (const a of frontier) assert.ok(!points.some(b=>dominates(b,a,axes)));
      for (const p of points) if (!p.front) assert.ok(frontier.some(f=>dominates(f,p,axes)));
    }
  }
});
