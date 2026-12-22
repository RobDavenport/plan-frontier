// Every choice is a single published score. The 3D plot is a separate chart view.
export const GAME_METRICS = {
  gamedev: { title:'GameDevBench', short:'Pass %', axis:'GameDevBench pass rate (%)',
    description:'Fix and extend existing Godot games · 333 tasks',
    measure:'Share of Godot tasks solved on the first attempt',
    link:'https://waynechi.com/gamedevbench/' },
  gamecraft: { title:'GameCraft · 2D', short:'GameCraft', axis:'GameCraft score / 100',
    description:'Build complete 2D games in Godot · 140 tasks',
    measure:'Playable 2D games scored from recorded gameplay',
    parts:{mechanics:'Mechanics', depth:'Depth', visuals:'Visuals', art:'Art'},
    summary:{mechanics:'Core game rules and controls',depth:'Content and progression',
      visuals:'Functional visuals',art:'Art and presentation'},
    link:'https://github.com/FreedomIntelligence/gamecraft-bench#main-results' },
  grail: { title:'GRAIL · 3D games', short:'GRAIL', axis:'Three.js game score / 100',
    description:'Build playable games in Three.js · 12 games',
    measure:'GRAIL-small · Mean of 12 Three.js games · Small sample',
    link:'https://www.copulalab.com/blog/gpt-6-3-astra-on-grail-small-bench' },
  frontier3d: { title:'Frontier3DBench', short:'3D score', axis:'Frontier3DBench / 100',
    description:'Blender objects, scenes and Unreal worlds · 145 tasks',
    measure:'65 objects, 65 scenes and 15 interactive worlds',
    parts:{objects:'Objects',scenes:'Scenes',worlds:'Worlds'},
    summary:{objects:'Create or reconstruct a Blender object · 65 tasks',
      scenes:'Build or edit a Blender scene · 65 tasks',
      worlds:'Interactive Unreal Engine worlds · 15 tasks'},
    link:'https://lab.einsia.ai/frontier3dbench/' },
  graphics: { title:'GRAIL · Graphics', short:'Graphics', axis:'Graphics & physics score / 100',
    description:'Graphics, CAD and physics · Interactive WebGL 2',
    measure:'Graphics, CAD and physics · 9 tasks · Completed runs only',
    primary:'Graphics & physics', parts:{webgl:'WebGL 2'},
    summary:{webgl:'Interactive WebGL 2 · 5 tasks · Completed runs only'},
    link:'https://www.copulalab.com/blog/gpt-6-3-astra-on-grail-small-bench' },
  studio3d: { title:'studio3d · Blender', short:'Blender', axis:'Blender reward × 100',
    description:'Turn briefs into Blender scenes · Geometry and AI judging',
    measure:'Blender scene quality · Mean reward × 100',
    link:'https://huggingface.co/datasets/rubenrekhi/studio3d-bench' },
  screenshot: { title:'Image to UI', short:'UI rating', axis:'Image-to-WebDev rating',
    description:'Recreate a web interface from a screenshot · Arena votes',
    measure:'Arena · Human preferences for screenshot-to-code results',
    link:'https://arena.ai/leaderboard/code/image-to-webdev', gap:50 }
};

export function gameMetrics() {
  return Object.fromEntries(Object.entries(GAME_METRICS).map(([id,m])=>[id,{
    source:id, game:true, gap:5, ceiling:id==='screenshot'?Infinity:100, ...m
  }]));
}

export function selectedPart(metric,part) {
  return Object.hasOwn(metric.parts || {},part) ? metric.parts[part] : '';
}

export function benchmarkGuide(metric,state,series,timingDate='') {
  if (!metric.game || state.view==='fast') return '';
  const name=selectedPart(metric,state.part);
  const scope=metric.parts ?
    '<div class="switch rubric" role="group" aria-label="Benchmark category">'+
    Object.entries({'':metric.primary || 'Overall',...metric.parts}).map(([id,label])=>
      '<button data-part="'+id+'" aria-pressed="'+((name?state.part:'')===id)+'">'+label+'</button>').join('')+
    '</div>':'';
  let context=name?metric.summary[state.part]:metric.measure;
  if(state.metric==='studio3d') context+=' · '+series.tasks+' tasks, '+series.repeats+' runs each';
  if(state.view==='space'||state.view==='ability') context+=' · Speed from LiveBench coding';
  if(state.unit==='task'&&state.view!=='ability') context+=state.quantity?
    ' · Volume in LiveBench coding tasks':' · Cost per LiveBench coding task';
  if(timingDate && (state.view!=='value' || state.unit==='task')) context+=' · '+timingDate;
  return scope+'<span>'+context+' <a href="'+metric.link+'" target="_blank" rel="noopener">Source ↗</a></span>';
}
