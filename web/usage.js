import { activeTier, isPeak, mimoOffPeak, mixedRate } from './token-rates.js';
import { adjustedTask } from './workload.js';

const HOUR=3600000;
const rounded=n=>Number(n.toPrecision(14));

export function coverage(share) {
  if (!Number.isFinite(share)) return '—';
  if (share>0 && share<.01) return '<1%';
  if (share<1 && share>.99) return '>99%';
  return (share*100).toLocaleString('en-US',{maximumFractionDigits:1})+'%';
}
const total=items=>items.reduce((sum,v)=>sum+v,0);

export const defaultUsage = (now=new Date()) => ({
  basis:'each', spend:20, every:3, hours:8, days:5, start:now.toISOString().slice(0,10), at:9
});

// Every heavy link records the cycle date so opening it later keeps the same schedule.
export function readUsage(params,now=new Date()) {
  if(params.get('usage')!=='heavy') return null;
  const load=defaultUsage(now);
  for(const [k,min,max] of [['spend',0.000001,1000000],['hours',1,24],['days',1,7],['at',0,23],['every',0,24]]) {
    const raw=params.get(k),value=Number(raw);
    if(raw && Number.isFinite(value) && value>=min && value<=max && (k==='spend' || Number.isInteger(value))) load[k]=value;
  }
  const basis=params.get('basis');
  if (/^[a-z0-9][a-z0-9-]{0,150}$/.test(basis||'')) load.basis=basis;
  const start=params.get('start');
  if (/^20\d\d-\d\d-\d\d$/.test(start||'') && Number.isFinite(Date.parse(start)) &&
      new Date(start).toISOString().startsWith(start)) load.start=start;
  return load;
}

export function writeUsage(params,load) {
  if (!load) return;
  params.set('usage','heavy');
  const defaults=defaultUsage();
  for(const [key,value] of Object.entries(load)) {
    if(key==='start' || value!==defaults[key]) params.set(key,value);
  }
}

// A billing month ends on the corresponding date, clamped at month-end.
// Shifts start Monday through the selected weekday. A shift can cross midnight.
export function billingCycle(load,period='auto',holidays=[]) {
  const {start,at,hours,days,every,spend}=load;
  const origin=new Date(Date.parse(start)+at*HOUR);
  const end=new Date(origin);
  end.setUTCMonth(end.getUTCMonth()+2,0);
  end.setUTCDate(Math.min(origin.getUTCDate(),end.getUTCDate()));
  const slots=[];
  for (let offset=0;offset<(end-origin)/HOUR;offset+=24) {
    const day=new Date(+origin+offset*HOUR);
    if ((day.getUTCDay()+6)%7>=days) continue;
    for(let h=offset;h<offset+hours;h++) {
      const date=new Date(+origin+h*HOUR);
      const peak=period==='auto'?isPeak(date):period==='peak';
      slots.push({h,date,peak,
        holiday:period==='auto' && peak && holidays.includes(date.toISOString().slice(0,10)),
        night:period==='auto'?mimoOffPeak(date):!peak,
        // 1970-01-01 was a Thursday. OpenCode resets at Monday 00:00 UTC.
        week:Math.floor((date.getTime()/HOUR+72)/168)});
    }
  }
  const perHour=spend/(every || hours);
  return {slots,origin,end,perHour,workdays:slots.length/hours,amount:rounded(slots.length*perHour)};
}

