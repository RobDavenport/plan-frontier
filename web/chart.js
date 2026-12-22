import { formatMoney, formatMultiplier, UNITS, METRICS } from './model.js';
import { clamp, neutral, scale, ticks, limitPan, zoomAt, boundsFor, project3d, placeLabels } from './geometry.js';
import { escape as esc, shortName, legend, pointCaption, badge } from './ui.js';

const pt = n => Math.round(n * 10) / 10;
const attr = p => pt(p.x) + ',' + pt(p.y);
const line = (a, b, cls) => '<line class="' + cls + '" x1="' + pt(a.x) + '" y1="' + pt(a.y) +
  '" x2="' + pt(b.x) + '" y2="' + pt(b.y) + '"/>';
const text = (x, y, label, css='gridtext', align='middle') =>
  '<text x="' + pt(x) + '" y="' + pt(y) + '" class="' + css + '" text-anchor="' + align + '">' + esc(label) + '</text>';
const tick = (n, axis) => (axis === 'cost' ? '$' : '') + (+n.toPrecision(5)).toLocaleString('en-US', {maximumFractionDigits:7});
const axisTitle = (axis, state) => {
  if (axis === 'speed') return 'Output speed (tok/s)';
  if (axis === 'score') return METRICS[state.metric].axis;
  return state.quantity ? 'Monthly cost (USD)' : 'Cost per ' + UNITS[state.unit] + ' (USD)';
};

function flat(selection, state, c, b, width, height) {
  const [xAxis,yAxis] = selection.axes;
  const xs = scale(selection.visible.map(p => p[xAxis]),xAxis,.066);
  const ys = scale(selection.visible.map(p => p[yAxis]),yAxis,width<780?.22:.17);
  const x = n => b.cx+c.dx+(xs.position(n)-.5)*b.w*c.zoom;
  const y = n => b.cy+c.dy-(ys.position(n)-.5)*b.h*c.zoom;
  const startX = .5 - (.5 + c.dx/b.w)/c.zoom, startY = .5 - (.5 - c.dy/b.h)/c.zoom;
  const xTicks = ticks(xs,startX,startX+1/c.zoom,b.w,width<550 ? 65 : 87,xAxis);
  const yTicks = ticks(ys,startY,startY+1/c.zoom,b.h,46,yAxis,METRICS[state.metric].source==='bench'?100:Infinity);
  let grid = text(b.left-2,22,axisTitle(yAxis,state)+' ↑','axis','start');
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
  const sides = axes.map(a => scale(selection.visible.map(p=>p[a]),a,.065));
  const project = project3d(c,b);
  // Put graduated axes on the visible edges, leaving the centre for models.
  const frontZ = Math.cos(c.yaw) >= 0 ? 1 : 0;
  const frontX = Math.sin(c.yaw) <= 0 ? 1 : 0;
  const leftX = Math.cos(c.yaw) >= 0 ? 0 : 1, leftZ = Math.sin(c.yaw)>=0 ? 0 : 1;
  const axisLine = [
    t => project(t,0,frontZ),
    t => project(leftX,t,leftZ),
    t => project(frontX,0,t)
  ];
  const plane = corners => '<polygon fill="var(--blue)" fill-opacity=".036" points="'+corners.map(attr).join(' ')+'"/>';
  const reserved=[];
  let grid = plane([project(0,0,0),project(1,0,0),project(1,0,1),project(0,0,1)]), area = '';
  const note=(x,y,name,cls)=>{
    const w = name.length*(small?5.9:6.9)+4;
    x=clamp(x,b.left-w*.15+w/2,b.right-w/2+9);
    y=clamp(y,15,b.bottom+34);
    const box={x:x-w/2,y:y-12,w,h:16};
    if (reserved.some(o=>box.x<o.x+o.w && o.x<box.x+w && Math.abs(box.y-o.y)<17)) return;
    reserved.push(box);
    grid+=text(x,y,name,cls);
  };
  for (let i=0; i<=5; i++) {
    const v = i/5;
    grid += line(project(v,0,0),project(v,0,1),'gridline') +
      line(project(0,0,v),project(1,0,v),'gridline') +
      line(project(1-frontX,v,0),project(1-frontX,v,1),'gridline vertical') +
      line(project(0,v,1-frontZ),project(1,v,1-frontZ),'gridline vertical');
  }
  const costUnit=state.quantity?'$/mo':state.unit==='task'?'$/task':'$/1M';
  const titles=['Cost ('+costUnit+(sides[0].log?', log':'')+')',axisTitle('score',state),'Speed (tok/s)'];
  for (const [i,fn] of axisLine.entries()) {
    grid += line(fn(0),fn(1),'connector');
    const a = fn(i===1 ? 1 : .49);
    note(a.x,a.y+(i===1?-18:36),titles[i],'axis');
  }
  for (const [i,axis] of axes.entries()) {
    const fn=axisLine[i];
    if (Math.hypot(fn(1).x-fn(0).x,fn(1).y-fn(0).y)<80) continue;
    for (const v of ticks(sides[i],0,1,small?125:255,56,axis,METRICS[state.metric].source==='bench'?100:Infinity)) {
      const t=sides[i].position(v), p=fn(t);
      if (t<.03 || t>.97 || p.x<b.left-8 || p.x>b.right+9 || p.y<b.top || p.y>b.bottom) continue;
      note(p.x+(i===1?-17:0),p.y+(i===1?3:15),tick(v,axis),'gridtext');
    }
  }
  const points = selection.visible.map((p,i)=>{
    const [a,v,d] = axes.map((k,j)=>sides[j].position(p[k]));
    const pos = project(a,v,d), bottom = project(a,0,d);
    if (p.front) area += '<g class="'+p.group+'" opacity=".54"><line x1="'+pt(pos.x)+'" x2="'+pt(bottom.x)+
      '" y1="'+pt(pos.y)+'" y2="'+pt(bottom.y)+'" stroke="var(--route-color)" opacity=".6" stroke-width="1.25"/>'+
      '<ellipse rx="3" ry="1.8" cx="'+pt(bottom.x)+'" cy="'+pt(bottom.y)+'" fill="var(--route-color)"/></g>';
    return {...pos,front:p.front,p,i};
  }).sort((a,b)=>a.depth-b.depth);
  return {grid, area, points, edges:[],reserved};
}

