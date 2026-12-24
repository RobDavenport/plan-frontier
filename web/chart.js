import { formatMoney, formatMultiplier, UNITS, METRICS, metricFor } from './model.js';
import { coverage } from './usage.js';
import { clamp, neutral, scale, ticks, limitPan, zoomAt, boundsFor, project3d, placeLabels } from './geometry.js';
import { escape as esc, shortName, legend, routeGroup, pointCaption, badge, speedLabel } from './ui.js';

const pt = n => Math.round(n * 10) / 10;
const attr = p => pt(p.x) + ',' + pt(p.y);
const line = (a, b, cls) => '<line class="' + cls + '" x1="' + pt(a.x) + '" y1="' + pt(a.y) +
  '" x2="' + pt(b.x) + '" y2="' + pt(b.y) + '"/>';
const text = (x, y, label, css='gridtext', align='middle') =>
  '<text x="' + pt(x) + '" y="' + pt(y) + '" class="' + css + '" text-anchor="' + align + '">' + esc(label) + '</text>';
const tick = (n, axis) => (axis === 'cost' ? '$' : '') + (+n.toPrecision(5)).toLocaleString('en-US', {maximumFractionDigits:7});
const axisTitle = (axis, state) => {
  if (axis==='tokens') return (state.metric==='arenaTasks'?'Median':'Mean')+' output tokens per task';
  if (axis==='cost' && state.metric==='arenaTasks') return 'Arena median cost per task (USD)';
  if (axis==='cost' && state.metric==='arenaPlans') return state.quantity?'Approx. monthly bill (USD)':'Approx. cost per Arena task (USD)';
  if (axis === 'speed') return state.unit==='task'?'Time per task (s)':'Output speed (tok/s)';
  if (axis === 'score') return metricFor(state).axis;
  if (state.unit==='task' && !state.quantity) return state.metric==='runs'?'Cost per task (USD)':'Est. cost per coding task (USD)';
  if (state.heavy) return 'Effective cost per 1M tokens (USD)';
  return state.quantity ? 'Monthly cost (USD)' : 'Cost per ' + UNITS[state.unit] + ' (USD)';
};
const costSuffix = state => state.quantity ? '/mo' : state.unit==='task' ? '/task' : '/1M';

function heavyPricing(p) {
  if (p.usage?.unavailable) return [['Estimate',p.usage.unavailable]];
  const rows = [
    ['Est. monthly bill',p.bill!=null ? formatMoney(p.bill) : '—'],
    [p.taskMode?'Per task':'Per 1M tokens',p.cost!=null ? formatMoney(p.cost) : '—']
  ];
  if (p.share!=null) rows.push(['Included',coverage(p.share)]);
  if (p.usage?.overflow!=null) rows.push(['Overflow',formatMoney(p.usage.overflow)]);
  if (p.fee && p.apiBill!=null) rows.push(['Best PAYG per month',formatMoney(p.apiBill)]);
  return rows;
}

function flat(selection, state, c, b, width, height) {
  const [xAxis,yAxis] = selection.axes;
  const xs = scale(selection.visible.map(p => p[xAxis]),xAxis,.066,selection.logCost);
  const ys = scale(selection.visible.map(p => p[yAxis]),yAxis,width<780?.22:.17);
  const x = n => b.cx+c.dx+(xs.position(n)-.5)*b.w*c.zoom;
  const y = n => b.cy+c.dy-(ys.position(n)-.5)*b.h*c.zoom;
  const startX = .5 - (.5 + c.dx/b.w)/c.zoom, startY = .5 - (.5 - c.dy/b.h)/c.zoom;
  const xTicks = ticks(xs,startX,startX+1/c.zoom,b.w,width<550 ? 65 : 87,xAxis);
  const yTicks = ticks(ys,startY,startY+1/c.zoom,b.h,46,yAxis,METRICS[state.metric].source==='bench'?100:(METRICS[state.metric].ceiling??Infinity));
  let grid = text(b.left-2,22,axisTitle(yAxis,state)+(state.unit==='task' && yAxis==='speed'?' ↓':' ↑'),'axis','start');
  grid += text(width/2,height-12,axisTitle(xAxis,state) + (xs.log ? '  ·  log scale' : ''),'axis');
  for (const v of xTicks) {
    grid += line({x:x(v),y:b.top},{x:x(v),y:b.bottom},'gridline vertical') +
      text(x(v),b.bottom+20,tick(v,xAxis));
  }
  for (const v of yTicks) {
    grid += line({x:b.left,y:y(v)},{x:b.right,y:y(v)},'gridline') +
      text(b.left-10,y(v)+4,tick(v,yAxis),'gridtext','end');
  }
  grid += line({x:b.left,y:b.bottom},{x:b.right,y:b.bottom},'gridline');
  const points = selection.visible.map((p,i)=>({x:x(p[xAxis]),y:y(p[yAxis]),i,front:p.front,p}));
  const front = points.filter(p => p.front);
  const edges = front.slice(1).map((q,i)=>[front[i],q]);
  const path = 'M'+front.map(attr).join(' L');
  const area = front.length > 1 ? '<path d="' + path + ' L'+pt(front.at(-1).x)+','+b.bottom+
    ' L'+pt(front[0].x)+','+b.bottom+' Z" fill="url(#fade)"/>' +
    '<path d="'+path+'" stroke="var(--blue)" stroke-width="2.45" stroke-linejoin="round" fill="none"/>' : '';
  return { grid, area, points, edges };
}

