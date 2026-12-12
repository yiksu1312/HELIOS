import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { district, STUDY_HOURS, DISTRICTS } from '../dist/district.mjs';
import { buildStudy, evaluate } from '../dist/physics.mjs';
import { optimize, rank } from '../dist/optimizer.mjs';
import { projectCamera } from '../dist/renderer.mjs';
import { hourly } from '../dist/analysis.mjs';
import { offlinePage } from '../scripts/offline.mjs';

test('portable build contains the current editor, weights and engine', () => {
  const checkedIn = readFileSync(new URL('../HELIOS.html',import.meta.url),'utf8');
  const lf = s => s.replaceAll('\r\n','\n');
  assert.equal(lf(checkedIn) === lf(offlinePage()), true, 'Rebuild with node scripts/offline.mjs HELIOS.html');
  assert.doesNotMatch(checkedIn, /<script\s+[^>]*src=|<link\s+rel="stylesheet"/i);
});

test('the winter one-site swap remains reproducible without changing budget', () => {
  const scene=district(315), study=buildStudy(scene,355,STUDY_HOURS);
  const {ids,predictions,shortlist}=optimize(scene,355,study,20);
  assert.equal(shortlist.length,38);
  assert.equal(rank(predictions).indexOf(78)+1,39);
  assert.ok(ids.includes(7)&&!ids.includes(78));
  const alternative=ids.map(i=>i===7?78:i);
  assert.equal(new Set(alternative).size,20);
  const delta=evaluate(study,alternative).coverage-evaluate(study,ids).coverage;
  assert.equal((delta*100).toFixed(3),'0.075');
});

test('transforms are invertible for tilted, north-up and aerial cameras', () => {
  for(const pitch of [0.32,0.75,Math.PI/2]){
    for(const yaw of [0,Math.PI/2,3.624,-10.47]){
      const p=projectCamera({x:7,z:15,pitch,yaw},900,600,460,290,3.5);
      for (const [x,z,y] of [[12,18,0],[-89,8.5,39],[3,-21,6.3]]){
        const back=p.world(...p.pt(x,z,y),y);
        assert.ok(Math.hypot(back.x-x,back.z-z)<1e-8);
      }
    }
  }
});

test('a daily score equals the mean of visible slots, excluding night', () => {
  for(const {id} of DISTRICTS){
    const scene=district(id);
    for(const day of [80,172,266,355]){
      const s=buildStudy(scene,day,STUDY_HOURS);
      const plan=evaluate(s,optimize(scene,day,s,20).ids);
      const points=hourly(s,plan.mask);
      if(day===355)assert.equal(points.at(-1),null);
      const valid=points.filter(x=>x!==null);
      assert.ok(Math.abs(plan.coverage-valid.reduce((a,b)=>a+b,0)/valid.length)<1e-10);
    }
  }
});