function dotMarkup(mark, metric) {
  const {i,x,y,front,p} = mark;
  const colour = front || p.pinned ? 'var(--route-color)' : 'var(--ghost)';
  return '<g transform="translate(' + pt(x) + ' ' + pt(y) + ')" class="marker ' + p.group +
    (front?' main-dot':' secondary-dot')+(p.pinned?' pinned-dot':'')+'" role="button" tabindex="0" data-index="' + i +
    '" aria-label="' + esc(pointCaption(p,metric)) + '">' +
    '<circle class="halo" r="' + (front ? 12 : 9) + '" fill="' + colour + '"/>' +
    (p.pinned?'<circle r="10" fill="var(--paper)" stroke="'+colour+'" stroke-width="2"/>':'')+
    '<circle class="bead" r="' + (front||p.pinned?7:4.6) + '" stroke="var(--paper)" stroke-width="2.2" fill="'+colour+'"/>' +
    '<circle r="' + (front?11:7) + '" fill="transparent"/></g>';
}

function caption(mark, measure, narrow, width, space, nearby) {
  const p = mark.p;
  const line1 = shortName(p);
  const dim=nearby && !p.front && !p.pinned;
  const price = p.cost != null ? ' · ' + formatMoney(p.cost) : '';
  const line2 = space || dim ? '' : legend(p,true) + (p.fee && p.multiplier ? ' ' + formatMultiplier(p.multiplier) : '') + price;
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
      .map(m=>caption(m,measure,small,width,space,state.filter==='near' && !small && !space));
    const labels = placeLabels(marks,bounds,scene.edges,small,scene.reserved);
    const defs = '<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">'+
      '<stop stop-color="var(--blue)" stop-opacity=".10"/><stop offset="1" stop-color="var(--blue)" stop-opacity=".008"/>'+
      '</linearGradient><clipPath id="frame"><rect x="'+left+'" y="'+top+'" width="'+w+'" height="'+h+'"/></clipPath></defs>';
    const leaders=labels.filter(l=>l.leader).map(l=>line(l.point,l.anchor,'connector')).join('');
    const html = defs + scene.grid + '<g clip-path="url(#frame)">'+scene.area+'</g>'+leaders+
      marks.sort((a,b)=>Number(a.pinned)-Number(b.pinned)||Number(a.front)-Number(b.front)).map(m=>dotMarkup(m,METRICS[state.metric].title)).join('')+
      labels.map(l=>labelMarkup(l,small)).join('');
    svg.innerHTML=html;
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
  function reset() { camera=neutral(); schedule(); }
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
    tooltip.hidden=true;
    active=null;
    svg.querySelectorAll('.lit').forEach(e=>e.classList.remove('lit'));
  }
  function showTip(m) {
    if (active===m) return;
    hideTip();
    if (!m) return;
    active=m;
    const p=m.p;
    const entry=(k,v)=>'<div><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>';
    tooltip.innerHTML='<strong>'+esc(p.name)+'</strong>'+badge(p)+'<div class="tip-data">'+
      entry(state.quantity?'Monthly bill':'Per '+UNITS[state.unit],formatMoney(p.cost))+
      (p.fee ? entry('Best PAYG',formatMoney(p.apiCost))+entry(p.membership?'Membership':'Plan allowance',p.membership?formatMoney(p.fee):formatMultiplier(p.multiplier)) : '')+
      entry(METRICS[state.metric].title,p.score?.toFixed(1)??'—')+
      entry('Est. output speed',p.speed?Math.round(p.speed)+' tok/s':'—')+'</div>';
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
    else if (close(camera.pitch) && close(yaw-Math.PI/2)) onSnap('ability');
    else if (close(camera.pitch+Math.PI/2) && close(yaw)) onSnap('fast');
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
    if (!m || moved) return;
    hideTip();
    onPick(m.p);
  });
  plot.addEventListener('focusin',e=>showTip(markFrom(e.target)));
  plot.addEventListener('focusout',hideTip);
  plot.addEventListener('keydown',e=>{
    const m=markFrom(e.target);
    if (m && (e.key==='Enter' || e.key===' ')) {e.preventDefault(); hideTip(); onPick(m.p);return;}
    if (e.key==='+'||e.key==='=') zoom(1.4);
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
