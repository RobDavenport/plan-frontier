import { test, expect } from '@playwright/test';
import { measuredRuns } from '../web/workload.js';

const rect = (page, id) => page.locator(id).boundingBox();
const selected = async (page, selector) => expect(page.locator(selector)).toHaveAttribute('aria-pressed','true');
const atRest = async page => expect(page.locator('#plot')).toHaveAttribute('data-zoom','1.00');
let errors;
test.beforeEach(async ({page}) => {
  errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('.main-dot').first()).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
});
test.afterEach(()=>expect(errors).toEqual([]));

test('shows actual, labelled frontier choices before any interaction',async ({page})=>{
  await selected(page,'[data-filter=near]');
  await selected(page,'[data-metric=coding]');
  const n=Number(await page.locator('#npicks').textContent());
  expect(n).toBeGreaterThan(1);
  await expect(page.locator('.main-dot')).toHaveCount(n);
  const nearby=await page.locator('.secondary-dot').count();
  expect(await page.locator('.caption.dim').count()).toBeLessThanOrEqual(5);
  await page.locator('[data-filter=front]').click();
  await expect(page.locator('.secondary-dot')).toHaveCount(0);
  await expect(page.locator('#prices tbody tr')).toHaveCount(n);
  await expect(page.locator('#drawing .caption').first()).toBeVisible();
  await expect(page.locator('#drawing .axis').last()).toContainText('coding task');
  await expect(page.locator('#benchmark-guide')).toContainText('Cache split unknown');
  await expect(page.locator('[data-sort=capacity]')).toContainText('Tasks/mo');
  await page.locator('[data-filter=near]').click();
  await expect(page.locator('.main-dot')).toHaveCount(n);
  await page.locator('[data-filter=all]').click();
  await expect(page.locator('.secondary-dot').first()).toBeVisible();
  await expect(page.locator('.main-dot')).toHaveCount(n);
  expect(await page.locator('.secondary-dot').count()).toBeGreaterThanOrEqual(nearby);
});

test('plans recompute the line and keep filter state through reload',async ({page})=>{
  const providers=await page.locator('#plans [data-plan]').evaluateAll(nodes=>nodes.slice(1,-2).map(n=>n.dataset.plan));
  expect(providers).toEqual(['command','nexus','opencode','openkodo','routerplus','vercel','mimo']);
  await page.locator('[data-plan=opencode]').click();
  await selected(page,'[data-plan=opencode]');
  await expect(page.locator('.main-dot:not(.go,.plus)')).toHaveCount(0);
  await page.locator('[data-plan=command]').click();
  await selected(page,'[data-plan=command]');
  await selected(page,'[data-plan=opencode]');
  await page.locator('#benchmark-button').click();
  await page.locator('[data-metric=overall]').click();
  await page.reload();
  await selected(page,'[data-metric=overall]');
  await selected(page,'[data-plan=command]');
  await expect(page.locator('#drawing .axis').first()).toContainText('Overall');
  await page.locator('[data-plan=all]').click();
  await selected(page,'[data-plan=all]');
});

