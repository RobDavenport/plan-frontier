export function isPeak(date = new Date()) {
  const hour = date.getUTCHours();
  return date.getUTCDay() % 6 !== 0 && ((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10));
}

export function mixedRate(offer, {input=75,cached=0}) {
  if (cached && !Number.isFinite(offer.cache)) return null;
  const reads=cached/100, share=input/100;
  const prompt=offer.input*(1-reads)+(reads ? offer.cache*reads : 0);
  return prompt*share + offer.output*(1-share);
}

export const mimoOffPeak = (date=new Date()) => date.getUTCHours()>=16;

export function activeTier(tiers,peak,now) {
  return tiers.find(t=>(t.peakOnly===undefined || t.peakOnly===!!peak) &&
    (!t.until || Date.parse(t.until)>now.getTime()));
}
