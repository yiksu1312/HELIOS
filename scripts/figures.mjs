// Redraw the README chart from stored results. No fonts or plotting packages needed.
import {readFileSync,writeFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync(new URL('../research/'+name+'.json',import.meta.url),'utf8'));
const b=read('benchmark').summary;
const chart=[
 ['Random sites',b.randomPP,'#7890a8'],
 ['Foot traffic only',b.demandPP,'#94b3ce'],
 ['Full greedy',b.greedyPP,'#67d9bc'],
 ['ML shortlist + search',b.hybridPP,'#ffc263']
];
const rows=chart.map(([key,gain,color],i)=>{
  const cy=i*51+125,width=gain*48;
  return `<text x="36" y="${cy+7}">${key}</text>
    <rect x="279" y="${cy-9}" width="576" height="18" rx="4" fill="#1e3042"/>
    <rect x="279" y="${cy-9}" width="${width.toFixed(3)}" height="18" rx="4" fill="${color}"/>
    <text x="968" text-anchor="end" fill="${color}" font-weight="600" y="${cy+7}">+${gain.toFixed(3)}</text>`;
}).join('\n');
const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 337" role="img" aria-labelledby="title desc">
  <title id="title">Greedy search and the learned shortlist tie for first</title>
  <desc id="desc">Mean additional pedestrian shade across ${b.testDistricts} held-out synthetic districts in percentage points. ${chart.map(([n,v])=>n+' '+v.toFixed(3)).join(', ')}.</desc>
  <rect width="1000" height="337" rx="16" fill="#0d1826"/>
  <g font-family="Segoe UI,Arial,sans-serif" fill="#e7eff9" font-size="20">
    <text x="36" y="44" font-weight="600" font-size="25">How much shade does each plan add?</text>
    <text x="36" y="77" fill="#a9bfd0" font-size="17">Mean gain over existing shade   ·   ${b.testDistricts} held-out districts   ·   ${b.budget} trees per plan</text>
    <text x="968" y="77" text-anchor="end" fill="#a9bfd0" font-size="17">Percentage points</text>
    ${rows}
    <path d="M279 303H855" stroke="#42576b"/>
    ${[0,3,6,9,12].map(x=>'<text x="'+(279+x*48)+'" text-anchor="middle" y="325" fill="#93adbf" font-size="15">'+x+'</text>').join('')}
  </g>
</svg>\n`;
writeFileSync(new URL('../docs/media/benchmark.svg',import.meta.url),svg);
