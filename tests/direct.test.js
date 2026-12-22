import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, priceCatalog, selectOffers, activeTier, directSources } from '../web/model.js';
import { raw, directDetail, officialRows } from '../web/direct-rates.js';
import { providerLink } from '../web/provider-links.js';

const now=new Date('2026-12-22T02:00:00Z');
const rates=[
  {tier:'50% offer',input:.05,cache:.005,output:.25,until:'2026-12-28T08:00:00Z'},
  {tier:'Standard',input:.1,cache:.01,output:.5},
  {tier:'Long',input:.3,cache:.03,output:1.5}
];
const state={plans:GROUPS,metric:'coding',view:'value',filter:'all',period:'auto',unit:'mix',input:75,cached:0};
const base={name:'Model',key:'m',id:'m',input:.6,output:1,cache:.2};
const data={
  opencode:{fees:{go:10},offers:[{...base,plan:'go',allowance:20},{...base,plan:'oc'},
      {...base,name:'Model Fast',key:'m-fast',id:'m-fast',plan:'oc'}]},
  bench:{releases:[{scores:{m:{coding:78},'m-fast':{coding:62}}}]},
  directSubQ:{page:'https://docs.subq.ai/using-the-api/models',checked:'2026-12-22T00:00:00Z',vendor:'SubQ',
    rates:{m:{model:'m',tiers:rates}}},
  stale:[]
};

test('raw direct rates are separate from mixed and subsidized costs, missing versions stay unknown',()=>{
  const c=priceCatalog(data,state,now);
  assert.equal(directSources(data).length,1);
  const official=officialRows(c,selectOffers(c,state));
  assert.equal(official.length,2);
  const row=official.find(r=>r.key==='m');
  assert.equal(row.vendor,'SubQ');
  assert.equal(row.cost,.1);
  assert.equal(raw(row.input),'$0.05');
  assert.equal(raw(row.cache),'$0.005');
  assert.equal(raw(row.output),'$0.25');
  assert.equal(raw(null),'Unknown');
  assert.equal(c.compared.get('m').best.plan,'direct');
  assert.ok(directDetail(data,c.byKey.get('m')).includes('Long'));
  assert.ok(directDetail(data,c.byKey.get('m-fast')).includes('Unknown for this exact model'));
  assert.equal(official.find(r=>r.key==='m-fast').vendor,undefined);
  const plansOnly={...state,plans:['go']}, offers=priceCatalog(data,plansOnly,now);
  assert.equal(offers.compared.get('m').best.plan,'go');
  assert.equal(officialRows(offers,selectOffers(offers,plansOnly))[0].vendor,'SubQ');
});

test('direct discount expires on the second, current rates never pick fast or long tiers',()=>{
  assert.equal(activeTier(rates,true,new Date('2026-12-28T07:59:59Z')),rates[0]);
  assert.equal(activeTier(rates,true,new Date('2026-12-28T08:00:00Z')),rates[1]);
  assert.equal(activeTier(rates.slice(0,1),true,new Date('2026-12-29T08:00:00Z')),undefined);
  assert.equal(activeTier([{peakOnly:false},{peakOnly:true}],true,now).peakOnly,true);
  const c=priceCatalog(data,state,new Date('2027-01-01T02:00:00Z'));
  assert.equal(c.compared.get('m').row.cost,.2);
  assert.equal(c.nextChange,Infinity);
});

test('changing user mix updates comparison but never replaces same-provider top-ups or direct list rates',()=>{
  const c=priceCatalog(data,{...state,quantity:100,cached:100},now);
  const go=c.all.find(r=>r.plan==='go');
  assert.ok(Math.abs(go.topup-.4)<1e-8);
  assert.ok(Math.abs(go.cost-30)<1e-8);
  assert.equal(go.apiPlan,'direct');
  const direct=c.all.find(r=>r.plan==='direct');
  assert.ok(Math.abs(direct.cost-6.625)<1e-9);
  assert.equal(direct.input,.05);
  assert.equal(direct.output,.25);
  assert.equal(direct.cache,.005);
});

test('optional referrals never replace citations and reject wrong origins and credentials',()=>{
  const regular=providerLink('openkodo',{});
  assert.ok(!regular.includes('sponsored'));
  for(const url of ['https://openkodo.ai.example.org','https://example.org/?openkodo.ai',
                    'javascript:void(0)','https://someone@openkodo.ai','http://openkodo.ai','https://openkodo.ai:80']) {
    assert.equal(providerLink('openkodo',{openkodo:url}),regular);
  }
  const disclosed=providerLink('openkodo',{openkodo:'https://openkodo.ai/?ref=demo&source=example'});
  assert.match(disclosed,/sponsored nofollow/);
  assert.match(disclosed,/may earn/);
  assert.match(disclosed,/&amp;source/);
  assert.ok(disclosed.includes(regular));
});
