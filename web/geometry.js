// Plots use an explicit camera and data coordinates, so zoom, pointer hits and
// accessible labels all refer to the same points. No WebGL or external runtime.
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const neutral = () => ({ zoom: 1, dx: 0, dy: 0, yaw: -.59, pitch: .41 });

export function scale(values, axis, padding, logCost) {
  const min = Math.min(...values), max = Math.max(...values);
  const log = axis === 'cost' && min > 0 && (logCost ?? max / min >= 6);
  const f = log ? Math.log10 : x => x;
  const inv = log ? x => 10 ** x : x => x;
  const gap = f(max) - f(min) || (axis === 'score' ? 8 : Math.abs(min) * .3 || 10);
  const lo = f(min) - (max === min ? .5 : padding) * gap;
  const hi = f(max) + (max === min ? .5 : padding) * gap;
  const position = n => (f(n) - lo) / (hi - lo);
  const value = portion => inv(lo + portion * (hi - lo));
  return { position, value, log };
}

export function ticks(scale, from, to, pixels, spacing, axis, ceiling=Infinity) {
  const min = scale.value(from), max = scale.value(to);
  const many = Math.max(2, Math.floor(pixels / spacing)), values = [];
  if (scale.log && max / min >= 5) {
    const density = many / Math.log10(max / min);
    const bases = density > 8 ? [1,2,3,4,5,6,7,8,9] : density >= 3 ? [1,2,5] :
      density >= 1.65 ? [1,3] : [1];
    for (let place = Math.floor(Math.log10(min)); place <= Math.ceil(Math.log10(max)); place++) {
      for (const digit of bases) values.push(digit * 10 ** place);
    }
  } else {
    const raw = (max - min) / many;
    const base = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map(v => v*base).find(v => v >= raw) || base * 10;
    for (let k = Math.ceil(min / step); k <= Math.floor(max / step) && values.length < 100; k++) {
      values.push(+(k * step).toPrecision(10));
    }
  }
  let last = -Infinity;
  return values.filter(n => {
    if (n < min || n > max || (n < 0 && axis!=='score') || (axis === 'score' && n > ceiling)) return false;
    const pixel = scale.position(n) * pixels / (to - from);
    if (pixel - last < spacing * .78) return false;
    last = pixel;
    return true;
  });
}

export function zoomAt(c, factor, x, y, bounds) {
  const z = clamp(c.zoom * factor, 1, 20);
  const pivot = (delta, anchor) => anchor - (anchor - delta) * (z / c.zoom);
  c.dx = pivot(c.dx, x - bounds.cx);
  c.dy = pivot(c.dy, y - bounds.cy);
  c.zoom = z;
  limitPan(c, bounds);
}

export function limitPan(c, bounds) {
  const limit = (n, span) => clamp(n, -span * (c.zoom - 1) / 2, span * (c.zoom - 1) / 2);
  c.dx = limit(c.dx, bounds.w);
  c.dy = limit(c.dy, bounds.h);
}

export function boundsFor(width, height) {
  const left = width <= 600 ? 35 : 55, right = width - (width <= 600 ? 19 : 36);
  const top = width <= 600 ? 37 : 40, bottom = height - 58;
  return { left, right, top, bottom, w:right-left, h:bottom-top, cx:(left+right)/2, cy:(top+bottom)/2 };
}

export function project3d(camera, bounds) {
  const cos = Math.cos(camera.yaw), sin = Math.sin(camera.yaw);
  const elev = Math.sin(camera.pitch), tilt = Math.cos(camera.pitch);
  // X is price, Y is height, and faster models recede into the scene. At
  // home, moving toward a better value on any axis takes you up the screen.
  const footprint = Math.abs(sin) + Math.abs(cos);
  const scale = Math.min(bounds.w * .91 / footprint, bounds.h * 2.24) * camera.zoom;
  const vertical = bounds.h * .91 / (Math.abs(tilt) + footprint*Math.abs(elev)) * camera.zoom;
  return (x, y, z) => {
    const a = x - .5, b = y - .5, d = .5 - z;
    const depth = d * cos - a * sin;
    return {
      x: bounds.cx + camera.dx + (a * cos + d * sin) * scale,
      y: bounds.cy + camera.dy - (b * tilt - depth * elev) * vertical,
      depth: depth * tilt + b * elev
    };
  };
}

const overlap = (a, b, gap = 0) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap &&
  a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