test('plus, minus, scroll, drag, expand and keyboard reset',async ({page})=>{
  const plot=page.locator('#plot');
  await atRest(page);
  await expect(page.locator('#out')).toBeDisabled();
  await page.locator('#in').click();
  await expect(plot).toHaveAttribute('data-zoom','1.50');
  await page.locator('#out').click();
  await atRest(page);
  const b=await rect(page,'#plot');
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
  await page.mouse.wheel(0,-120);
  await expect(plot).not.toHaveAttribute('data-zoom','1.00');
  const before=await page.locator('#drawing').innerHTML();
  await page.mouse.down();
  await page.mouse.move(b.x+b.width/2+55,b.y+b.height/2-20,{steps:6});
  await page.mouse.up();
  await expect.poll(()=>page.locator('#drawing').innerHTML()).not.toBe(before);
  await plot.press('0');
  await atRest(page);
  await page.locator('#expand').click();
  await expect(page.locator('#graph')).toHaveClass(/expanded/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#graph')).not.toHaveClass(/expanded/);
  await plot.press('+');
  await expect(plot).toHaveAttribute('data-zoom','1.40');
  await page.locator('#reset').click();
  await atRest(page);
});

test('3D rotation and each locked view work',async ({page})=>{
  // A newly published release can precede its timing file.
  const hasTiming=await page.evaluate(()=>Object.values(JSON.parse(document.querySelector('#snapshot').textContent)
    .bench.releases[0].scores).some(r=>r.seconds));
  await page.locator('[data-view=space]').click();
  if (!hasTiming) {
    await expect(page.locator('#empty')).toContainText('No speed');
    await page.locator('#reset-empty').click();
    await expect(page.locator('.main-dot').first()).toBeVisible();
    return;
  }
  await expect(page.locator('#drawing polygon')).toHaveCount(1);
  const before=await page.locator('#drawing polygon').getAttribute('points');
  await expect(page.locator('#best button')).toHaveCount(3);
  await expect(page.locator('#drawing .arrow')).toHaveCount(3);
  for (const name of ['cost','score','speed']) {
    const target=page.locator('#best .guide-'+name);
    await target.click();
    await selected(page,'#best .guide-'+name);
    await expect(page.locator('.trace.traced')).toHaveCount(1);
    await expect(page.locator('.marker.traced')).toHaveCount(1);
    await expect(page.locator('#readout .trace-values')).toContainText('s/task');
    await expect(page.locator('#readout .trace-link')).toContainText((await target.locator('small').textContent()).split(' +')[0]);
    await page.locator('#readout .trace-clear').click();
  }
  await page.locator('#best button').last().click();
  await page.locator('.trace-link').click();
  await expect(page.locator('#breakdown')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#reset').click();
  await expect(page.locator('.trace.traced')).toHaveCount(0);
  // Opening details can scroll the plot or change its vertical position.
  await page.locator('#plot').scrollIntoViewIfNeeded();
  const b=await rect(page,'#plot');
  await page.mouse.move(b.x+200,b.y+100);await page.mouse.down();
  await page.mouse.move(b.x+310,b.y+125,{steps:6});await page.mouse.up();
  await expect(page.locator('#drawing polygon')).not.toHaveAttribute('points',before);
  for (const view of ['ability','fast','value']) {
    await page.locator('[data-view='+view+']').click();
    await selected(page,'[data-view='+view+']');
    await expect(page.locator('#drawing polygon')).toHaveCount(0);
    await expect(page.locator('#space-tools')).toBeHidden();
    await expect(page.locator('#drawing .axis')).toHaveCount(2);
    await expect(page.locator('.main-dot').first()).toBeVisible();
  }
  for (const [view,dx,dy] of [['value',66,-46],['ability',240,-46],['fast',66,-220]]) {
    await page.locator('[data-view=space]').click();
    await expect(page.locator('#drawing polygon')).toHaveCount(1);
    await page.mouse.move(b.x+220,b.y+260);
    await page.mouse.down();
    await page.mouse.move(b.x+220+dx,b.y+260+dy,{steps:5});
    await page.mouse.up();
    await selected(page,'[data-view='+view+']');
  }
});

test('inspect a plan, switch routes and use accessible keyboard controls',async ({page})=>{
  const first=page.locator('.main-dot').first();
  await first.focus();
  await page.setViewportSize({width:1250,height:842});
  await expect(first).toBeFocused();
  await expect(page.locator('#tip')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#breakdown')).toBeVisible();
  await expect(page.locator('#model-title')).not.toBeEmpty();
  await expect(page.locator('#model-body .explainer')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#more-plans').click();
  await page.locator('[data-only-plan=go]').click();
  await page.locator('.model-name').first().click();
  const active=page.locator('.break-table tr.current');
  await expect(active).toHaveCount(1);
  await expect(page.locator('.explainer')).toContainText('allowance');
  const next=page.locator('tr[data-route]:not(.current)').first();
  if (await next.count()) {
    const id=await next.getAttribute('data-route');
    await next.click();
    await expect(active).toHaveAttribute('data-route',id);
  }
  await page.locator('#breakdown .close').click();
  await page.locator('#how').click();
  await expect(page.locator('#method-body')).toContainText('CC BY 4.0');
  await page.keyboard.press('Escape');
});

test('calculator applies monthly volume, price unit, rate window and defaults',async ({page})=>{
  await page.locator('#pricing-button').click();
  await page.locator('[name=unit]').selectOption('input');
  await page.locator('[name=period]').selectOption('off');
  await page.locator('[value=monthly]').check();
  await page.locator('[name=amount]').fill('125');
  await page.getByRole('button',{name:'Apply settings'}).click();
  await expect(page.locator('#subtitle')).toContainText('125 million input');
  await expect(page.locator('#rate-info')).toContainText('Off-peak');
  await expect(page.locator('#drawing .axis').last()).toContainText('Monthly');
  await page.locator('#rate-info').click();
  await page.locator('#defaults').click();
  await page.locator('#settings [type=submit]').click();
  await expect(page.locator('#drawing .axis').last()).toContainText('coding task');
  await page.locator('#pricing-button').click();
  await page.locator('[name=unit]').selectOption('mix');
  await page.locator('#settings [type=submit]').click();
  await expect(page.locator('#drawing .axis').last()).toContainText('1M tokens');
});

test('heavy usage previews a workday preset and toggles the saved load',async ({page})=>{
  const shortcut=page.locator('#usage-shortcut');
  await shortcut.click();
  await expect(page.locator('#pricing')).toBeVisible();
  await expect(page.locator('[name=usage][value=heavy]')).toBeChecked();
  for(const [name,value] of Object.entries({spend:20,every:3,hours:8,days:5,basis:'tasks'}))
    await expect(page.locator('[name='+name+']')).toHaveValue(String(value));
  const preview=page.locator('#usage-preview');
  await expect(preview).toBeVisible();
  const initial=await preview.innerText();
  await page.locator('[data-spend="1000"]').click();
  await expect(page.locator('[name=spend]')).toHaveValue('1000');
  await expect(page.locator('[name=every]')).toHaveValue('0');
  await expect(preview).not.toHaveText(initial);
  await page.locator('#settings [type=submit]').click();
  await expect(page.locator('#price-label')).toHaveText('Heavy usage');
  await expect(page.locator('#drawing .axis').last()).toContainText('Effective cost per 1M tokens (USD)');
  await expect(page.locator('#usage-note')).toBeVisible();
  for(const col of ['bill','share','metered'])
    await expect(page.locator('#prices.heavy tbody [data-col='+col+']').first()).toBeVisible();
  await shortcut.click();
  await expect(page.locator('#price-label')).toHaveText('Pricing');
  await expect(page.locator('#rate-info')).toContainText('Full allowance');
  await expect(page.locator('#usage-note')).toBeHidden();
  await shortcut.click();
  await expect(page.locator('#price-label')).toHaveText('Heavy usage');
  await page.locator('#pricing-button').click();
  await expect(page.locator('[name=spend]')).toHaveValue('1000');
  await expect(page.locator('[name=every]')).toHaveValue('0');
});

test('shared heavy usage keeps the schedule, token basis and mix through reload',async ({page})=>{
  await page.goto('./#usage=heavy&start=2026-12-22&spend=20&every=3&hours=8&days=5&at=9&basis=each');
  await expect(page.locator('#price-label')).toHaveText('Heavy usage');
  await page.locator('#pricing-button').click();
  const more=page.locator('#price-more');
  if(!await more.evaluate(el=>el.open)) await more.locator('summary').click();
  await expect(more.locator('input[name=start]')).toHaveValue('2026-12-22');
  await expect(more.locator('select[name=at]')).toHaveValue('9');
  await more.locator('[name=period]').selectOption('off');
  await more.locator('[name=input]').fill('90');
  await more.locator('[name=cached]').fill('80');
  await page.locator('[name=basis]').selectOption('tokens');
  await page.locator('#settings [type=submit]').click();
  for(const part of ['usage=heavy','start=2026-12-22','basis=tokens']) expect(page.url()).toContain(part);
  await page.reload();
  await expect(page.locator('#usage-note')).toContainText(/token/i);
  await page.locator('.model-name').first().click();
  await expect(page.locator('#model-body .explainer')).toContainText(/token/i);
  await page.keyboard.press('Escape');
  await page.locator('#pricing-button').click();
  for(const [name,value] of Object.entries({basis:'tokens',start:'2026-12-22',at:9,period:'off',input:90,cached:80}))
    await expect(page.locator('[name='+name+']')).toHaveValue(String(value));
});

test('heavy usage supports a model basis on phones without changing raw API rates',async ({page})=>{
  await page.setViewportSize({width:320,height:740});
  await page.locator('[data-table=direct]').click();
  const raw=page.locator('#prices tbody tr').first();
  const rates=await raw.innerText();
  await page.locator('[data-table=picks]').click();
  await page.locator('#usage-shortcut').click();
  const basis=page.locator('[name=basis]');
  const key=await basis.locator('optgroup option').first().getAttribute('value');
  await basis.selectOption(key);
  await expect(page.locator('#usage-preview')).toContainText(/token/i);
  expect(await page.locator('#pricing').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.locator('#settings [type=submit]').click();
  await page.reload();
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('basis')).toBe(key);
  await expect(page.locator('#usage-note')).toBeVisible();
  await expect(page.locator('#prices.heavy tbody tr').first()).toBeVisible();
  expect(await page.locator('.table-box').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('[data-table=direct]').click();
  await expect(page.locator('#direct-note')).toBeVisible();
  expect(await raw.innerText()).toBe(rates);
});

test('scheduled attempts survive reload and expose window-limited capacity',async ({page})=>{
  await page.locator('#usage-shortcut').click();
  await page.locator('[name=basis]').selectOption('tasks');
  await page.locator('[name=spend]').fill('2');
  await expect(page.locator('#mix-controls')).toBeHidden();
  await page.locator('#settings [type=submit]').click();
  await page.reload();
  await expect(page.locator('#usage-note')).toContainText('attempts/mo');
  await expect(page.locator('[data-sort=cost]')).toContainText('Cost / task');
  await page.locator('[data-table=catalog]').click();
  const row=page.locator('#prices tbody tr').filter({hasText:'tasks/mo'}).first();
  await row.locator('.model-name').click();
  await expect(page.locator('#model-body')).toContainText('capacity without overflow');
  await expect(page.locator('#model-body')).toContainText('per task');
});

test('Arena plan estimates keep assumptions and pins across reload, reported medians and task schedules',async ({page})=>{
  await page.locator('#benchmark-button').click();
  await page.locator('[data-metric=arenaPlans]').click();
  await expect(page.locator('#drawing .axis').last()).toContainText('Arena task');
  await expect(page.locator('[data-view=space]')).toBeHidden();
  const row=page.locator('#prices tbody tr').first();
  await row.locator('[data-pin]').click();
  await row.locator('.model-name').click();
  await expect(page.locator('#model-body')).toContainText('Input and cache sensitivity');
  await page.keyboard.press('Escape');
  await page.getByText('Edit assumptions',{exact:true}).click();
  await page.locator('[name=arenaInput]').fill('0');
  await page.locator('[name=arenaCached]').fill('80');
  await page.locator('#settings [type=submit]').click();
  await page.reload();
  await expect(page.locator('#benchmark-guide')).toContainText('0 assumed input tokens/task (80% cached)');
  await page.getByText('Reported medians',{exact:true}).click();
  await expect(page.locator('.compare-row')).toHaveCount(1);
  await page.getByText('Estimate plan costs',{exact:true}).click();
  await expect(page.locator('.compare-row')).toContainText('out/task');
  await page.locator('#usage-shortcut').click();
  await expect(page.locator('[name=basis]')).toHaveValue('tasks');
  await page.locator('[name=spend]').fill('2');
  await page.locator('#settings [type=submit]').click();
  await page.reload();
  await expect(page.locator('#usage-note')).toContainText('attempts/mo');
  await page.setViewportSize({width:320,height:740});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('Agent Arena task medians support cost, volume, search, pins and switching back',async ({page})=>{
  await page.locator('#benchmark-button').click();
  await page.locator('[data-metric=arenaTasks]').click();
  await expect(page.locator('#pricing-button')).toBeHidden();
  await expect(page.locator('#drawing .axis').last()).toContainText('Arena median cost');
  await page.locator('[data-view=volume]').click();
  await expect(page.locator('#drawing .axis').last()).toContainText('Median output');
  await page.locator('[data-table=catalog]').click();
  const row=page.locator('#prices tbody tr').first();
  const name=await row.locator('.model-name').innerText();
  await page.locator('#search').fill(name);
  await row.locator('[data-pin]').click();
  await row.locator('.model-name').click();
  await expect(page.locator('#model-body')).toContainText('separate medians');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('.compare-row')).toHaveCount(1);
  await selected(page,'[data-view=volume]');
  await page.setViewportSize({width:320,height:740});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('#benchmark-button').click();
  await page.locator('[data-metric=coding]').click();
  await expect(page.locator('#pricing-button')).toBeVisible();
  await expect(page.locator('#drawing .axis').last()).toContainText('coding task');
});

test('Pi compares repriced builds with observed pass rates independently of LiveBench',async ({page})=>{
  await page.locator('#benchmark-button').click();
  await page.locator('[data-metric=runs]').click();
  await page.locator('[data-filter=all]').click();
  await expect(page.locator('#benchmark-guide')).toContainText('60 builds');
  await page.reload();
  await expect(page.locator('#drawing .axis').first()).toContainText('Build pass rate');
  await expect(page.locator('#prices tbody').first()).toContainText('/pass');
  await page.locator('.model-name').first().click();
  await expect(page.locator('#model-body')).toContainText('Pass rate: 98.3%');
  await expect(page.locator('#model-body')).toContainText('Mean tokens per attempt');
});

test('an imported cohort offers separate efforts and cost per observed success',async ({page})=>{
  const model=await page.evaluate(()=>JSON.parse(document.querySelector('#snapshot').textContent)
    .opencode.offers.find(o=>o.plan==='go' && o.allowance && o.output>0).key);
  const attempts=[true,false].map((passed,i)=>({id:String(i),input:50000,cache:0,output:2000,reasoning:1000,seconds:10,passed}));
  const runs=measuredRuns({benchmark:'Fixture',release:'1',harness:'CLI',runs:[
    {model,effort:'low',attempts},
    {model,effort:'high',attempts:attempts.map(a=>({...a,reasoning:20000,seconds:30,passed:true}))}
  ]});
  await page.route('**/*',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace(/(id="snapshot"[^>]*>)([^<]+)/,
      (_,tag,json)=>tag+JSON.stringify({...JSON.parse(json),runs}).replaceAll('<','\\u003c'));
    await route.fulfill({response,body});
  });
  await page.reload();
  await page.locator('#benchmark-button').click();
  await page.locator('[data-metric=runs]').click();
  await expect(page.locator('.main-dot')).toHaveCount(2);
  await page.locator('.model-name').filter({hasText:'(low)'}).click();
  await expect(page.locator('#model-body')).toContainText('Pass rate: 50%');
  await expect(page.locator('#model-body')).toContainText('cost per success');
  await expect(page.locator('#model-body')).not.toContainText(/NaN|undefined/);
});

test('select independent benchmarks and keep token prices unchanged',async ({page})=>{
  const labels={agent:'Agent Arena',webdev:'WebDev Arena',text:'Text Arena',epoch:'Epoch Capabilities Index'};
  for (const [id,label] of Object.entries(labels)) {
    await page.locator('#benchmark-button').click();
    await expect(page.locator('[data-metric='+id+'] .coverage')).toHaveText(/[1-9]\d* models/);
    await page.locator('[data-metric='+id+']').click();
    await expect(page.locator('#drawing .axis').first()).toContainText(label);
    await expect(page.locator('#drawing .axis').last()).toContainText('1M tokens');
    await expect(page.locator('#drawing .gridtext').first()).toBeVisible();
    await expect(page.locator('.main-dot').first()).toBeVisible();
    await expect(page.locator('#rate-info')).toContainText('75% input');
  }
  await page.reload();
  await selected(page,'[data-metric=epoch]');
  await page.locator('.model-name').first().click();
  await expect(page.locator('[data-assessment=epoch]')).toBeVisible();
  await expect(page.locator('#model-body')).toContainText('Token mix');
  const next=page.locator('.other-score:not([aria-pressed=true])').first();
  if (await next.count()) {
    const id=await next.getAttribute('data-assessment');
    await next.click();
    await selected(page,'[data-metric='+id+']');
    await expect(page.locator('#breakdown')).toBeHidden();
  }
});

test('custom mix and cached input survive sharing a view',async ({page})=>{
  await page.locator('#pricing-button').click();
  await page.locator('[name=unit]').selectOption('mix');
  await page.locator('[name=input]').fill('90');
  await page.locator('[name=cached]').fill('80');
  await expect(page.locator('#mix-hint')).toContainText('720,000 cached');
  await page.locator('#settings [type=submit]').click();
  await page.reload();
  await expect(page.locator('#rate-info')).toContainText('90% input (80% cached), 10% output');
  await page.locator('.model-name').first().click();
  await expect(page.locator('.explainer')).toContainText('72% ×');
  await expect(page.locator('.explainer')).toContainText('18% ×');
});

test('unscored models remain searchable, table can sort and recover from empty search',async ({page})=>{
  await page.locator('#search').focus();
  await page.locator('#search').fill('No Model Like 129843');
  await expect(page.locator('#noresults')).toBeVisible();
  await page.locator('#all-offers').click();
  await expect(page.locator('#noresults')).toBeHidden();
  await page.locator('[data-sort=multiplier]').click();
  await expect(page.locator('th[data-col=multiplier]')).toHaveAttribute('aria-sort','descending');
  const queries=page.locator('.model-name');
  const name=await queries.first().textContent();
  await page.locator('#search').fill(name);
  await expect(queries.first()).toBeVisible();
  await queries.first().click();
  await expect(page.locator('#model-body')).toContainText('USD per 1M tokens');
  await expect(page.locator('#model-body')).toContainText('Direct API');
  await page.keyboard.press('Escape');
  await page.locator('#search').fill('');
  const count=await queries.count();
  await page.locator('#more').click();
  expect(await queries.count()).toBeGreaterThan(count);
});

test('pick several models, compare prices without inventing scores and share only the picks',async ({page})=>{
  await page.goto('./#unit=mix');
  const data=await page.evaluate(()=>JSON.parse(document.querySelector('#snapshot').textContent));
  const offers=[...data.opencode.offers,...data.command.offers,...data.openkodo.offers];
  const scored=offers.filter(o=>data.bench.releases[0].scores[o.key]?.coding!=null && o.output>0);
  const pending=offers.filter(o=>!data.bench.releases[0].scores[o.key]?.coding && o.output>0);
  const a=scored.find(o=>o.key==='minimax-m-4')||scored[0];
  const b=scored.find(o=>o.key==='kimi-k-3-1-pro')||scored.find(o=>o.key!==a.key);
  const c=pending.find(o=>o.key==='subq-savant-1-5')||pending[0];
  const old=await page.locator('#npicks').textContent();
  await page.keyboard.press('/');
  await expect(page.locator('#find-model')).toBeFocused();
  for (const m of [a,b,c]) {
    await page.locator('#find-model').fill(m.name);
    await page.locator('#model-list [data-pick="'+m.key+'"]').click();
    await expect(page.locator('#find-model')).toHaveValue('');
  }
  await page.locator('#finish-picks').click();
  await expect(page.locator('.compare-row')).toHaveCount(3);
  await expect(page.locator('.compare-row').last()).toContainText('No score');
  await expect(page.locator('.compare-row .pin-cost').last()).toContainText('/1M');
  await expect(page.locator('.pinned-dot')).toHaveCount(2);
  await expect(page.locator('#npicks')).toHaveText(old);
  await page.locator('#only-pinned').check();
  await expect(page.locator('.marker')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('#only-pinned')).toBeChecked();
  await expect(page.locator('#pin-rows .compare-row')).toHaveCount(3);
  await page.locator('.compare-row [data-inspect]').last().click();
  await expect(page.locator('#model-title')).toContainText('' + c.name);
  await page.keyboard.press('Escape');
  await page.locator('#clear-pins').click();
  await expect(page.locator('#pinned')).toBeHidden();
  await page.locator('#search').fill(a.name);
  await page.locator('[data-pin="'+a.key+'"]').first().click();
  await expect(page.locator('.compare-row')).toHaveCount(1);
  await expect(page.locator('#breakdown')).toBeHidden();
});

test('select more plans individually, compare a subset and handle metered membership',async ({page})=>{
  await page.locator('#more-plans').click();
  await page.locator('[data-only-plan=pro]').click();
  await expect(page.locator('.main-dot.pro').first()).toBeVisible();
  await page.locator('#more-plans').click();
  await page.locator('#select-none').click();
  await expect(page.locator('#apply-plans')).toBeDisabled();
  for (const id of ['max10','max20','kpro','klite']) await page.locator('#plan-list input[value='+id+']').check();
  await page.locator('#apply-plans').click();
  await expect(page.locator('.main-dot:not(.max10,.max20,.kpro,.klite)')).toHaveCount(0);
  await page.locator('#more-plans').click();
  await page.locator('[data-only-plan=moat]').click();
  await expect(page.locator('#empty')).toContainText('MOAT');
  await page.locator('#reset-empty').click();
  await page.locator('#settings [type=submit]').click();
  await expect(page.locator('.main-dot.moat').first()).toBeVisible();
  await page.locator('.model-name').first().click();
  await expect(page.locator('#model-body .explainer')).toContainText('membership');
});

test('direct rates expose official prices, tier details and missing versions independently of user mix',async ({page})=>{
  const data=await page.evaluate(()=>JSON.parse(document.querySelector('#snapshot').textContent));
  const catalogs=[data.opencode,data.command,data.commandPlans,data.openkodo];
  const all=[...new Map(catalogs.flatMap(p=>p.offers).map(r=>[r.key,r])).values()];
  const refs=Object.values(data).filter(x=>x?.vendor && x?.rates);
  const verified=new Set(refs.flatMap(x=>Object.keys(x.rates)));
  const chosen=all.find(r=>data.directOpenAI.rates[r.key]?.tiers.length>1);
  const unknown=all.find(r=>!verified.has(r.key) && !r.free);
  await page.locator('[data-table=direct]').click();
  await expect(page.locator('#direct-note')).toBeVisible();
  await expect(page.locator('#nraw')).toHaveText(String(all.filter(r=>verified.has(r.key)).length));
  await page.locator('#search').fill(chosen.name);
  const row=page.locator('#prices tbody tr').filter({has:page.locator('[data-pin="'+chosen.key+'"]')});
  await expect(row).toHaveCount(1);
  await expect(row.locator('[data-col=vendor] a')).toHaveAttribute('href',data.directOpenAI.page);
  const raw=data.directOpenAI.rates[chosen.key].tiers[0];
  const rate=k=>row.locator('[data-col='+k+']').textContent();
  expect(parseFloat((await rate('input')).slice(1))).toBe(raw.input);
  expect(parseFloat((await rate('output')).slice(1))).toBe(raw.output);
  const snapshot=await row.innerText();
  await page.locator('#pricing-button').click();
  await page.locator('[name=unit]').selectOption('mix');
  await page.locator('[name=input]').fill('33');
  await page.locator('[name=cached]').fill('80');
  await page.locator('#settings [type=submit]').click();
  expect(await row.innerText()).toBe(snapshot);
  await row.locator('.model-name').click();
  await expect(page.locator('#model-body h3').first()).toContainText('Direct API');
  await expect(page.locator('.official tr.applied-tier')).toHaveCount(1);
  await expect(page.locator('.official tr:not(.rate-note)')).toHaveCount(data.directOpenAI.rates[chosen.key].tiers.length+1);
  await page.keyboard.press('Escape');
  if(unknown){
    await page.locator('#search').fill(unknown.name);
    const absent=page.locator('#prices tbody tr').filter({has:page.locator('[data-pin="'+unknown.key+'"]')});
    await expect(absent.locator('[data-col=vendor]')).toHaveText('Unknown');
    await expect(absent.locator('[data-col=input]')).toHaveText('—');
    await absent.locator('.model-name').click();
    await expect(page.locator('#model-body')).toContainText('Unknown for this exact model');
    await page.keyboard.press('Escape');
  }
  await page.reload();
  await selected(page,'[data-table=direct]');
  for(const width of [320,375,768,905,1050,1280]){
    await page.setViewportSize({width,height:815});
    expect(await page.locator('.table-box').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'raw table at '+width).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page at '+width).toBe(true);
  }
});

test('Games & 3D covers game coding, visual design and independent 3D tasks', async({page})=>{
  const guide=page.locator('#benchmark-guide');
  const axes={gamedev:'GameDevBench',gamecraft:'GameCraft',grail:'Three.js',frontier3d:'Frontier3DBench',
    graphics:'Graphics & physics',studio3d:'Blender',screenshot:'Image-to-WebDev'};
  for(const [id,label] of Object.entries(axes)){
    await page.locator('#benchmark-button').click();
    if(id==='gamedev') await page.locator('[data-topic=games]').click();
    await selected(page,'[data-topic=games]');
    await expect(page.locator('#more-3d a')).toHaveCount(2);
    const option=page.locator('[data-metric='+id+']');
    await expect(option.locator('.coverage')).toHaveText(/[1-9]\d* models/);
    await option.click();
    await expect(guide.locator('a')).toHaveAttribute('href',/^https:\/\//);
    await expect(page.locator('#drawing .axis').first()).toContainText(label);
    await expect(page.locator('.main-dot').first()).toBeVisible();
    await expect(page.locator('#rate-info')).toContainText('75% input');
    if(id==='grail') await expect(guide).toContainText('Small sample');
    if(id==='graphics') {
      await guide.locator('[data-part=webgl]').click();
      await expect(guide).toContainText('Completed runs only');
      await expect(page.locator('#drawing .axis').first()).toContainText('WebGL 2');
    }
    if(id==='studio3d') await expect(page).not.toHaveURL(/part=/);
  }
  await page.locator('#benchmark-button').click();
  await page.locator('[data-topic=core]').click();
  await page.locator('[data-metric=coding]').click();
  await expect(guide).toBeHidden();
});

test('3D subscores survive sharing, keep pricing and never substitute a missing result',async({page})=>{
  const keys=await page.evaluate(()=>{
    const data=JSON.parse(document.querySelector('#snapshot').textContent);
    const models=data.opencode.offers.concat(data.openkodo.offers,data.command.offers).filter(o=>o.output>0);
    return [true,false].map(exists=>models.find(o=>!!data.frontier3d.scores[o.key]===exists).key);
  });
  await page.goto('./#metric=frontier3d&period=off&pins='+keys.join(','));
  await expect(page.locator('.compare-row')).toHaveCount(2);
  const prices=await page.locator('.pin-cost').allTextContents();
  const guide=page.locator('#benchmark-guide');
  for(const id of ['objects','scenes','worlds']){
    await guide.locator('[data-part='+id+']').click();
    await selected(page,'[data-part='+id+']');
    expect(await page.locator('.pin-cost').allTextContents()).toEqual(prices);
    await expect(page.locator('.compare-row').last()).toContainText('No score');
    const score=await page.evaluate(([key,part])=>JSON.parse(document.querySelector('#snapshot').textContent)
      .frontier3d.scores[key].parts[part],[keys[0],id]);
    await expect(page.locator('.compare-row').first()).toContainText(score.toFixed(1));
  }
  await page.reload();
  await selected(page,'[data-part=worlds]');
  await expect(guide).toContainText('15 tasks');
  await page.locator('.compare-row [data-inspect]').first().click();
  await expect(page.locator('[data-assessment=frontier3d]')).toContainText('Worlds');
  await page.keyboard.press('Escape');
  await page.locator('[data-view=space]').click();
  await expect(guide).toContainText('Speed from LiveBench coding');
  await page.locator('[data-view=fast]').click();
  await expect(guide).toBeHidden();
  await page.locator('[data-view=value]').click();
  await selected(page,'[data-part=worlds]');
  await page.locator('[data-view=fast]').click();
  await page.locator('#benchmark-button').click();
  await expect(page.locator('#coverage')).toContainText('opens Cost vs. score');
  await page.locator('[data-metric=graphics]').click();
  await selected(page,'[data-view=value]');
  await page.goto('./#metric=frontier3d&part=constructor');
  await selected(page,'[data-part=""]');
});

test('missing speed offers a dated comparison or the same picks with cost and score',async({page})=>{
  const sample=await page.evaluate(()=>{
    const data=JSON.parse(document.querySelector('#snapshot').textContent);
    const prices=data.command.offers.filter(r=>r.output>0 && !r.free && r.plan==='goat' && r.allowance>0);
    for(const {key} of prices) {
      if(!Number.isFinite(data.gamecraft.scores[key]?.parts?.mechanics)) continue;
      const releases=data.bench.releases;
      const without=releases.find(r=>!r.scores[key]?.seconds);
      const withTime=releases.find(r=>r.scores[key]?.seconds && r.scores[key].tokens);
      if(without && withTime) return {key,missing:without.release,available:withTime.release};
    }
  });
  test.skip(!sample,'All stored releases have identical timing coverage for this cohort');
  await page.setViewportSize({width:360,height:760});
  await page.goto('./#metric=gamecraft&part=mechanics&view=space&plans=goat&only=1&input=85&pins='+
    sample.key+'&release='+sample.missing);
  const empty=page.locator('#empty');
  await expect(empty).toContainText('No speed data for the scored models');
  const price=await page.locator('.pin-cost').innerText();
  await expect(page.locator('#other-timing')).toContainText('1 timed model');
  await page.locator('#reset-empty').click();
  await selected(page,'[data-view=value]');
  await selected(page,'[data-part=mechanics]');
  await expect(page.locator('#only-pinned')).toBeChecked();
  await expect(page.locator('.pin-cost')).toHaveText(price);
  await expect(page.locator('.main-dot')).toHaveCount(1);
  await page.locator('[data-view=space]').click();
  await page.locator('#other-timing').click();
  await selected(page,'[data-view=space]');
  await expect(empty).toBeHidden();
  await expect(page.locator('.main-dot')).toHaveCount(1);
  await expect(page.locator('#benchmark-guide')).toContainText(sample.available.slice(0,4));
  await expect(page.locator('.pin-cost')).toHaveText(price);
  await page.reload();
  await expect(page.locator('.main-dot')).toHaveCount(1);
  await selected(page,'[data-part=mechanics]');
  await expect(page).toHaveURL(/plans=goat/);
  await expect(page).toHaveURL(/input=85/);
});

test('game filters work on narrow phones and keep their keyboard focus',async({page})=>{
  await page.setViewportSize({width:320,height:640});
  await page.locator('#benchmark-button').click();
  await page.locator('[data-topic=games]').click();
  const fits=selector=>page.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1);
  expect(await fits('#benchmarks')).toBe(true);
  await page.locator('[data-metric=gamecraft]').click();
  for (const id of ['mechanics','depth','visuals','art']){
    const button=page.locator('[data-part='+id+']');
    await button.press('Enter');
    await expect(button).toBeFocused();
    await selected(page,'[data-part='+id+']');
    expect(await fits('body')).toBe(true);
    expect(await fits('#benchmark-guide')).toBe(true);
    await expect(page.locator('.main-dot').first()).toBeVisible();
  }
  await page.locator('[data-part=""]').click();
  await expect(page).not.toHaveURL(/part=/);
});

test('Nexus and RouterPlus show the applicable billing assumptions',async({page})=>{
  for(const [plan,rule] of [['npro','five-hour limit is unpublished'],['rpass','prepaid overflow']]) {
    await page.locator('#more-plans').click();
    await page.locator('[data-only-plan='+plan+']').click();
    await page.locator('[data-table=catalog]').click();
    await page.locator('#prices tbody .model-name').first().click();
    await expect(page.locator('#model-body')).toContainText(rule);
    await expect(page.locator('#model-body')).not.toContainText(/NaN|undefined/);
    await page.keyboard.press('Escape');
  }
});

test('Vercel passes and fixed-rate comparisons survive sharing and expose cap rules',async({page})=>{
  await page.locator('[data-plan=vercel]').click();
  await page.locator('#benchmark-button').click();
  await page.locator('[data-metric=arenaPlans]').click();
  await page.locator('#pricing-button').click();
  await page.locator('[name=period]').selectOption('fixed');
  await page.locator('#settings [type=submit]').click();
  await page.reload();
  await selected(page,'[data-plan=vercel]');
  await expect(page.locator('#rate-info')).toContainText('Fixed rates only');
  await expect(page.locator('.main-dot.vpass').first()).toBeVisible();
  await page.locator('#prices tbody .model-name').first().click();
  await expect(page.locator('#model-body')).toContainText('Token Pass-only key');
  await expect(page.locator('#model-body a[href*="/ai-gateway/token-pass"]').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#more-plans').click();
  await page.locator('[data-only-plan=vplus]').click();
  await page.locator('#prices tbody .model-name').first().click();
  await expect(page.locator('#model-body')).toContainText('No five-hour cap');
  await expect(page.locator('#model-body')).not.toContainText(/NaN|undefined/);
});

test('MiMo plans use credits with their own cap, source and separate direct rates',async({page})=>{
  await page.locator('[data-plan=mimo]').click();
  await expect(page.locator('#empty')).toContainText('Task token breakdown unavailable');
  await page.locator('#reset-empty').click();
  await selected(page,'[data-plan=mimo]');
  await page.locator('[data-table=catalog]').click();
  const row=page.locator('#prices tbody tr').first();
  await expect(row.locator('[data-col=capacity]')).toContainText('B cr/mo');
  await row.locator('.model-name').click();
  await expect(page.locator('.explainer')).toContainText('Credits per token');
  await expect(page.locator('.explainer')).toContainText('service stops');
  await expect(page.locator('#model-body a[href*="/price/token-plan"]').first()).toBeVisible();
  await expect(page.locator('#model-body a[href*="/price/pay-as-you-go"]').first()).toBeVisible();
  await expect(page.locator('#model-body')).not.toContainText(/NaN|undefined/);
  await page.keyboard.press('Escape');
  await page.goto('./#plans=mlite&quantity=100000&table=catalog&unit=mix');
  await expect(page.locator('#prices tbody tr').first()).toContainText('Over quota');
  await expect(page.locator('#empty')).toContainText('Monthly quota exceeded');
  await page.locator('#reset-empty').click();
  await expect(page.locator('[name=amount]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#drawing .marker')).toHaveCount(0);
});

test('direct and reseller APIs can be compared together or separately',async({page})=>{
  for(const group of ['direct','api']) {
    await page.locator('[data-plan=all]').click();
    await page.locator('[data-plan='+group+']').click();
    await selected(page,'[data-plan='+group+']');
    await expect(page.locator('.main-dot.'+group).first()).toBeVisible();
    await expect(page.locator('.marker:not(.'+group+')')).toHaveCount(0);
    await page.locator('.model-name').first().click();
    await expect(page.locator('#breakdown .explainer')).toContainText('no subscription fee');
    await page.keyboard.press('Escape');
  }
  await page.locator('[data-plan=direct]').click();
  await selected(page,'[data-plan=api]');
  await selected(page,'[data-plan=direct]');
  await page.locator('[data-filter=all]').click();
  await expect(page.locator('.marker:not(.direct,.api)')).toHaveCount(0);
  await expect(page.locator('.marker.direct').first()).toBeVisible();
  await expect(page.locator('.marker.api').first()).toBeVisible();
});

test('light/dark, share state and download work without client API requests',async ({page})=>{
  await page.locator('#theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  expect(download.suggestedFilename()).toMatch(/^plan-frontier-.*json$/);
  const foreign=await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.startsWith('http') && new URL(e.name).origin!==location.origin).map(e=>e.name));
  expect(foreign).toEqual([]);
});

test('narrow and wide layouts have no horizontal overflow or overlapping captions',async ({page})=>{
  for (const width of [320,360,390,412,620,650,768,820,950,956,1024,1151,1201,1366,1920]) {
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
    const metrics=await page.evaluate(()=>{
      const boxes=[...document.querySelectorAll('.caption rect')].map(e=>e.getBoundingClientRect());
      const cross=boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top));
      return {wide:document.documentElement.scrollWidth>innerWidth, cross,
        cropped:['.chart-top','.table-box','.plans'].filter(s=>{const e=document.querySelector(s);return e.scrollWidth>e.clientWidth+1;})};
    });
    const buttons=await page.locator('#plans .plan').evaluateAll(items=>items.map(b=>[b.clientWidth,b.scrollWidth]));
    expect(buttons.every(([w,s])=>s<=w+1),'plan controls at '+width).toBe(true);
    const widths=buttons.slice(1,-3).map(([w])=>w);
    expect(Math.max(...widths)-Math.min(...widths),'provider widths at '+width).toBeLessThanOrEqual(1);
    expect(metrics,'width '+width).toEqual({wide:false,cross:false,cropped:[]});
    await page.locator('[data-table=catalog]').click();
    expect(await page.locator('.table-box').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'all prices width '+width).toBe(true);
    await page.locator('[data-table=picks]').click();
  }
});

test('phone controls work by touch',async ({browser,baseURL})=>{
  const mobile=await browser.newPage({baseURL,viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await mobile.goto('./');
  await mobile.locator('#more-plans').tap();
  await mobile.locator('[data-only-plan=plus]').tap();
  await expect(mobile.locator('.main-dot').first()).toBeVisible();
  await mobile.locator('#in').tap();
  await expect(mobile.locator('#plot')).toHaveAttribute('data-zoom','1.50');
  await mobile.locator('#reset').tap();
  await atRest(mobile);
  await mobile.locator('.caption').first().tap();
  await expect(mobile.locator('#breakdown')).toBeVisible();
  await mobile.locator('#breakdown .close').tap();
  await mobile.locator('[data-view=space]').tap();
  await expect(mobile.locator('#drawing polygon, #empty:not([hidden])')).toBeVisible();
  if(await mobile.locator('#best').isVisible()){
    await mobile.locator('#best button').first().tap();
    await expect(mobile.locator('.trace.traced')).toHaveCount(1);
    expect(await mobile.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
    await mobile.locator('#reset').tap();
    await mobile.locator('.caption').first().tap();
    await expect(mobile.locator('.trace-link')).toBeVisible();
    await mobile.locator('.trace-link').tap();
    await expect(mobile.locator('#breakdown')).toBeVisible();
    await mobile.locator('#breakdown .close').tap();
  }
  await mobile.locator('[data-view=value]').tap();
  await mobile.locator('#benchmark-button').tap();
  await mobile.locator('[data-metric=agent]').tap();
  await expect(mobile.locator('#benchmark-label')).toContainText('Agent Arena');
  await mobile.close();
});