// Units are attempts or millions of tokens. For a uniform task pace, the
// tightest window's budget / sum of hourly prices bounds attempts per hour.
// Each slot contains an even hour of work. A binding cap can split that hour
// between the plan and its matching metered route at a different token price.
export function meter(slots,volumes,rates,overage,limits) {
  const {five,week,month,clock}=limits;
  let fiveEnd=-1,weekEnd=-1,weekKey,shortLeft=0,weekLeft=0,left=month;
  let covered=0,overflow=0,first=null;
  let shortPrice=0,weekPrice=0,pace=month/total(rates),unavailable;
  const mostUsed={five:0,week:0,month:0};
  const blocked={five:0,week:0,month:0};
  for (let i=0;i<slots.length;i++) {
    const slot=slots[i],h=slot.h;
    if(h>=fiveEnd){
      fiveEnd=(clock==='fixed'?Math.floor(h/5)*5:h)+5;
      shortLeft=five;
      shortPrice=0;
    }
    if(clock==='monday'?weekKey!==slot.week:h>=weekEnd){
      weekKey=slot.week;
      weekEnd=(clock==='fixed'?Math.floor(h/168)*168:h)+168;
      weekLeft=week;
      weekPrice=0;
    }
    const units=volumes[i],rate=rates[i],demand=units*rate;
    shortPrice+=rate;
    weekPrice+=rate;
    pace=Math.min(pace,five/shortPrice,week/weekPrice);
    const available=Math.min(left,weekLeft,shortLeft);
    const used=Math.min(available,demand);
    const extra=Math.max(0,demand-used)/rate;
    // Attribute each overflow token only once, preferring the longest binding cap.
    if (extra>units*1e-10) {
      const cause=left===available?'month':weekLeft===available?'week':'five';
      first??={cause,elapsed:h+used/demand,worked:i+used/demand};
      blocked[cause]+=extra;
      if(limits.hardCap || clock==='credits' || !overage?.[i]) unavailable=limits.hardCap || clock==='credits'?'Over quota':'Top-up rate unknown';
      else overflow+=extra*overage[i];
    }
    covered+=used/rate;
    shortLeft-=used;
    weekLeft-=used;
    left-=used;
    if(Number.isFinite(five)) mostUsed.five=Math.max(mostUsed.five,five-shortLeft);
    if(Number.isFinite(week)) mostUsed.week=Math.max(mostUsed.week,week-weekLeft);
    mostUsed.month+=used;
  }
  const capacity=rounded(pace*slots.length);
  if(unavailable) return {unavailable,first,capacity,covered,blocked,mostUsed};
  return {covered,blocked,first,capacity,overflow:rounded(overflow),used:rounded(mostUsed.month),mostUsed};
}

function limitsFor(row,source,name) {
  if(row.credits) return {month:row.credits,five:Infinity,week:Infinity,clock:'credits'};
  const month=row.allowance;
  const shares=source.planWindows?.[row.plan] || source.windows;
  const [five,week]=source.maxCaps?.[row.plan] || shares?.map(f=>f===null?Infinity:f*month) || [];
  if(!month || !five || !week) return;
  if(name==='routerplus') return {month,five,week,clock:'monthly'};
  if(row.hardCap) return {month,five,week,hardCap:true,clock:Number.isFinite(five)?'firstFive':'monthly'};
  return {month,five,week,clock:name==='openkodo'?'fixed':name==='opencode'?'monday':'first'};
}

function slotPrices(row,slots,state,data,plan) {
  const price=offer=>state.unit==='task'?adjustedTask(offer,row.bench):mixedRate(offer,state);
  if(row.plan==='direct') {
    const rates=new Map(row.tiers.map(t=>[t,price(t)]));
    return slots.map(s=>rates.get(activeTier(row.tiers,s.peak && !(s.holiday && row.sourceId==='directDeepSeek'),s.date)));
  }
  if(row.credits) {
    if(state.unit==='task' && !row.bench?.usage) return;
    const rate=price(row.creditRates);
    return slots.map(s=>rate*(s.night?data.mimo.offPeakFactor:1));
  }
  if(row.peakRates) {
    const normal=price(row.offRates || row), peak=price(row.peakRates);
    return slots.map(s=>s.peak && !s.holiday?peak:normal);
  }
  const base=price(row);
  return slots.map(s=>base*(row.peak && s.peak && !(s.holiday && plan.source==='openkodo')?row.peak:1));
}

function rateLabel(row,plans) {
  return row.vendor?row.vendor+' direct':plans[row.plan].title;
}

