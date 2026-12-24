import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAME_METRICS, benchmarkGuide, selectedPart } from '../web/benchmarks.js';
import { GROUPS, METRICS, assessment, priceCatalog, selectOffers, liveBenchRecovery, metricFor } from '../web/model.js';

const data=JSON.parse(readFileSync(new URL('../data/catalog.json',import.meta.url)));
const state={period:'off',unit:'mix',plans:GROUPS,metric:'frontier3d',view:'value',filter:'front',
  input:75,cached:0};
const now=new Date(data.opencode.checked);

test('zero, missing and overall results stay distinct without borrowing confidence bounds',()=>{
  const sample={frontier3d:{scores:{m:{model:'M',score:55,low:45,high:65,parts:{objects:80,worlds:0}}}}};
  const read=part=>assessment(sample,null,'m','frontier3d',part);
  assert.equal(read('worlds').score,0);
  assert.equal(read('objects').score,80);
  assert.equal(read('worlds').low,undefined);
  assert.equal(read('worlds').high,undefined);
  assert.equal(read('scenes'),undefined);
  assert.equal(read('').low,45);
  assert.equal(read('').score,55);
  assert.equal(selectedPart(METRICS.frontier3d,'constructor'),'');
  assert.equal(selectedPart(METRICS.gamecraft,'worlds'),'');
  assert.equal(assessment(sample,null,'other','frontier3d','worlds'),undefined);
});

test('the selected skill changes the frontier independently of price and other benchmarks',()=>{
  const sample={bench:{releases:[{scores:{}}]},opencode:{fees:{go:10},offers:['a','b'].map((id,i)=>
    ({plan:'go',id,key:id,name:id,input:i+1,output:i+1,allowance:100}))},
    frontier3d:{scores:{a:{score:60,parts:{objects:91,worlds:42}},
                        b:{score:80,parts:{objects:80,worlds:96}}}}};
  const chart=part=>{
    const settings={...state,part};
    return selectOffers(priceCatalog(sample,settings,now),settings);
  };
  const objects=chart('objects'),worlds=chart('worlds');
  assert.deepEqual(objects.frontier.map(r=>r.key),['a']);
  assert.deepEqual(worlds.frontier.map(r=>r.key),['a','b']);
  assert.deepEqual(worlds.points.map(r=>r.cost),objects.points.map(r=>r.cost));
  assert.deepEqual(chart('scenes').frontier,[]);
  assert.deepEqual(chart('').points.map(r=>r.score),[60,80]);
});

test('timing recovery only suggests releases with matching scores and eligible paid offers',()=>{
  const sample={bench:{releases:[{release:'20261201',scores:{b:{seconds:1,tokens:10}}},
      {release:'20261101',scores:{a:{seconds:10,tokens:250}}}]},
    opencode:{fees:{go:10},offers:['a','b'].map(id=>
      ({plan:'go',id,key:id,name:id,input:1,output:1,allowance:100}))},
    frontier3d:{scores:{a:{score:60,parts:{worlds:42}}}}};
  const settings={...state,view:'space',part:'worlds',release:'20261201'};
  const catalog=priceCatalog(sample,settings,now);
  assert.equal(selectOffers(catalog,settings).points.length,0);
  assert.deepEqual(liveBenchRecovery(sample,catalog,settings),{models:1,release:'20261101',matches:1});
  assert.equal(settings.release,'20261201');
  assert.equal(liveBenchRecovery(sample,catalog,{...settings,plans:['plus']}),undefined);
  assert.equal(liveBenchRecovery(sample,catalog,{...settings,only:'1',pins:['b']}),undefined);
  const tasks={...settings,unit:'task'};
  const taskCatalog=priceCatalog(sample,tasks,now);
  assert.equal(liveBenchRecovery(sample,taskCatalog,tasks),undefined);
  Object.assign(sample.bench.releases[1].scores.a,{task:1,input:1,output:1});
  for (const view of ['space','value']) {
    assert.equal(liveBenchRecovery(sample,taskCatalog,{...tasks,view}),undefined);
    assert.equal(selectOffers(priceCatalog(sample,{...tasks,release:'20261101'}),{...tasks,view}).points.length,0);
  }
  sample.bench.releases.pop();
  assert.deepEqual(liveBenchRecovery(sample,catalog,settings),{models:1});
});

test('every published game or design dimension plots actual scored offers with unchanged prices',()=>{
  const prices=priceCatalog(data,state,now).all.map(r=>[r.uid,r.cost]);
  for(const [metric,definition] of Object.entries(GAME_METRICS)) {
    assert.equal(METRICS[metric].source,metric);
    for(const part of ['',...Object.keys(definition.parts || {})]){
      const opts={...state,metric,part};
      const catalog=priceCatalog(data,opts,now);
      const chart=selectOffers(catalog,opts);
      assert.ok(chart.frontier.length,metric+'/'+part);
      assert.deepEqual(catalog.all.map(r=>[r.uid,r.cost]),prices);
      for(const p of chart.points)for(const r of p.alternatives) {
        const expected=data[metric].scores[r.key];
        assert.equal(r.score,part?expected.parts[part]:expected.score);
        assert.ok(r.score>=0 && r.score<=METRICS[metric].ceiling);
      }
      if(part) assert.equal(metricFor(opts).short,definition.parts[part]);
    }
  }
});

test('benchmark context identifies the workload, sample and independent speed proxy',()=>{
  const guide=(metric,settings={})=>benchmarkGuide(METRICS[metric],{...state,metric,...settings},data[metric]);
  assert.match(guide('grail'),/Small sample/);
  assert.match(guide('frontier3d',{part:'worlds'}),/15 tasks/);
  assert.match(guide('studio3d',{view:'space'}),/Speed from LiveBench coding/);
  assert.match(guide('gamecraft',{unit:'task'}),/Cost per LiveBench coding task/);
  assert.match(guide('gamecraft',{unit:'task',quantity:30}),/LiveBench coding tasks/);
  assert.equal(guide('grail',{view:'fast'}),'');
  assert.equal(guide('coding'),'');
});