function spatial(selection, state, c, b) {
  const axes = selection.axes, small = b.w < 555;
  const sides = axes.map(a => scale(selection.visible.map(p=>p[a]),a,.065,selection.logCost));
  const project = project3d(c,b);
  const frontZ = Math.cos(c.yaw) >= 0 ? 0 : 1;
  const frontX = Math.sin(c.yaw) <= 0 ? 1 : 0;
  const leftX = frontZ, leftZ = Math.sin(c.yaw)>=0 ? 1 : 0;
  const axisLine = [t => project(t,0,frontZ),t => project(leftX,t,leftZ),t => project(frontX,0,t)];
  const plane = [project(0,0,0),project(1,0,0),project(1,0,1),project(0,0,1)];
  let grid='<polygon fill="var(--blue)" fill-opacity=".045" points="'+plane.map(attr).join(' ')+'"/>';
  const reserved=[], edges=[];
  const note=(x,y,name,cls)=>{
    const w = name.length*(small?6.1:7.2)+6;
    x=clamp(x,w/2+3,b.right-w/2+12);
    y=clamp(y,15,b.bottom+43);
    const box={x:x-w/2,y:y-13,w,h:17};
    if (reserved.some(o=>box.x<o.x+o.w && o.x<box.x+w && Math.abs(box.y-o.y)<18)) return;
    reserved.push(box);
    grid+=text(x,y,name,cls);
  };
  const costUnit='$'+costSuffix(state);
  const titles=['Lower cost ('+costUnit+(sides[0].log?', log':'')+')',
    small?'Higher score':'Higher '+axisTitle('score',state).toLowerCase(),state.unit==='task'?'Less time (s/task)':'Faster (tok/s)'];
  const scales=axes.map((axis,i)=>{
    const a=axisLine[i](0), end=axisLine[i](1);
    const span=Math.hypot(end.x-a.x,end.y-a.y);
    const ceiling=axis==='score' && METRICS[state.metric].source==='bench'?100:(METRICS[state.metric].ceiling??Infinity);
    return span<58 ? [] : ticks(sides[i],0,1,Math.min(span,460),i===1?45:small?52:72,axis,ceiling);
  });
  // Numeric graduation lines coincide with the values printed on each axis.
  for (const [i,values] of scales.entries()) {
    for (const t of [0,1,...values.map(sides[i].position)]) {
      if(i===0) grid+=line(project(t,0,0),project(t,0,1),'plane-rule');
      if(i===2) grid+=line(project(0,0,t),project(1,0,t),'plane-rule');
      if(i===1) grid+=line(project(1-frontX,t,0),project(1-frontX,t,1),'wall-rule')+
        line(project(0,t,1-frontZ),project(1,t,1-frontZ),'wall-rule');
    }
  }
  for (const [i,fn] of axisLine.entries()) {
    const lower=i===0 || (i===2 && state.unit==='task');
    const start=fn(lower?1:0),end=fn(lower?0:1);
    const angle=Math.atan2(end.y-start.y,end.x-start.x)*180/Math.PI;
    if (Math.hypot(start.x-end.x,start.y-end.y)<28) continue;
    grid+='<g class="guide-'+axes[i]+'">'+line(start,end,'direction')+
      '<path class="arrow" transform="translate('+attr(end)+') rotate('+pt(angle)+')" d="M-7 -4 0 0 -7 4"/></g>';
    const a = fn(i===1?1:.5);
    note(a.x,a.y+(i===1?(a.y<fn(0).y?-15:28):38),titles[i],'axis guide-'+axes[i]);
  }
  for (const [i,axis] of axes.entries()) {
    for (const v of scales[i]) {
      const t=sides[i].position(v), p=axisLine[i](t);
      if (t<.02 || t>.98 || p.x<b.left-8 || p.x>b.right+9 || p.y<b.top || p.y>b.bottom) continue;
      note(p.x+(i===1?-21:0),p.y+(i===1?3:16),tick(v,axis),'gridtext');
    }
  }
  let area='',guides='';
  const points = selection.visible.map((p,i)=>{
    const [a,v,d] = axes.map((k,j)=>sides[j].position(p[k]));
    const pos = project(a,v,d), bottom = project(a,0,d);
    if (p.front || p.pinned) {
      edges.push([pos,bottom]);
      area+='<g class="'+routeGroup(p)+'">'+line(pos,bottom,'stem')+
        '<ellipse class="foot" rx="3.5" ry="2.2" cx="'+pt(bottom.x)+'" cy="'+pt(bottom.y)+'"/></g>';
    }
    const cost=axisLine[0](a), score=axisLine[1](v), speed=axisLine[2](d);
    guides+='<g data-guide="'+i+'" class="trace">'+line(pos,bottom,'guide-score')+
      line(bottom,cost,'guide-cost')+line(bottom,speed,'guide-speed')+
      line(pos,project(a,v,leftZ),'guide-score')+line(project(a,v,leftZ),score,'guide-score')+
      [cost,score,speed].map((q,j)=>'<circle cx="'+pt(q.x)+'" cy="'+pt(q.y)+'" r="4" class="guide-'+axes[j]+'"/>').join('')+'</g>';
    return {...pos,front:p.front,p,i};
  }).sort((a,b)=>a.depth-b.depth);
  return {grid,area:area+guides,points,edges,reserved};
}