function complete(rates) {
  return rates?.every(rate=>Number.isFinite(rate) && rate>0);
}

// Prefer the developer's standard rate. For a missing direct quote, use the
// cheapest complete metered quote across the schedule, never the plan's price.
function workload(load,cycle,rows,prices,plans) {
  const {perHour,slots}=cycle;
  if(load.basis==='tasks') {
    return {amount:cycle.amount,volumes:slots.map(()=>perHour),reference:'Equal task workload'};
  }
  if(load.basis==='tokens') {
    return {amount:cycle.amount,volumes:slots.map(()=>perHour),reference:'Equal token workload'};
  }
  const options=(rows || []).filter(r=>!r.free && !r.fee && complete(prices.get(r)));
  const reference=options.find(r=>r.plan==='direct') || options.sort((a,b)=>
    total(prices.get(a))-total(prices.get(b)) || a.uid.localeCompare(b.uid))[0];
  if(!reference) return;
  const volumes=prices.get(reference).map(rate=>perHour/rate);
  return {amount:rounded(total(volumes)),volumes,reference:rateLabel(reference,plans),name:reference.name};
}

export function priceHeavy(data,byKey,state,plans) {
  const load=state.heavy;
  const cycle=billingCycle(load,state.period,data.openkodo?.holidays);
  const prices=new Map();
  for (const rows of byKey.values()) for(const row of rows) {
    if(!row.free) prices.set(row,slotPrices(row,cycle.slots,state,data,plans[row.plan]));
  }
  const fixed=load.basis!=='each';
  const common=fixed?workload(load,cycle,byKey.get(load.basis),prices,plans):null;
  for(const rows of byKey.values()) {
    const work=fixed?common:workload(load,cycle,rows,prices,plans);
    for(const row of rows) {
      const plan=plans[row.plan];
      const rates=prices.get(row);
      row.cost=null;
      row.bill=null;
      row.share=null;
      if(row.taskMode) row.capacity=null;
      if(row.free) continue;
      if(!work || !complete(rates)) {
        row.usage={unavailable:!work?'API reference unavailable':row.taskMode?'Task price unavailable':'Token mix unavailable'};
        continue;
      }
      const {amount,volumes,reference,name}=work;
      const report={amount,reference,name};
      row.usage=report;
      if(row.membership || !row.fee) {
        report.metered=rounded(total(rates.map((rate,i)=>volumes[i]*rate)));
        row.bill=rounded(row.fee+report.metered);
      } else {
        const limits=limitsFor(row,data[plan.source],plan.source);
        if(!limits) {
          report.unavailable=plan.source==='nexus'?'5-hour limit unpublished':'Allowance pending';
          continue;
        }
        const api=rows.find(r=>r.plan===plan.api && !r.free);
        report.limits=limits;
        report.api=api?rateLabel(api,plans):'';
        Object.assign(report,meter(cycle.slots,volumes,rates,prices.get(api),limits));
        if(row.taskMode) row.capacity=report.capacity;
        if(report.unavailable) continue;
        row.share=Math.min(1,rounded(report.covered/amount));
        row.bill=rounded(row.fee+report.overflow);
      }
      row.cost=rounded(row.bill/amount);
    }
    const apis=rows.filter(r=>!r.fee && r.cost);
    const best=apis.sort((a,b)=>a.cost-b.cost)[0];
    const apiNames=best?apis.filter(r=>r.cost===best.cost).map(r=>rateLabel(r,plans)).sort():[];
    for (const row of rows) {
      row.apiCost=best?.cost??null;
      row.apiBill=best?.bill??null;
      row.apiNames=apiNames;
      row.saving=row.cost && best ? 1-row.bill/best.bill : null;
    }
  }
  return {workdays:cycle.workdays,amount:cycle.amount,origin:cycle.origin,end:cycle.end,
    missing:fixed && !common,volume:common?.amount,name:common?.name,reference:common?.reference};
}
