// One cohort = one benchmark release, task set, harness and timing convention.
// Optional measured runs never inherit scores or prices from the public board.
export function measuredRuns(source) {
  const {benchmark,release,harness,runs}=source;
  const valid=s=>typeof s==='string' && /^[\w .:+/-]{1,100}$/.test(s);
  if(![benchmark,release,harness].every(valid) || !runs?.length) throw Error('Invalid workload identity');
  const scores={}, variants=Object.create(null);
  const scored=runs.some(run=>run.attempts.some(a=>a.score!=null));
  let taskSet;
  for(const {model,effort,attempts} of runs) {
    if(![model,effort].every(s=>typeof s==='string' && /^[a-z0-9][a-z0-9-]*$/.test(s)))
      throw Error('Invalid model or reasoning effort');
    const key=model+'--effort-'+effort;
    if(Object.hasOwn(scores,key)) throw Error('Duplicate workload variant');
    const ids=attempts.map(a=>a.id).sort();
    if(!ids.length || !ids.every(valid) || new Set(ids).size!==ids.length ||
       (taskSet && taskSet!==JSON.stringify(ids))) throw Error('Incompatible task set');
    taskSet=JSON.stringify(ids);
    const mean=field=>{
      const values=attempts.map(a=>a[field]);
      if(values.some(n=>n==null)) return null;
      if(values.some(n=>!Number.isFinite(n)||n<0)) throw Error('Invalid '+field);
      return values.reduce((sum,n)=>sum+n,0)/values.length;
    };
    const binary=attempts.every(a=>typeof a.passed==='boolean');
    const success=binary?attempts.filter(a=>a.passed).length/ids.length:null;
    if(attempts.some(a=>a.score>100 || a.seconds===0)) throw Error('Invalid task result');
    // Never replace missing graded scores with pass rates within a cohort.
    const score=scored?mean('score'):binary?100*success:null;
    const usage={input:mean('input'),cache:mean('cache'),output:mean('output'),reasoning:mean('reasoning')};
    scores[key]={model,effort,score,success,usage,tasks:ids.length,seconds:mean('seconds'),
      tokens:usage.output!=null && usage.reasoning!=null?usage.output+usage.reasoning:null};
    (variants[model]??=[]).push(key);
  }
  return {benchmark,release,harness,scores,variants};
}

// A what-if scenario, not a reconstruction of Arena's bill. Give every
// setting the same prompt budget and vary the recorded output independently.
export const arenaDefaults={arenaInput:100000,arenaCached:50};
export function arenaProfiles(series,{arenaInput=arenaDefaults.arenaInput,arenaCached=arenaDefaults.arenaCached}) {
  if(!Number.isInteger(arenaInput) || arenaInput<0 || arenaInput>1e9 ||
     !Number.isInteger(arenaCached) || arenaCached<0 || arenaCached>100) throw Error('Invalid Arena assumptions');
  const scores={}, variants=Object.create(null);
  const cache=arenaInput*arenaCached/100;
  for(const [key,result] of Object.entries(series.scores)) {
    if(!result.modelKey || !(result.tokens>0)) continue;
    (variants[result.modelKey]??=[]).push(key);
    scores[key]={...result,estimated:true,usage:{input:arenaInput-cache,cache,output:result.tokens}};
  }
  return {scores,variants};
}

export function adjustedTask(offer,bench) {
  if(bench?.usage) {
    // Disjoint billed counts. Reasoning is billed as output, exactly once.
    let cost=0;
    // Arena's output median is one assumed billable total. Its reasoning
    // split is unavailable. Measured runs require both disjoint counts.
    const kinds=bench.estimated?['input','cache','output']:['input','cache','output','reasoning'];
    for(const kind of kinds) {
      const count=bench.usage[kind], rate=offer[kind==='reasoning'?'output':kind];
      if(!Number.isFinite(count) || count<0) return null;
      if(count===0) continue;
      if(!Number.isFinite(rate) || rate<0) return null;
      cost+=count*rate;
    }
    return cost/1e6;
  }
  // LiveBench's coding spend includes cache discounts but its input average
  // spans suites. Only estimate for approximately proportional list rates.
  if(!bench?.task || !bench.input || !bench.output) return null;
  const x=offer.input/bench.input, y=offer.output/bench.output;
  if(!(x>0 && y>0) || Math.max(x,y)/Math.min(x,y)>1.005) return null;
  return bench.task*(x+y)/2;
}

export const heavyUnit=load=>load.basis==='tasks'?'task':'mix';
export const taskMetric=id=>id==='coding'||id==='runs'||id==='arenaTasks'||id==='arenaPlans';
