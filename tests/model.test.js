import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  adjustedTask, offerPrice, monthly, priceCatalog, selectOffers, dominates, isNearby,
  isPeak, GROUPS, AXES, UNITS, METRICS, mixedRate, formatMoney
} from '../web/model.js';
import { boundsFor, neutral, zoomAt, project3d, scale, ticks, placeLabels } from '../web/geometry.js';
import { escape, legend } from '../web/ui.js';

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
  assert.equal(g.speed,200);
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
  const k={...go,plan:'kgo'},now=new Date('2026-10-01T07:00Z');
  const data={...fake,openkodo:{fees:{kgo:9.90},offers:[k],holidays:['2026-10-01']}};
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

test('every bundled projection has a valid frontier for its available metrics',()=>{
  const data=JSON.parse(readFileSync(new URL('../data/catalog.json',import.meta.url)));
  const all=priceCatalog(data,{...settings,unit:'mix',quantity:100}).all;
  assert.ok(all.length>100);
  for(const plan of GROUPS) {
    const routes=all.filter(r=>r.group===plan);
    assert.ok(routes.length && routes.some(r=>r.cost>0 || (r.credits && r.capacity<100 && r.cost===null)));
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