function crosses(box, segment) {
  const [p, q] = segment;
  // Parametric clipping, including vertical and horizontal segments.
  let from = 0, to = 1;
  for (const [start, end, min, size] of [[p.x,q.x,box.x,box.w], [p.y,q.y,box.y,box.h]]) {
    if (end === start) {
      if (start < min || start > min + size) return false;
      continue;
    }
    const a = (min - start) / (end - start), b = (min + size - start) / (end - start);
    from = Math.max(from, Math.min(a,b));
    to = Math.min(to, Math.max(a,b));
    if (from > to) return false;
  }
  return true;
}

// Dense pairs are placed first. Prefer open space next to a point and use a
// leader for distant captions. Never force overlapping labels onto a small plot.
export function placeLabels(marks, bounds, edges, small, reserved=[]) {
  const dots = marks.map(p => ({x:p.x-8, y:p.y-8, w:16, h:16, mark:p}));
  const occupied = [...reserved, ...dots];
  const nearest = p => Math.min(...marks.filter(q => q !== p).map(q => Math.hypot(p.x-q.x, p.y-q.y)));
  const priority = marks.filter(p => p.label ?? p.front).map(p => ({ p, distance: nearest(p) }));
  const rank=p=>p.pinned ? 0 : p.front ? 1 : 2;
  priority.sort((a,b) => rank(a.p)-rank(b.p) || a.distance-b.distance || a.p.x-b.p.x);
  const labels = [];
  for (const { p } of priority) {
    const w = p.width + 4, h = p.height;
    const minX=bounds.left-1, maxX=bounds.right+6-w, minY=bounds.top-10, maxY=bounds.bottom-2-h;
    if (minX>maxX || minY>maxY) continue;
    const directions = [[1,0],[-1,0],[1,-1],[-1,1],[1,1],[-1,-1],[0,-1],[0,1]];
    // Sliding a caption along an edge makes the very first and last models
    // readable even when there is no room to centre the label above the dot.
    const positions = new Set();
    let best, bestCost = Infinity;
    for (const span of [13, 25, 43, 65, 88, 116]) {
      for (const [i, [vx,vy]] of directions.entries()) {
        const x = clamp(p.x + (vx < 0 ? -w - span : vx > 0 ? span : -w/2),minX,maxX);
        const y = clamp(p.y + (vy < 0 ? -h - span : vy > 0 ? span : -h/2),minY,maxY);
        const box = { x, y, w, h };
        const position = Math.round(y)*10000 + Math.round(x);
        if (positions.has(position)) continue;
        positions.add(position);
        if (occupied.some(b => overlap(b, box, small ? 2 : 4))) continue;
        const anchor = {x:clamp(p.x,x,x+w),y:clamp(p.y,y,y+h)};
        const distance = Math.hypot(p.x-anchor.x, p.y-anchor.y);
        if (distance < 11 || distance > (small ? 80 : 112)) continue;
        const cost = distance + i * .72 + edges.filter(e => crosses(box, e)).length * 80 +
          labels.filter(l => crosses(l.box,[p,anchor])).length * 110 +
          dots.filter(o=>o.mark!==p && crosses(o,[p,anchor])).length*130 +
          labels.filter(l=>l.leader && crosses(box,[l.point,l.anchor])).length*110;
        if (cost < bestCost) {
          bestCost = cost;
          best = { box, anchor, point:p, leader:distance>20 || priority.some(q =>
            q.p!==p && Math.hypot(q.p.x-anchor.x,q.p.y-anchor.y)<distance+5) };
        }
      }
      if (bestCost < span+8) break;
    }
    if (!best && !p.dim) {
      // Search the gaps left between existing captions. The nearest free
      // rectangle is often offset by a few pixels on a narrow screen.
      for (let y=Math.max(minY,p.y-h-88); y<=Math.min(maxY,p.y+88); y+=4) {
        for (let x=Math.max(minX,p.x-w-88); x<=Math.min(maxX,p.x+88); x+=6) {
          const anchor = {x:clamp(p.x,x,x+w),y:clamp(p.y,y,y+h)};
          const distance=Math.hypot(p.x-anchor.x,p.y-anchor.y);
          if (distance>88 || distance<11 || distance>bestCost) continue;
          const box={x,y,w,h};
          if (occupied.some(o=>overlap(o,box,2))) continue;
          const cost=distance + edges.filter(e=>crosses(box,e)).length*65 +
            labels.filter(l=>crosses(l.box,[p,anchor]) || (l.leader && crosses(box,[l.point,l.anchor]))).length*110;
          if (cost<bestCost) {
            bestCost=cost;
            best={box,anchor,point:p,leader:true};
          }
        }
      }
    }
    if (best) {
      labels.push(best);
      occupied.push(best.box);
    }
  }
  return labels;
}
