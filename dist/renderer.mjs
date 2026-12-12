import {sun,groundShadows,buildStudy,evaluate} from './physics.mjs';
import {random} from './district.mjs';

const PI=Math.PI, TAU=PI*2;
const clamp=(x,a,b)=>Math.min(b,Math.max(x,a));
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const rgb=a=>'rgb('+a.map(x=>Math.round(clamp(x,0,255))).join(',')+')';
const fill=(c,color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
function circle(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();
}
function path(c,pts,color,stroke,width=1){
  c.beginPath();for(const [x,y] of pts)c.lineTo(x,y);c.closePath();
  if(color){c.fillStyle=color;c.fill()}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
}
function gradient(c,ax,ay,bx,by,a,b){
  const g=c.createLinearGradient(ax,ay,bx,by);g.addColorStop(0,a);g.addColorStop(1,b);return g;
}
function stamp(w,h){
  const el=document.createElement('canvas');el.width=w;el.height=h;return el;
}
// Orthographic world-to-screen transform. The camera looks down from +z at yaw 0.
export function projectCamera(view,w,h,cx,cy,scale){
  const si=Math.sin(view.yaw),co=Math.cos(view.yaw),pitch=Math.sin(view.pitch);
  const rise=scale*Math.cos(view.pitch),a=scale*co,b=scale*si*pitch,c=-scale*si,d=scale*co*pitch;
  const tx=cx-view.x*a-view.z*c,ty=cy-view.x*b-view.z*d;
  return {a,b,c,d,tx,ty,w,h,scale,rise,si,co,pitch,
    pt:(x,z,y=0)=>[a*x+c*z+tx,b*x+d*z+ty-rise*y],
    world:(u,v,y=0)=>{const dx=(u-tx)/scale,dz=(v-ty+rise*y)/scale/pitch;
      return {x:co*dx+si*dz,z:-si*dx+co*dz}},
    apply(ctx){ctx.transform(a,b,c,d,tx,ty)}
  };
}

// Tree crowns are seeded clusters of leaves, lit from upper left and cached as sprites.
const crowns=new Map();
function crown(style,newTree) {
  const key=style+(newTree?100:0);
  if(crowns.has(key))return crowns.get(key);
  const el=stamp(144,144),c=el.getContext('2d'),rng=random(13+style*45);
  const dark=newTree?[12,91,63]:[13,57,57],light=newTree?[158,255,171]:[[119,189,147],[85,175,151],[141,201,144],[91,174,132]][style%4];
  const shade=(v)=>rgb(mix(dark,light,clamp(v,0,1)));
  const clumps=[];
  for(let i=0;i<82;i++){
    const t=i*2.4,r=Math.sqrt(rng())*.88,x=r*Math.cos(t),y=r*Math.sin(t);
    clumps.push({x,y,z:Math.sqrt(1-r*r),r:9+rng()*13});
  }
  clumps.sort((a,b)=>a.z-b.z);
  circle(c,72,72,53,shade(.06));
  for(const f of clumps){
    const u=72+f.x*61,v=72+f.y*61,k=.48*f.z-.22*f.x-.36*f.y+rng()*.21;
    const g=c.createRadialGradient(u-f.r*.32,v-f.r*.45,1,u,v,f.r);
    g.addColorStop(0,shade(k+.14));g.addColorStop(.72,shade(k-.21));g.addColorStop(1,shade(k-.56));
    circle(c,u,v,f.r,g);
    for(let j=0;j<21;j++){
      const dx=rng()-.5,dy=rng()-.5;
      circle(c,u+dx*1.45*f.r,v+dy*1.45*f.r,1+rng()*3,shade(k+rng()*.34-.24-.45*dy-.35*dx));
    }
  }
  crowns.set(key,el);return el;
}
function tree(c,p,t,idx,added,alpha){
  const [u,v]=p.pt(t.x,t.z,t.y),r=p.scale*t.r;
  if(u<-r||v<-r||u>p.w+r||v>p.h+r)return;
  c.globalAlpha=alpha;
  fill(c,'#574e42',u-.22*p.scale,v,.44*p.scale,p.rise*t.y);
  const size=r*2.14;
  if(added){c.shadowColor='#64ffbca3';c.shadowBlur=Math.min(18,p.scale*2.4)}
  c.drawImage(crown(idx%4,added),u-size/2,v-size/2,size,size);
  if(added){
    c.shadowBlur=0;c.strokeStyle='#b0ffcc';c.lineWidth=1.25;
    c.beginPath();c.arc(u,v,r*1.07,0,TAU);c.stroke();
  }
  c.globalAlpha=1;
}
function block(c,p,q,s,alpha,active){
  const {x,z,w,d,h,style=0,key=0}=q;
  const [u,v]=p.pt(x,z,h),margin=(w+d)*p.scale*.57;
  if(u<-margin||u>p.w+margin||v>p.h+margin||v+p.rise*h<-margin)return;
  c.save();c.globalAlpha=alpha;
  const ax=p.si>=0?1:-1,az=p.co>=0?1:-1;
  const ambient=[.92,1,.82,.98,.93][style];
  // Two visible vertical planes. The facade material is evaluated in local metres.
  function facade(nx,nz,length,A,B){
    if(p.rise<.16||Math.abs(A)<.03)return;
    const illumination=.12+.7*Math.max(0,s.x*nx+s.z*nz)+.16*(nz!==0);
    const [sx,sy]=p.pt(x+nx*w/2,z+nz*d/2,h);
    const wall=mix([53,74,99],[182,200,211],illumination).map(k=>k*ambient);
    c.save();c.transform(A,B,0,p.rise,sx,sy);
    const l=-length/2;
    fill(c,gradient(c,0,0,0,h,rgb(wall),rgb(wall.map(t=>t*.52))),l,0,length,h);
    const floors=Math.max(2,Math.round(h/3.38)),fh=h/floors;
    const cols=Math.max(3,Math.floor(length/2.75)),step=(length-1.2)/cols;
    const rng=random(key*157+135);
    for(let row=0;row<floors;row++){
      const y=row*fh+.76;
      const glass=rgb(mix([21,42,63],[91,130,149],illumination*(1-.38*row/floors)));
      fill(c,glass,l+.58,y,length-1.16,fh*.56);
      fill(c,'rgba(222,243,255,.27)',l+.1,row*fh+.15,length-.2,.14);
      for(let j=0;j<cols;j++){
        const wx=l+.6+j*step,lit=rng();
        if(lit>.938)fill(c,lit>.994?'#ffe2a4':'#bbada0',wx+.21,y+.16,step-.39,fh*.41);
        else if(lit>.67)fill(c,'rgba(180,210,223,.21)',wx+.2,y+.1,step-.31,fh*.45);
        fill(c,rgb(wall),wx,y,style===3?.44:.19,fh*.56);
      }
    }
    if(style===1||style===4)for(let j=1;j<cols;j+=style===4?1:2)
      fill(c,'rgba(177,201,216,.45)',l+.6+j*step,0,.29,h);
    fill(c,'rgba(8,19,35,.4)',l,h-.85,length,.85);
    fill(c,'#c0d3df75',l,0,.18,h);
    fill(c,'#dce7eb94',l,0,length,.24);
    c.restore();
  }
  facade(0,az,w,p.a,p.b);facade(ax,0,d,p.c,p.d);
  c.save();p.apply(c);c.translate(x,z);c.translate(-p.si*h*p.rise/(p.pitch*p.scale),-p.co*h*p.rise/(p.pitch*p.scale));
  const a=-w/2,b=-d/2;
  const roof=mix([113,138,161],[212,224,231],.32+.55*Math.max(0,s.y)).map(x=>x*ambient);
  const tint=(n)=>rgb(roof.map(k=>k*n));
  fill(c,tint(1.12),a,b,w,d);
  fill(c,tint(.7),a+.38,b+.38,w-.76,d-.76);
  fill(c,gradient(c,a,b,w/2,d/2,tint(.88),tint(1.01)),a+.67,b+.7,w-1.3,d-1.33);
  if(style===2||style===4){
    const sw=Math.max(1,Math.floor((w-4)/4)),sd=Math.max(1,Math.floor((d-4)/4));
    for(let i=0;i<sw;i++)for(let j=0;j<sd;j++){
      fill(c,'#314e6a12',a+2+i*4,b+2+j*4,3.84,3.84);
    }
  }
  if(style===1||style===3){
    // Photovoltaic strips.
    for(let i=0;i<Math.min(5,Math.floor((w-4)/2.4));i++)
      for(let j=0;j<Math.min(4,Math.floor((d-3)/5));j++){
        fill(c,'#4c637a',a+1.6+i*2.45,b+1.8+j*2,2.12,1.67);
        fill(c,'#7694aa',a+1.6+i*2.45,b+1.8+j*2,2.12,.27);
      }
  }
  const rw=Math.min(5.4,w*.28),rd=Math.min(4.5,d*.27);
  const dx=-s.x*1.45/Math.max(.35,s.y),dz=-s.z*1.45/Math.max(.35,s.y);
  fill(c,'rgba(21,38,55,.32)',w/2-rw-2+dx,d/2-rd-2+dz,rw,rd);
  fill(c,'#6c8194',w/2-rw-2,d/2-rd-2,rw,rd);
  fill(c,tint(1.19),w/2-rw-2.2,d/2-rd-2.3,rw,rd);
  for(let j=0;j<2;j++){
    fill(c,tint(.66),a+1.5+2.7*j,d/2-4,2.1,2.1);
    circle(c,a+2.55+2.7*j,d/2-2.95,.77,tint(.43));
    circle(c,a+2.55+2.7*j,d/2-2.95,.47,tint(.72));
  }
  if(active){
    fill(c,'#ffc44d4d',a,b,w,d);c.lineWidth=.55;c.strokeStyle='#ffd176';c.strokeRect(a,b,w,d);
  }
  c.restore();c.restore();
}

function surroundings(scene){
  const rng=random(1987),blocks=[];
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    if(Math.max(Math.abs(i),Math.abs(j))<=2)continue;
    for(const a of [-1,1])for(const b of [-1,1]){
      blocks.push({x:i*64+a*11,z:j*64+b*11,w:13+5*rng(),d:13+5*rng(),h:6+22*rng(),style:Math.floor(rng()*5),key:200+blocks.length,context:true});
    }
  }
  return blocks;
}
function ground(c,scene){
  const el=stamp(2880,2880),g=el.getContext('2d');g.scale(4,4);g.translate(360,360);
  fill(g,'#172737',-360,-360,720,720);
  const rng=random(115);
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    g.save();g.translate(64*i,64*j);
    const inside=Math.max(Math.abs(i),Math.abs(j))<=2;
    fill(g,inside?'#65788a':'#3c5266',-26.5,-26.5,53,53);
    fill(g,inside?'#485f70':'#34485c',-26,-26,52,52);
    fill(g,inside?'#526878':'#344957',-22,-22,44,44);
    for(let k=-20;k<=20;k+=4){
      fill(g,'#1a36452c',-26,k,52,.14);fill(g,'#1a36452c',k,-26,.14,52);
    }
    for(let turn=0;turn<4;turn++){
      g.rotate(PI/2);
      for(let k=-22;k<23;k+=4)fill(g,'#9dacba8a',k,-32,2,.17);
      fill(g,'#83939f9c',-22,-27.25,44,.16);
      for(let k=0;k<6;k++)fill(g,'#bec8c9ab',-24,-27.6-k*.8,2.05,.45);
      if(rng()<.74){
        const x=rng()*32-18;
        fill(g,'#06121a7c',x-.4,-30.9,4.6,2.2);
        fill(g,rng()<.4?'#b7c4d0':'#6c7a88',x,-30.7,4,1.75);
        fill(g,'#35495c',x+.74,-30.58,2.35,1.5);
        fill(g,'#aebcc5',x+1.26,-30.58,1.32,1.5);
      }
    }
    g.restore();
  }
  for(const park of scene.parks){
    g.save();g.translate(park.x,park.z);
    fill(g,'#355e56',-22,-22,44,44);
    for(let i=0;i<2500;i++)circle(g,rng()*43-21.5,rng()*43-21.5,.5*rng(),'#84b99227');
    for(let i=0;i<4;i++){
      g.rotate(PI/2);
      fill(g,'#9cacaa',-1.2,-23,2.4,23);
      fill(g,'#748c8a',-19,-19,38,1.5);
      fill(g,'#a4ada593',-8,-10,16,.7);
      for(let j=0;j<3;j++)fill(g,'#b09d81',-16+j*12,-16.8,3,.9);
    }
    circle(g,0,0,10,'#859f98');circle(g,0,0,8.6,'#3d776a');
    circle(g,0,0,6.2,'#c5cebf');circle(g,0,0,5.6,'#275b6c');
    circle(g,0,0,5,'#4daeaf');circle(g,0,0,3.8,'#4cbaba');
    circle(g,0,0,1.7,'#82d7cc');circle(g,0,0,.77,'#dcf3e6');
    g.restore();
  }
  for(const b of scene.buildings){
    g.save();g.shadowBlur=23;g.shadowColor='#041421d6';fill(g,'#172932',b.x-b.w/2,b.z-b.d/2,b.w,b.d);g.restore();
  }
  return el;
}

