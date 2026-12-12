import {benchmark} from './model.mjs';
import {STUDY_HOURS} from './district.mjs';
export function hourly(study,mask){
  return study.hours.map((_,t)=>{
    let sum=0,weight=0;
    for(let j=0;j<study.sampleCount;j++){
      const k=t*study.sampleCount+j;weight+=study.weights[k];sum+=mask[k]*study.weights[k];
    }
    return weight?sum/weight:null;
  });
}
export function chart(study,scores,other,hour,comparing){
  const data=hourly(study,scores.mask),ref=hourly(study,study.base),alt=other?hourly(study,other.mask):[];
  const max=Math.ceil(Math.max(.15,...data,...ref,...alt)*10)/10;
  const Y=v=>65-61*v/max;
  // Preserve every sampled value. The chart connects them linearly.
  const line=a=>a.map((v,i)=>v===null?'':(i&&a[i-1]!==null?'L':'M')+(3+i*16)+' '+Y(v)).join(' ');
  const curve=line(data),last=data.findLastIndex(v=>v!==null);
  const shade=last>=0?curve+'L'+(3+16*last)+' 65L3 65Z':'';
  const marks=[0,1,2,3,4].map(i=>'<line x1="'+(3+i*64)+'" y1="4" x2="'+(3+i*64)+'" y2="65" stroke="#93b1c52e" stroke-dasharray="2 4"/>').join('');
  const labels=['9 AM','11 AM','1 PM','3 PM','5 PM'].map((n,i)=>'<text font-size="12" x="'+(3+i*64)+'" y="85" fill="#a6b5c6" text-anchor="'+(i===0?'start':i===4?'end':'middle')+'">'+n+'</text>').join('');
  const idx=Math.min(16,Math.max(0,(hour-9)*2)),lo=Math.floor(idx),hi=Math.ceil(idx);
  const val=data[lo]*(1-idx+lo)+data[hi]*(idx-lo);
  const cursor=hour>=9&&hour<=17&&data[lo]!==null&&data[hi]!==null?
    '<path d="M'+(3+idx*16)+' 4v61" stroke="#dae6ed82" stroke-dasharray="3 3"/><circle r="4" cx="'+(3+idx*16)+'" cy="'+Y(val)+'" fill="#75f6cc" stroke="#15382f" stroke-width="1.5"/>':'';
  return '<svg viewBox="0 0 262 90" preserveAspectRatio="none"><defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#52e6bb" stop-opacity=".36"/><stop offset="1" stop-color="#52e6bb" stop-opacity=".01"/></linearGradient></defs>'+
  marks+labels+'<path d="M3 65H259" stroke="#506276"/><path d="'+shade+'" fill="url(#area)"/><path d="'+line(ref)+'" fill="none" stroke="#9cacc2" stroke-width="1.5" stroke-dasharray="4 4"/>'+
  '<path d="'+curve+'" stroke-linejoin="round" fill="none" stroke="#65e6bd" stroke-width="2.3"/>'+
  (comparing?'<path d="'+line(alt)+'" fill="none" stroke="#ffc255" stroke-linejoin="round" stroke-width="2.3"/>':'')+cursor+'</svg>';
}
export function durationLabel(hour){
  const min=Math.round(hour*60),h=Math.floor(min/60);
  return (h%12||12)+':'+String(min%60).padStart(2,'0')+(h>=12?' PM':' AM');
}
export function pct(v,places=1){return v===null?'No direct sun':(v*100).toFixed(places)+'%'}
export function pp(v,n=2){return (v>=0?'+':'')+(100*v).toFixed(n)+' pp'}
export function modelCard(scene,study,proposal,ai,simple){
  const b=benchmark;
  return `<h2>Inside the model</h2>
  <p>HELIOS ranks planting sites with a learned model. A separate geometry engine checks how much shade each plan actually produces on the sampled district.</p>
  <div class="gridnum"><div><strong>${scene.candidates.length}</strong>Sites</div><div><strong>${proposal.shortlist.length}</strong>Shortlisted</div><div><strong>20</strong>Selected</div></div>
  <h3>Current district · 20 trees</h3>
  <table><thead><tr><th>Strategy</th><th>Daily shade</th></tr></thead><tbody>
  <tr><td>Existing buildings and trees</td><td>${pct(study.baseline,3)}</td></tr>
  <tr><td>Full greedy search</td><td>${pct(simple.coverage,3)}</td></tr>
  <tr class="metric"><td>Learned shortlist + search</td><td>${pct(ai.coverage,3)}</td></tr></tbody></table>
  <p>${Math.abs(ai.coverage-simple.coverage)<1e-9?'Both strategies tie on this grid.':('Hybrid minus greedy is '+pp(ai.coverage-simple.coverage,3)+'.')} Full greedy is faster at this scale. The model is useful for testing how much we lose by filtering sites.</p>
  <h3>What the model learned</h3>
  <p>${b.treeCount} boosted regression trees of depth ${b.depth} predict the shade added by one tree. Inputs include foot traffic, existing shade, crown size and five approximate solar footprints. Greedy selection on the top 40% accounts for overlap. Up to eight swaps refine the plan.</p>
  <h3>Held-out synthetic districts</h3>
  <p>${b.trainingSites.toLocaleString('en-US')} sites in ${b.trainDistricts} districts for training. ${b.testSites.toLocaleString('en-US')} sites in ${b.testDistricts} separate districts for evaluation. Mean absolute error per tree was <strong>${b.maePP.toFixed(4)} pp</strong>, versus ${b.coarseMaePP.toFixed(4)} pp for coarse geometry.</p>
  <table><thead><tr><th>20 trees per district</th><th>Mean gain</th></tr></thead><tbody>
  ${[['Random',b.randomPP],['Foot traffic only',b.demandPP],['Full greedy',b.greedyPP],['Learned shortlist + search',b.hybridPP]].map(([name,value])=>'<tr><td>'+name+'</td><td>+'+value.toFixed(3)+' pp</td></tr>').join('')}
  </tbody></table>
  <h3>Where the model fails</h3>
  <p>Over 1,095 map-days on the three demo layouts, the hybrid won 13 times, tied 954 times and lost 128 times against greedy. In Garden Walk on December 21, one useful site missed the cutoff by one rank. Swapping it in wins by 0.075 percentage points.</p>
  <button class="secondary" id="showFailure">Explore the one-tree counterexample</button>
  <h3>Independent check</h3>
  <p>For the original Campus Core on June 21, the 20-tree recommendation reached 29.23% from 16.18%. Branch-and-bound verified the best score for these 99 sites on this grid. A separate 0.5 m / 5-minute ray simulation estimated a gain of 12.91 pp versus 13.05 pp on the main grid.</p>
  <p>All results are simulated. This is a fixed-day design study. Crown growth, weather, temperature, costs, utility conflicts and measured pedestrian counts are outside the model.</p>`;
}
export function scoringCard(scene,study){
  return `<h2>How shade is scored</h2>
  <p>At each time, HELIOS checks whether a ray from a sidewalk sample to the sun intersects a building or a spherical tree crown. A point shaded by two trees counts once.</p>
  <p><strong>Daily shade</strong> is the fraction of all sunlit-hour pedestrian demand covered by shadows. Each sidewalk sample has a fixed simulated traffic weight. The study uses ${scene.samples.length.toLocaleString('en-US')} points every 2 m, at ${STUDY_HOURS.length} half-hour timestamps from 9 AM to 5 PM. Times below the horizon carry zero weight.</p>
  <p><strong>Baseline</strong> includes ${scene.buildings.length} current buildings and ${scene.trees.length} established trees. Adding new trees increases shade by the number of percentage points (pp) shown in green. Building edits change the baseline for both competitors.</p>
  <p><strong>Local solar time</strong> places solar noon at 12 PM. Moving the clock changes the street overlay and the current shadow, while the daily score stays fixed. Changing the date recalculates the day.</p>
  <p><strong>Scope</strong> is a synthetic district at 33.64° N in the Irvine area. Colors show modeled exposure on sidewalks. The white moving dots illustrate walking routes. Neither the scene nor the foot traffic is a survey of the city.</p>
  <p>Scored observations today: <strong>${study.weights.reduce((n,w)=>n+(w>0?1:0),0).toLocaleString('en-US')}</strong>.</p>`;
}
export const guide=`<h2>Design a shaded walk</h2>
  <p>Try to shade the busiest sidewalks with 20 trees. The first map opens with eight editable starter trees, marked by green rings.</p>
  <ol>
  <li><strong>Explore</strong> by dragging the district. Shift-drag or use two fingers to pan. Scroll or pinch to zoom. The square grid button switches to a top view.</li>
  <li><strong>Plant</strong> by choosing a plus. Select a ringed crown to remove it. Hover over a site to preview its contribution.</li>
  <li><strong>Buildings</strong> lets you select a structure, edit its height and move it within its block. The score updates for the changed street.</li>
  <li><strong>Optimize with AI</strong> opens a synchronized comparison. Keep your work or adopt the proposal. <strong>Challenge AI</strong> gives each side 20 new trees and starts you with an empty plan.</li>
  <li><strong>Model</strong> shows how training and independent checks work. Try the winter example where one swap beats the recommendation.</li>
  </ol>
  <p>Choose a district or date to rerun the study. The timeline shows apparent solar time. The score always covers the full study window.</p>
  <p>Keyboard shortcuts include V, T and B for the tools, R to reset the camera, Ctrl Z to undo and Ctrl Y to redo. With the map focused, use arrow keys to orbit, +/- to zoom and Enter to select the highlighted site or building while editing.</p>`;