// Label density is independent of which offers are included. Preserve space for
// the frontier and pins, then distribute secondary captions across the screen.
function limitCaptions(marks, small, space, winners) {
  const used=new Set(marks.filter(m=>m.p.pinned).map(m=>m.p.key));
  const pool=[];
  for (const m of marks) {
    if (m.p.pinned) continue;
    if (m.front && (!space || winners.has(m.i))) used.add(m.p.key);
    else if (m.label) {
      m.label=false;
      pool.push(m);
    }
  }
  const chosen=marks.filter(m=>m.label);
  const room=space ? Math.max(0,(small?4:8)-chosen.length) : small?0:5;
  for(let i=0;i<room;i++) {
    let best, gap=-1;
    for(const m of pool) {
      if(used.has(m.p.key)) continue;
      const d=Math.min(Infinity,...chosen.map(q=>Math.hypot(q.x-m.x,q.y-m.y)));
      if(d>gap) {best=m;gap=d;}
    }
    if(!best || gap<(space?33:19)) break;
    best.label=true;
    used.add(best.p.key);
    chosen.push(best);
  }
}

function dotMarkup(mark, state) {
  const {i,x,y,front,p} = mark;
  const metric=metricFor(state).title;
  const description=state.heavy ? [p.name,legend(p,true),...heavyPricing(p).map(([k,v])=>k+' '+v),
    metric+' '+(p.score?.toFixed(1)??'—'),speedLabel(p)].filter(Boolean).join(', ') : pointCaption(p,metric);
  const colour = front || p.pinned ? 'var(--route-color)' : 'var(--ghost)';
  return '<g transform="translate(' + pt(x) + ' ' + pt(y) + ')" class="marker ' + p.group+(routeGroup(p)==='tied'?' tied':'') +
    (front?' main-dot':' secondary-dot')+(p.pinned?' pinned-dot':'')+'" role="button" tabindex="0" data-index="' + i +
    '" aria-label="' + esc(description) + '">' +
    '<circle class="halo" r="' + (front ? 12 : 9) + '" fill="' + colour + '"/>' +
    (p.pinned?'<circle r="10" fill="var(--paper)" stroke="'+colour+'" stroke-width="2"/>':'')+
    '<circle class="bead" r="' + (front||p.pinned?7:4.6) + '" stroke="var(--paper)" stroke-width="2.2" fill="'+colour+'"/>' +
    '<circle r="' + (front?11:7) + '" fill="transparent"/></g>';
}