// Draw a continuous light field along sampled sidewalks. Colors interpolate the
// exposed and shadowed samples. No temperature values are inferred.
function exposure(scene,day,hour,ids,mode,mask){
  const el=stamp(1350,1350),c=el.getContext('2d');
  c.scale(6,6);c.translate(112.5,112.5);
  const field=mode==='demand';
  const hit=field?null:evaluate(buildStudy(scene,day,[hour]),ids).mask;
  for(const route of scene.routes){
    const {vertical,lane,start,end}=route;
    const grad=c.createLinearGradient(vertical?lane:-96,vertical?-96:lane,vertical?lane:96,vertical?96:lane);
    for(let i=start;i<end;i++){
      const sample=scene.samples[i],t=(i-start+.5)/(end-start),weight=sample.weight;
      const color=field?rgb(mix([54,133,192],[255,102,145],clamp(weight/3.2,0,1))):
        hit[i]?'#36cbb5':rgb(mix([255,214,93],[255,72,29],clamp(weight/2.5,0,1)));
      grad.addColorStop(t,color);
    }
    c.beginPath();c.moveTo(vertical?lane:-96,vertical?-96:lane);c.lineTo(vertical?lane:96,vertical?96:lane);
    c.strokeStyle=grad;c.lineCap='round';
    for(const [width,a] of [[8,.09],[6,.13],[4,.23],[2.9,.53],[1.8,.7]]){
      c.globalAlpha=a;c.lineWidth=width;c.stroke();
    }
  }
  return el;
}
function getContext(el){return el.getContext('2d')}
function prepare(el,w,h,ratio){
  if(el.width!==Math.round(w*ratio)||el.height!==Math.round(h*ratio)){
    el.width=Math.round(w*ratio);el.height=Math.round(h*ratio);
  }
  const c=getContext(el);c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);return c;
}
export function createRenderer(host){
  const layers=Array.from({length:4},()=>{const el=stamp(1,1);host.appendChild(el);return el});
  const [terrain,people,objects,handles]=layers;
  let scene,back,view,roads,colorKey='',heat,context,cam,sorted=[],lastTraffic=0;
  function render(o) {
    view=o;
    const {w,h,cx,cy,scale,ratio,day,hour,ids,layer}=o;
    if(scene!==o.scene||roads!==o.geometryKey){
      scene=o.scene;roads=o.geometryKey;back=ground(null,scene);context=surroundings(scene);colorKey='';
    }
    cam=projectCamera(o.camera,w,h,cx,cy,scale);
    const p=cam,s=sun(day,hour),g=prepare(terrain,w,h,ratio);
    fill(g,'#0d1c2b',0,0,w,h);
    g.save();p.apply(g);
    g.drawImage(back,-360,-360,720,720);
    g.beginPath();
    for(const polygon of groundShadows(scene,day,hour,ids)){
      g.moveTo(...polygon[0]);for(let i=1;i<polygon.length;i++)g.lineTo(...polygon[i]);g.closePath();
    }
    g.fillStyle='rgba(4,15,35,.58)';g.fill();
    if(s.y<=0)fill(g,'#0a1427cf',-360,-360,720,720);
    const key=[day,hour,layer,...ids].join(',');
    if(layer!=='plain'&&(s.y>0||layer==='demand')){
      if(key!==colorKey){heat=exposure(scene,day,hour,ids,layer);colorKey=key}
      g.drawImage(heat,-112.5,-112.5,225,225);
    }
    g.restore();
    const c=prepare(objects,w,h,ratio);
    sorted=[...context,...scene.buildings,...scene.trees.map((t,i)=>({...t,idx:i})),...ids.map(id=>({...scene.candidates[id],idx:id,added:true}))];
    const depth=t=>t.x*p.si+t.z*p.co;
    sorted.sort((a,b)=>depth(a)-depth(b));
    for(const q of sorted){
      const dist=Math.max(Math.abs(q.x),Math.abs(q.z));
      const alpha=(q.context?.35:dist>99?.74:1);
      if(q.r)tree(c,p,q,q.idx,q.added,alpha);
      else block(c,p,q,s,alpha,q.key===o.selected);
    }
    // Context fades towards district edges, while the active site stays crisp.
    const fade=c.createRadialGradient(cx,cy,Math.min(w,h)*.22,cx,cy,Math.max(w,h)*.64);
    fade.addColorStop(0,'rgba(5,16,29,0)');fade.addColorStop(.48,'rgba(5,16,29,.13)');fade.addColorStop(1,'rgba(4,13,25,.84)');
    fill(c,fade,0,0,w,h);
    if(s.y<.13)fill(c,'rgba(11,21,47,'+clamp(.13-s.y,0,.45)+')',0,0,w,h);
    overlay();traffic(performance.now(),true);
  }
  function target(x,z,r=0){
    const [u,v]=cam.pt(x,z,r);return {u,v};
  }
  function positions(i){
    const t=scene.candidates[i];
    return target(t.x,t.z,view.ids.includes(i)?t.y:0);
  }
  function pickSite(x,y){
    let nearest=null,min=Math.max(13,cam.scale*3.1);
    scene.candidates.forEach((t,i)=>{
      const {u,v}=positions(i),distance=Math.hypot(x-u,y-v);
      if(distance<min){nearest=i;min=distance}
    });
    return nearest;
  }
  function pickBuilding(x,y){
    for(let i=sorted.length-1;i>=0;i--){
      const b=sorted[i];if(!b.h||b.context)continue;
      const low=cam.world(x,y),high=cam.world(x,y,b.h);
      let t0=0,t1=1;
      for(const [key,size] of [['x',b.w],['z',b.d]]){
        const v=high[key]-low[key],offset=b[key]-low[key];
        if(Math.abs(v)<1e-8){if(Math.abs(offset)>size/2)t1=-1}
        else {const a=(offset-size/2)/v,d=(offset+size/2)/v;
          t0=Math.max(t0,Math.min(a,d));t1=Math.min(t1,Math.max(a,d))}
      }
      if(t1>=t0)return b.key;
    }
    return null;
  }
  function overlay(hover=null){
    if(!cam)return;
    const {w,h,ratio,tool,ids}=view,c=prepare(handles,w,h,ratio);
    if(view.focusSite!=null){
      const id=view.focusSite,{u,v}=positions(id),r=Math.max(10,scene.candidates[id].r*cam.scale*1.23);
      c.lineWidth=2;c.strokeStyle='#ffcd6c';c.beginPath();c.arc(u,v,r,0,TAU);c.stroke();
      c.beginPath();c.moveTo(u,v-r);c.lineTo(u,v-r-14);c.stroke();
      c.fillStyle='#0c1b2e';c.beginPath();c.roundRect(u-32,v-r-36,64,23,6);c.fill();
      c.font='600 13px Segoe UI, sans-serif';c.textAlign='center';c.fillStyle='#ffd181';c.fillText('Site '+(id+1),u,v-r-20);
    }
    if(tool!=='plant')return;
    scene.candidates.forEach((t,i)=>{
      const {u,v}=positions(i),active=i===hover,added=ids.includes(i);
      const radius=active?10:clamp(cam.scale*1.25,5,8);
      if(added&&!active)return;
      circle(c,u,v,radius+1.5,added?'#ff997c':active?'#fff':'#a0ffdc');
      circle(c,u,v,radius,added?'#a9311b':active?'#04785d':'#0a493f');
      fill(c,'#fff',u-radius*.6,v-.8,radius*1.2,1.6);
      if(!added)fill(c,'#fff',u-.8,v-radius*.6,1.6,radius*1.2);
    });
  }
  function traffic(time,force=false){
    if(!view||(!force&&time-lastTraffic<41))return;
    lastTraffic=time;
    const {w,h,ratio,walkers}=view;
    const c=prepare(people,w,h,ratio);
    if(!walkers)return;
    let k=0;
    for(const route of scene.routes){
      const {vertical,lane,start}=route;
      for(let i=0;i<11;i++){
        k++;
        const at=((i*17.96+k*13.38+(i%2?-1:1)*time*.0025+1920000)%192+192)%192-96;
        const q=lane+Math.sin(k*2.8)*.66;
        if(scene.samples[start+Math.floor((at+96)/2)]?.weight<.7&&i%2)continue;
        const [u,v]=cam.pt(vertical?q:at,vertical?at:q);
        const size=clamp(cam.scale*.28,1,2.6);
        circle(c,u+1,v+1,size*1.4,'#20263899');circle(c,u,v-1,size,'#fffbe7');
      }
    }
  }
  return {render,pickBuilding,pickSite,overlay,traffic,positions,get camera(){return cam}};
}
