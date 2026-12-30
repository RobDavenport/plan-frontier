// Optional publisher links are kept out of pricing, rankings, and citations.
import referrals from './referrals.json' with { type: 'json' };
import { escape as esc } from './ui.js';

const destinations={
  nexus:{name:'Fireworks Nexus', url:'https://docs.fireworks.ai/nexus/plans'},
  routerplus:{name:'RouterPlus', url:'https://routerplus.com/deepseek-pass/'},
  vercel:{name:'Vercel', url:'https://vercel.com/docs/ai-gateway/token-pass'},
  command:{name:'Command Code', url:'https://commandcode.ai/docs/resources/pricing-limits'},
  opencode:{name:'OpenCode', url:'https://opencode.ai/console/go'},
  openkodo:{name:'OpenKodo', url:'https://openkodo.ai/pricing'},
  mimo:{name:'Xiaomi MiMo', url:'https://mimo.mi.com/docs/en-US/price/token-plan'}
};

export function providerLink(source, links=referrals) {
  const id=source==='commandPlans'?'command':source;
  const provider=destinations[id];
  if (!provider) return '';
  const ordinary='<a href="'+provider.url+'" target="_blank" rel="noopener noreferrer">'+provider.name+' plans ↗</a>';
  let referral;
  try { referral=new URL(links[id]); } catch { return ordinary; }
  const domain=new URL(provider.url).hostname;
  if (referral.protocol!=='https:' || referral.port || referral.username || referral.password ||
      !(referral.hostname===domain || referral.hostname.endsWith('.'+domain))) return ordinary;
  return '<span class="referral"><a href="'+esc(referral.href)+'" target="_blank" rel="sponsored nofollow noopener noreferrer">'+
    provider.name+' plans ↗ (referral)</a> · The site owner may earn credit or a commission. '+
    'Rankings are independent. '+ordinary+'</span>';
}
