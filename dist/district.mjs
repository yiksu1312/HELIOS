// Seeded, synthetic Irvine study blocks. All coordinates in metres.
export const STUDY_HOURS = Array.from({length:17},(_,i)=>9+i/2);
export const DISTRICTS = [
  {id:142,name:"Campus Core",kind:"Mixed-use campus"},
  {id:206,name:"Market Square",kind:"High-rise retail"},
  {id:315,name:"Garden Walk",kind:"Low-rise residential"}
];
export function random(seed) {
  let n=seed>>>0;
  return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296};
}
export function district(seed=142) {
  const rng=random(seed);
  const buildings=[],trees=[],candidates=[],samples=[],routes=[],parks=[];
  const zone=seed===142?0:seed===206?1:seed===315?2:seed%3;
  const parkCell=zone===1?[0,1]:zone===2?[-1,0]:[0,0];
  for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
    const cx=a*64,cz=b*64;
    if((a===parkCell[0]&&b===parkCell[1])||(zone===2&&a===1&&b===-1)){
      parks.push({x:cx,z:cz});
      for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
        if(!i||!j||rng()<.13)continue;
        trees.push({x:cx+i*8+rng()*2-1,z:cz+j*8+rng()*2-1,r:2.5+rng()*1.4,y:4+rng()*1.5});
      }
      continue;
    }
    const high=(b<0?1.14:.86)*[1,1.38,.62][zone];
    const dir=rng()<.5;
    for(const i of [-1,1]){
      const joined=rng()<.43;
      for(const j of (joined?[0]:[-1,1])){
        const width=13+Math.floor(rng()*6), depth=joined?31+Math.floor(rng()*9):13+Math.floor(rng()*6);
        const h=Math.max(6,Math.round((7+Math.pow(rng(),1.45)*29)*high/3)*3);
        const x=cx+(dir?i:j)*10.5,z=cz+(dir?j:i)*10.5;
        buildings.push({x,z,w:dir?width:depth,d:dir?depth:width,h,style:Math.floor(rng()*5),key:buildings.length});
      }
    }
    for(const i of [-1,1])for(const j of [-1,1]){
      if(rng()<.58)trees.push({x:cx+i*20.8,z:cz+j*20.8,r:2.1+1.7*rng(),y:4.2+rng()});
    }
  }
  // Two pedestrian axes along each primary street. Separate segments
  // preserve the crosswalks while allowing demand to vary by block.
  for(const vertical of [true,false]){
    const point=(p,q)=>vertical?{x:p,z:q}:{x:q,z:p};
    for(const road of [-96,-32,32,96])for(const side of [-1,1]){
      const inner=Math.abs(road)<90;
      if(!inner&&Math.sign(road)===side)continue;
      const lane=road+side*8;
      const axisDemand=(inner?1.25:.72)*(.65+rng()*.85);
      const route={vertical,lane,road,side,from:-100,to:100,start:samples.length};
      for(let i=0;i<3;i++){
        const center=64*(i-1);
        const demand=axisDemand*(.55+rng()*1.22);
        for(let step=-32;step<32;step+=2){
          samples.push({...point(lane,center+step+1),weight:demand});
        }
        for(const shift of [-15,0,15]){
          const position=point(road+side*6.6,center+shift);
          const r=4.1+rng()*.85;
          if(rng()<.14)trees.push({...position,r:r*.86,y:5.7});
          else candidates.push({...position,r,y:r+2.45});
        }
      }
      route.end=samples.length;
      routes.push(route);
    }
  }
  return {seed,buildings,trees,candidates,samples,routes,parks};
}