function caption(mark, measure, narrow, width, space, nearby, heavy) {
  const p = mark.p;
  const line1 = shortName(p);
  const dim=nearby && !p.front && !p.pinned;
  const price = p.cost != null ? ' · ' + formatMoney(p.cost) + (heavy ? p.taskMode?'/task':'/1M' : '') : '';
  const line2 = space || dim ? '' : legend(p,true) + (!heavy && p.fee && p.multiplier ? ' ' + formatMultiplier(p.multiplier) : '') + price;
  measure.font = '600 '+(narrow ? 11.5 : width<=940 ? 12 : 13)+'px Geist, sans-serif';
  const w1 = measure.measureText(line1).width;
  measure.font = '480 '+(narrow ? 10.5 : 11.5)+'px Geist, sans-serif';
  return {...mark,line1,line2,dim,pinned:p.pinned,label:p.pinned||p.front||dim,
    width:Math.max(w1,measure.measureText(line2).width)+2,height:space||dim?16:narrow?28:32};
}

function labelMarkup(label, small) {
  const { box, point, anchor, leader } = label;
  return '<g class="caption'+(point.dim?' dim':'')+(point.pinned?' chosen':'')+'" data-index="'+point.i+'" aria-hidden="true">'+
    '<rect x="'+box.x+'" y="'+box.y+'" width="'+box.w+'" height="'+box.h+'" fill="transparent" cursor="pointer"/>'+
    text(box.x+2,box.y+(small?11:12),point.line1,'dot-label','start')+
    (point.line2 ? text(box.x+2,box.y+(small?25:28),point.line2,'dot-price','start') : '')+'</g>';
}

