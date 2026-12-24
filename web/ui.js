import { PLANS, formatMoney, formatMultiplier } from './model.js';

export function escape(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

const paths = {
  close:'M6 6l12 12M6 18L18 6', plus:'M12 5v14M5 12h14', minus:'M5 12h14',
  reset:'M4 4v6h6M4 10a8.3 8.3 0 1 1 .6 6',
  full:'M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4',
  shrink:'M4 8h4V4M20 8h-4V4M16 20v-4h4M8 20v-4H4',
  chevron:'m9 6 6 6-6 6', down:'m6 9 6 6 6-6', up:'m6 15 6-6 6 6',
  check:'m4 12 5 5L20 6', filter:'M3 6h4m4 0h10M3 18h10m4 0h4M7 4h4v4H7zM13 16h4v4h-4z',
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  moon:'M21 13.1A9 9 0 0 1 10.9 3 9 9 0 1 0 21 13.1Z',
  cube:'m12 2 9 5v10l-9 5-9-5V7l9-5ZM3 7l9 5 9-5m-9 5v10',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.3',
  book:'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14',
  link:'M14 4h6v6M20 4 10 14m9 0v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4',
  arrow:'M4 12h16m-5-5 5 5-5 5',
  money:'M18 8c0-5-12-5-12 0 0 5 12 3 12 8 0 5-12 5-12 0M12 2v20',
  chart:'M3 18 9 11l5 2 7-8M17 5h4v4',
  grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  layers:'m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5',
  sort:'m8 5 4-3 4 3M8 19l4 3 4-3',
  share:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2'
};
export function icon(name, size = 16) {
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[name] + '"/></svg>';
}
export const dot = group => '<span class="dot ' + group + '"></span>';
export const planName = r => r.vendor ? r.vendor+' direct' : PLANS[r.plan].short;
export function names(p) {
  // Equal coordinates do not imply equal fees, usage caps, or even equal
  // costs on the speed/score projection. Label one consistent offer.
  return [...new Set((p.alternatives || [p]).filter(r => r.key === p.key &&
    r.cost === p.cost && r.fee === p.fee && r.allowance === p.allowance && r.credits === p.credits).map(r =>
    planName(r)))].sort((a,b)=>a.localeCompare(b,'en'));
}

export function routeGroup(p) {
  return p.alternatives && names(p).length>1 ? 'tied' : p.group;
}

export function shortName(r) {
  return r.name.replace(/^GLM-([0-9.]+)-Flash$/, 'GLM-$1 Flash');
}

export function legend(p, compact = false) {
  const groups = names(p);
  const labels = compact && groups.length > 2 ? groups.length+' tied rates' : groups.join(' / ');
  return labels;
}

export function badge(p, compact = false) {
  const tag = p.alternatives ? legend(p, compact) : planName(p);
  return '<span class="route">' + dot(routeGroup(p)) + escape(tag) + '</span>';
}

export const speedLabel=p=>p.speed ? (p.taskMode?+p.speed.toFixed(2)+' s/task':Math.round(p.speed)+' tok/s'):'—';
export function pointCaption(p, metric) {
  return [p.name, legend(p), formatMoney(p.cost), p.fee && p.multiplier && formatMultiplier(p.multiplier) + ' allowance',
    p.score != null && metric + ' ' + p.score.toFixed(p.reported||p.estimated?3:1), p.speed && speedLabel(p),
    p.tokens!=null && Math.round(p.tokens)+' output tokens per task']
    .filter(Boolean).join(', ');
}
