import { escape as esc, icon } from './ui.js';

export function raw(value) {
  return value==null ? 'Unknown' : '$'+value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:10});
}

export const rateColumns = [['name','Model'],['vendor','Provider'],['tier','Tier'],
  ['input','Input'],['cache','Cache read'],['output','Output']];

export function officialRows(catalog,selection) {
  return [...new Set(selection.rows.map(row=>row.key))].map(key=>{
    const rows=catalog.byKey.get(key);
    return rows.find(r=>r.vendor) || catalog.compared.get(key).row;
  });
}

export function rawRow(data,r,i,pin) {
  const link=r.vendor ? '<a target="_blank" rel="noopener" href="'+esc(data[r.sourceId].page)+
    '" aria-label="Official '+esc(r.vendor)+' API pricing">'+esc(r.vendor)+' ↗</a>' : 'Unknown';
  const tier=r.vendor ? esc(r.tier)+(r.tiers.length>1?' <small>+'+(r.tiers.length-1)+' more</small>':'') : '—';
  const amount=k=>'<td data-col="'+k+'">'+(r.vendor?raw(r[k]):'—')+'</td>';
  return '<tr data-row="'+i+'" class="'+(r.vendor?'':'unverified')+'"><td data-col="name"><span class="model-cell">'+pin+
    '<button class="model-name">'+esc(r.name)+'</button></span>'+
    '<small class="raw-mobile">'+link+(r.vendor?' · '+esc(r.tier):'')+'</small></td>'+
    '<td data-col="vendor">'+link+'</td><td data-col="tier">'+tier+'</td>'+
    amount('input')+amount('cache')+amount('output')+'<td>'+icon('chevron',15)+'</td></tr>';
}

export function directDetail(data,rows) {
  const offer=rows.find(r=>r.vendor);
  const title='<h3>Direct API · USD per 1M tokens</h3>';
  if (!offer) return title+'<p class="fineprint">Unknown for this exact model. Subscription and reseller rates are listed separately.</p>';
  const src=data[offer.sourceId];
  const body=offer.tiers.map(t=>{
    const current=t.tier===offer.tier;
    const prices='<tr'+(current?' class="applied-tier"':'')+'><td>'+esc(t.tier)+
      (current&&offer.tiers.length>1?'<small>Active rate</small>':'')+'</td><td>'+raw(t.input)+'</td><td>'+raw(t.cache)+'</td><td>'+raw(t.output)+'</td></tr>';
    const details=[];
    if(t.write) details.push('Cache writes · '+Object.entries(t.write).map(([time,rate])=>esc(time)+' '+raw(rate)).join(' / '));
    if(t.note) details.push(esc(t.note));
    if(t.until && Date.parse(t.until)<=Date.now()) details.push('Ended');
    return prices+(details.length?'<tr class="rate-note"><td colspan="4">'+details.join(' · ')+'</td></tr>':'');
  }).join('');
  return title+'<p class="fineprint"><a target="_blank" rel="noopener" href="'+esc(src.page)+'">'+esc(src.vendor)+
    ' pricing ↗</a> · '+esc(offer.directId)+' · <span class="as-of">Checked '+esc(src.checked.slice(0,10))+'</span>'+
    (data.stale.includes(offer.sourceId)?' · Last check failed':'')+'</p>'+
    '<div class="break-table official"><table><thead><tr><th>Tier</th><th>Input</th><th>Cache read</th><th>Output</th></tr></thead>'+
    '<tbody>'+body+'</tbody></table></div>';
}