export function createChart(plot, onPick, onSnap) {
  const svg = plot.querySelector('svg'), tooltip = plot.querySelector('#tip');
  const measure = document.createElement('canvas').getContext('2d');
  const zoomIn = document.getElementById('in');
  const zoomOut = document.getElementById('out');
  const resetButton = document.getElementById('reset');
  let selection, state, width, height, bounds, marks = [], camera = neutral(), frame, active;
  let drag = null, distance = 0, moved = false;
  const touches = new Map();
  const spaceTools=document.getElementById('space-tools');
  const best=document.getElementById('best');
  const readout=document.getElementById('readout');
  let spotlight=null, winners=new Set();

  function prepareSpace() {
    const space=state.view==='space' && selection.visible.length>0;
    spaceTools.hidden=!space;
    plot.classList.toggle('spatial',space);
    spotlight=null;
    winners.clear();
    if(!space) return;
    // Each shortcut picks a real frontier point. Ties on the chosen metric are
    // ordered by model name and never by a partner or by the order of filters.
    best.innerHTML=selection.axes.map((axis,j)=>{
      const lower=j===0 || (j===2 && state.unit==='task');
      const front=[...selection.frontier].sort((a,b)=>(a[axis]-b[axis])*(lower?1:-1)||a.key.localeCompare(b.key));
      const p=front[0], i=selection.visible.indexOf(p);
      winners.add(i);
      const title=['Lowest cost','Highest score','Fastest'][j];
      const per=costSuffix(state);
      const value=[formatMoney(p.cost)+per,p.score.toFixed(1),speedLabel(p)][j];
      const ties=front.filter(r=>r[axis]===p[axis]).length-1;
      return '<button class="guide-'+axis+'" data-best="'+i+'" aria-pressed="false" title="Trace '+esc(p.name)+'">'+
        '<span>'+title+'</span><b>'+esc(value)+'</b><small>'+esc(shortName(p))+(ties?' +'+ties:'')+'</small></button>';
    }).join('');
  }
  function trace(i) {
    if(state.view!=='space' || spaceTools.hidden) return;
    const p=selection.visible[i];
    readout.classList.toggle('has-trace',!!p);
    svg.classList.toggle('tracing',!!p);
    svg.querySelectorAll('.traced').forEach(n=>n.classList.remove('traced'));
    best.querySelectorAll('button').forEach(btn=>btn.setAttribute('aria-pressed',String(+btn.dataset.best===spotlight)));
    if(!p) {
      readout.innerHTML='<span class="guide-hint">Arrows point to better values. <b>Choose a model above</b> to trace its cost, score and speed.</span>';
      return;
    }
    svg.querySelectorAll('[data-guide="'+i+'"], [data-index="'+i+'"]').forEach(n=>n.classList.add('traced'));
    const label=costSuffix(state);
    const bill=state.heavy && p.bill!=null ? ' · '+formatMoney(p.bill)+'/mo' : '';
    readout.innerHTML='<button class="trace-link" data-trace-open="'+i+'">'+badge(p,true)+
        '<b>'+esc(shortName(p))+' ›</b></button><span class="trace-values">'+
        '<span class="guide-cost">'+formatMoney(p.cost)+label+bill+'</span> · <span class="guide-score">'+p.score.toFixed(1)+
        ' score</span> · <span class="guide-speed">'+speedLabel(p)+'</span></span>'+
        (spotlight==null?'':'<button class="trace-clear" aria-label="Clear highlight" title="Clear highlight">×</button>');
  }
  function highlightPoint(i) {
    spotlight=spotlight===i?null:i;
    if (spotlight!=null && !marks.some(m=>m.i===i)) {
      camera.zoom=1; camera.dx=0; camera.dy=0;
      schedule();
    }
    trace(spotlight);
  }
  best.onclick=e=>{
    const button=e.target.closest('button');
    if(button) highlightPoint(+button.dataset.best);
  };
  readout.onclick=e=>{
    const open=e.target.closest('[data-trace-open]');
    if(open) onPick(selection.visible[+open.dataset.traceOpen]);
    else if(e.target.closest('.trace-clear')) {spotlight=null;trace(null);plot.focus({preventScroll:true});}
  };

  function draw() {
    frame = null;
    if (!selection) return;
    const focus = svg.contains(document.activeElement) && markFrom(document.activeElement)?.p.uid;
    hideTip();
    width=plot.clientWidth; height=plot.clientHeight;
    bounds = boundsFor(width,height);
    const space = state.view === 'space', small = width <= 600;
    if (small && !space && selection.axes[1]==='score' && METRICS[state.metric].source!=='bench') {
      bounds.left+=14; bounds.w-=14; bounds.cx+=7;
    }
    limitPan(camera,bounds);
    svg.setAttribute('viewBox','0 0 '+width+' '+height);
    svg.setAttribute('aria-label',selection.axes.map(a=>axisTitle(a,state)).join(' versus '));
    plot.classList.toggle('movable', space || camera.zoom>1);
    const empty = !selection.visible.length;
    zoomOut.disabled = empty || camera.zoom <= 1;
    zoomIn.disabled = empty || camera.zoom >= 20;
    resetButton.disabled = empty;
    plot.querySelector('#empty').hidden = !empty;
    if (empty || height < 100 || width < 150) {
      marks=[];
      svg.replaceChildren();
      return;
    }
    const {left,top,w,h} = bounds;
    const scene = space ? spatial(selection,state,camera,bounds) : flat(selection,state,camera,bounds,width,height);
    marks = scene.points.filter(m=>m.x>=left && m.x<=left+w && m.y>=top && m.y<=top+h)
      .map(m=>caption(m,measure,small,width,space,state.filter==='near' && !small && !space,state.heavy));
    limitCaptions(marks,small,space,winners);
    const labels = placeLabels(marks,bounds,scene.edges,small,scene.reserved);
    const defs = '<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">'+
      '<stop stop-color="var(--blue)" stop-opacity=".10"/><stop offset="1" stop-color="var(--blue)" stop-opacity=".008"/>'+
      '</linearGradient><clipPath id="frame"><rect x="'+left+'" y="'+top+'" width="'+w+'" height="'+h+'"/></clipPath></defs>';
    const leaders=labels.filter(l=>l.leader).map(l=>line(l.point,l.anchor,'connector')).join('');
    const html = defs + scene.grid + '<g clip-path="url(#frame)">'+scene.area+'</g>'+leaders+
      marks.sort((a,b)=>Number(a.pinned)-Number(b.pinned)||Number(a.front)-Number(b.front)).map(m=>dotMarkup(m,state)).join('')+
      labels.map(l=>labelMarkup(l,small)).join('');
    svg.innerHTML=html;
    svg.classList.remove('tracing');
    if(space) trace(spotlight);
    // A resize or a webfont becoming ready must not steal keyboard focus.
    if (focus) {
      const saved=marks.find(m=>m.p.uid===focus);
      const node=saved ? svg.querySelector('.marker[data-index="'+saved.i+'"]') : plot;
      node.focus({preventScroll:true});
      if (saved) showTip(saved);
    }
    plot.dataset.zoom = camera.zoom.toFixed(2);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function zoom(factor,x=bounds.cx,y=bounds.cy) {
    zoomAt(camera,factor,x,y,bounds);
    schedule();
  }
  function reset() { spotlight=null; camera=neutral(); schedule(); }
  function locate(event) {
    const box = plot.getBoundingClientRect();
    return {x:event.clientX-box.x,y:event.clientY-box.y};
  }
  function markFrom(target, event) {
    const node=target.closest('[data-index]');
    if (node?.classList.contains('marker') && event) {
      const at=locate(event);
      const distance=m=>Math.hypot(m.x-at.x,m.y-at.y);
      return marks.reduce((near,m)=>!near||distance(m)<distance(near)?m:near,null);
    }
    return node && marks.find(m=>m.i===Number(node.dataset.index));
  }
  function hideTip() {
    if (active) trace(spotlight);
    tooltip.hidden=true;
    active=null;
    svg.querySelectorAll('.lit').forEach(e=>e.classList.remove('lit'));
  }
  function showTip(m) {
    if (active===m) return;
    hideTip();
    if (!m) return;
    active=m;
    if (state.view==='space') {
      trace(m.i);
      if (!state.heavy) return;
    }
    const p=m.p;
    const entry=(k,v)=>'<div><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>';
    const pricing=state.heavy ? heavyPricing(p).map(([k,v])=>entry(k,v)).join('') :
      entry(state.quantity?'Monthly bill':'Per '+UNITS[state.unit],formatMoney(p.cost))+
      (p.fee ? entry('Best PAYG',formatMoney(p.apiCost))+entry(p.membership?'Membership':'Plan allowance',p.membership?formatMoney(p.fee):formatMultiplier(p.multiplier)) : '');
    tooltip.innerHTML='<strong>'+esc(p.name)+'</strong>'+badge(p)+'<div class="tip-data">'+pricing+
      entry(metricFor(state).title,p.score?.toFixed(p.reported||p.estimated?3:1)??'—')+
      (p.tokens!=null?entry('Output/task',p.tokens.toLocaleString('en-US',{maximumFractionDigits:1})): '')+
      (p.reported||p.estimated?'':entry(p.taskMode?'Task time':'Est. output speed',speedLabel(p)))+
      (p.taskMode && p.capacity?entry('Est. tasks/mo',(+p.capacity.toFixed(2)).toLocaleString('en-US')):'')+'</div>';
    tooltip.hidden=false;
    svg.querySelector('.marker[data-index="'+m.i+'"]')?.classList.add('lit');
    const tw=tooltip.offsetWidth, th=tooltip.offsetHeight;
    tooltip.style.left=clamp(m.x+tw+26>width?m.x-tw-17:m.x+17,6,width-tw-6)+'px';
    tooltip.style.top=clamp(m.y-th/2,6,height-th-6)+'px';
  }

  function panBy(x, y) {
    camera.dx+=x;
    camera.dy+=y;
    limitPan(camera,bounds);
    schedule();
  }
  function rotateBy(dx,dy) {
    camera.yaw += dx*.009;
    camera.pitch=clamp(camera.pitch+dy*.009,-Math.PI/2,Math.PI/2);
    schedule();
  }
  function snapIfAligned() {
    if (state.view!=='space') return;
    const yaw = Math.atan2(Math.sin(camera.yaw),Math.cos(camera.yaw));
    const close = a => Math.abs(a) < .08;
    if (close(camera.pitch) && close(yaw)) onSnap('value');
    else if (close(camera.pitch) && close(Math.abs(yaw)-Math.PI/2)) onSnap('ability');
    else if (close(Math.abs(camera.pitch)-Math.PI/2) && close(yaw)) onSnap('fast');
  }
  const separation = () => {
    const [a,b]=[...touches.values()];
    return a && b ? Math.hypot(a.x-b.x,a.y-b.y) : 0;
  };
  plot.addEventListener('pointerdown',e=>{
    if (e.button!==0 || !selection.visible.length) return;
    hideTip();
    moved=false;
    const point=locate(e);
    touches.set(e.pointerId,point);
    drag={...point,start:point,shift:e.shiftKey};
    if (touches.size>1) {
      distance=separation();
      moved=true;
    }
  });
  plot.addEventListener('pointermove',e=>{
    if (!drag || !touches.has(e.pointerId)) {
      if (e.pointerType!=='touch') showTip(markFrom(e.target,e));
      return;
    }
    const point=locate(e);
    touches.set(e.pointerId,point);
    if (touches.size===2) {
      const d=separation(), [a,b]=touches.values();
      if (distance && d) zoom(d/distance,(a.x+b.x)/2,(a.y+b.y)/2);
      distance=d;
      return;
    }
    if (distance || (!moved && Math.hypot(point.x-drag.start.x,point.y-drag.start.y)<4)) return;
    if (!moved) {
      moved=true;
      plot.setPointerCapture(e.pointerId);
      plot.classList.add('dragging');
    }
    const dx=point.x-drag.x,dy=point.y-drag.y;
    if (state.view==='space' && !drag.shift) rotateBy(dx,dy);
    else if (camera.zoom>1) panBy(dx,dy);
    Object.assign(drag,point);
  });
  function end(e) {
    touches.delete(e.pointerId);
    if (!touches.size) {
      if (moved && drag && !distance && e.type==='pointerup') snapIfAligned();
      drag=null;
      distance=0;
      plot.classList.remove('dragging');
    }
  }
  plot.addEventListener('pointerup',end);
  plot.addEventListener('pointercancel',end);
  plot.addEventListener('pointerleave',e=>{
    hideTip();
    if (!plot.hasPointerCapture(e.pointerId)) end(e);
  });
  plot.addEventListener('wheel',e=>{
    if (!selection.visible.length || !e.deltaY) return;
    if (camera.zoom===1 && e.deltaY>0 && !e.ctrlKey) return;
    e.preventDefault();
    const {x,y}=locate(e);
    zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?16:1),-120,120)*(e.ctrlKey?.009:.0028)),x,y);
  },{passive:false});
  // Let single-finger page scrolls pass through a flat chart at its default scale.
  plot.addEventListener('touchstart',e=>{if(e.touches.length>1)e.preventDefault();},{passive:false});
  plot.addEventListener('click',e=>{
    const m=markFrom(e.target,e);
    if (moved) return;
    hideTip();
    if (state.view==='space') {
      if (!m) {spotlight=null;trace(null);return;}
      if ((e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents) && spotlight!==m.i) {highlightPoint(m.i);return;}
    }
    if (m) onPick(m.p);
  });
  plot.addEventListener('focusin',e=>showTip(markFrom(e.target)));
  plot.addEventListener('focusout',hideTip);
  plot.addEventListener('keydown',e=>{
    const m=markFrom(e.target);
    if (m && (e.key==='Enter' || e.key===' ')) {e.preventDefault(); hideTip(); onPick(m.p);return;}
    if (e.key==='Escape' && spotlight!=null) {e.stopPropagation();spotlight=null;trace(null);}
    else if (e.key==='+'||e.key==='=') zoom(1.4);
    else if (e.key==='-') zoom(1/1.4);
    else if (e.key==='0') reset();
    else if (e.key.startsWith('Arrow')) {
      const dx=({ArrowLeft:-1,ArrowRight:1})[e.key]||0;
      const dy=({ArrowUp:-1,ArrowDown:1})[e.key]||0;
      if (state.view==='space' && !e.shiftKey) rotateBy(dx*12,dy*12);
      else panBy(-dx*34,-dy*34);
    } else return;
    e.preventDefault();
    plot.focus({preventScroll:true});
  });
  zoomOut.onclick=()=>zoom(1/1.5);
  zoomIn.onclick=()=>zoom(1.5);
  resetButton.onclick=reset;
  new ResizeObserver(schedule).observe(plot);
  document.fonts.ready.then(schedule);
  return {
    update(next, options, preserve=false) {
      selection=next;
      state=options;
      prepareSpace();
      if (!preserve) camera=neutral();
      schedule();
    },
    highlight(uid) {
      for (const mark of marks) {
        const match = mark.p.alternatives.some(r=>r.uid===uid);
        svg.querySelector('.marker[data-index="'+mark.i+'"]')?.classList.toggle('lit',match);
      }
    }
  };
}
