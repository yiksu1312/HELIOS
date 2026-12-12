const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),url=require('node:url'),assert=require('node:assert/strict');
const app=url.pathToFileURL(path.resolve(process.argv[2]||'HELIOS.html')).href;
const dir=path.resolve(__dirname,'../artifacts/qa');fs.mkdirSync(dir,{recursive:true});
const failure=[],errors=[],warnings=[];
const pass=t=>console.log('PASS',t);
const tryIt=async(t,fn)=>{try{await fn();pass(t)}catch(err){console.log('FAILED',t,err.message);failure.push([t,err.message])}};
const warn=(...a)=>{warnings.push(a);console.log('WARN',...a)};
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--disable-background-networking','--disable-gpu','--no-first-run']});
  try{
    const makePage=async opts=>{
      const p=await b.newPage(opts);p.setDefaultTimeout(8000);
      p.on('pageerror',e=>{console.log('PAGEERROR',e.message);errors.push(e.message)});
      p.on('console',m=>{if(m.type()==='error'){console.log('ERROR',m.text());errors.push(m.text())}});
      await p.route(/^https?:/,r=>{errors.push('unexpected URL '+r.request().url());return r.abort()});
      await p.goto(app);await p.waitForSelector('#coverage span');
      return p;
    };
    const p=await makePage({viewport:{width:1280,height:720},acceptDownloads:true,reducedMotion:'reduce'});
    const L=s=>p.locator(s), click=s=>L(s).click(), read=s=>L(s).textContent(), count=async()=>Number(await read('#count b')), screenshot=async name=>p.screenshot({path:path.join(dir,name+'.png')});
    const wait=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const reload=async()=>{await p.reload();await p.waitForSelector('#coverage span');await wait()};
    const download=async ext=>{
      const [dl]=await Promise.all([p.waitForEvent('download'),click('#'+ext)]);
      const f=path.join(dir,dl.suggestedFilename());await dl.saveAs(f);return f;
    };
    await tryIt('initial state',async()=>{
      assert.equal(await count(),8);assert.equal(await read('#coverage'),'19.8%');assert.equal(await L('#day option').count(),365);
      assert.equal(await L('#district option').count(),3);assert.equal(await read('#clock b'),'3:00 PM');assert.equal(await L('#undo').isDisabled(),true);
    });
    await tryIt('plant/remove, undo and redo',async()=>{
      await click('#clear');assert.equal(await count(),0);
      await p.mouse.move(421,401);assert.match(await read('#tip'),/Plant/);
      await p.mouse.click(421,401);assert.equal(await count(),1);await wait();
      await p.mouse.move(421,383);await wait();assert.match(await read('#tip'),/Remove/);
      await p.mouse.click(421,383);assert.equal(await count(),0);
      await click('#undo');assert.equal(await count(),1);await click('#redo');assert.equal(await count(),0);await click('#undo');await click('#undo');assert.equal(await count(),0);await click('#undo');assert.equal(await count(),8);
    });
    await tryIt('camera rotation, zoom, pan, fit, top and north',async()=>{
      await reload();const needle=()=>L('#needle').evaluate(o=>o.style.transform),orig=await needle();
      await p.mouse.move(760,400);await p.mouse.down();await p.mouse.move(880,465,{steps:5});await p.mouse.up();await wait();assert.notEqual(await needle(),orig);
      const sc=()=>L('#scale').evaluate(o=>o.style.width),sc0=await sc();
      await click('#plus');await wait();assert.notEqual(await sc(),sc0);await click('#minus');await wait();assert.equal(await sc(),sc0);
      await click('#compass');await wait();assert.equal(await needle(),'rotate(0rad)');
      await click('#top');await wait();await screenshot('top');
      await p.keyboard.down('Shift');await p.mouse.move(760,400);await p.mouse.down();await p.mouse.move(850,460,{steps:4});await p.mouse.up();await p.keyboard.up('Shift');await wait();
      await click('#fit');await wait();assert.equal(await needle(),orig);
    });
    await tryIt('layers and pedestrian toggle',async()=>{
      for(const [k,label] of [['demand','Foot traffic'],['plain',''],['sun','Sun exposure']]){
        await click('#layers');await click('[data-layer="'+k+'"]');if(label)assert.equal(await read('#legendName'),label);else assert(await L('#legend').isHidden());
      }
      await click('#layers');await L('#walkers').check();await L('#walkers').uncheck();await click('#layers');assert(await L('#layerMenu').isHidden());
    });
    await tryIt('play, pause, time slider, study date and district',async()=>{
      await reload();const curve=await read('#coverage');await click('#play');await p.waitForTimeout(500);await click('#play');assert.notEqual(await read('#clock b'),'3:00 PM');assert.equal(await read('#coverage'),curve);
      await L('#hour').press('End');assert.equal(await read('#clock b'),'6:00 PM');
      await L('#day').selectOption('355');assert.notEqual(await read('#coverage'),curve);assert.equal(await read('#instant'),'Night');
      await L('#district').selectOption('206');assert.equal(await count(),0);await L('#day').selectOption('172');await click('#curve');assert.equal(await read('#clock b'),'1:00 PM');
    });
    await tryIt('edit and move actual building then reset',async()=>{
      await reload();await click('#build');await p.mouse.click(681,210);await wait();await screenshot('building');
      assert(await L('#building').isVisible());const h0=await L('#height').inputValue(),sc0=await read('#coverage');
      await L('#height').press('Home');await wait();assert.equal(await read('#heightText'),'3 m');assert.notEqual(await read('#coverage'),sc0);
      const mv=L('[data-move]:enabled').first();assert(await mv.isVisible());const direction=await mv.textContent();
      await mv.click();await wait();console.log('Building moved',direction,await read('#buildingTitle'));await click('#restore');await wait();
      assert.equal(await L('#height').inputValue(),h0);assert.equal(await read('#coverage'),sc0);await click('#undo');assert.notEqual(await read('#coverage'),sc0);
    });
    await tryIt('full 20-tree challenge, over-budget, compare & adopt',async()=>{
      await reload();await click('#challenge');await click('#start');assert.equal(await count(),0);assert(await L('#build').isDisabled());
      const pts=[[421,401],[474,376],[528,352],[649,298],[702,273],[756,249],[785,284],[731,308],[678,332],[663,376],[696,416],[729,455],[789,466],[817,500],[871,476],[924,452],[896,417],[842,442],[668,521],[614,545]];
      for(const [idx,pt] of pts.entries()){await p.mouse.click(...pt);assert.equal(await count(),idx+1)}
      await p.mouse.click(560,402);assert.equal(await count(),20);
      await click('#optimize');await wait();assert(await L('#mapB').isVisible());assert.match(await read('#alternative'),/AI leads|beat the AI|matched/);
      await click('#optimize');assert.equal(await read('#coverage'),'29.2%');assert.equal(await read('#planName'),'AI plan');
      await click('#compare');assert.match(await read('#alternative'),/matched/);
      await click('#design');await click('#undo');assert(await L('#build').isDisabled());assert.equal(await count(),20);
    });
    await tryIt('counterexample, 20 equal sites and precise win, undo',async()=>{
      await reload();await click('#method');await click('#showFailure');await wait();assert.equal(await L('#district').inputValue(),'315');assert.equal(await L('#day').inputValue(),'355');assert.equal(await count(),20);
      console.log('Counterexample:',await read('#alternative'));assert.match(await read('#alternative'),/0.075 pp/);await screenshot('counterexample');
      await p.keyboard.press('Control+z');assert.equal(await L('#district').inputValue(),'142');assert.equal(await count(),8);assert.equal(await L('#day').inputValue(),'172');
      if(await read('#clock b')!=='3:00 PM')warn('Counterexample undo leaves changed viewing time',await read('#clock b'));
    });
    await tryIt('PNG, CSV and JSON export round trip',async()=>{
      await reload();await click('#export');const png=await download('png'),csv=await download('csv'),json=await download('json');
      const buf=fs.readFileSync(png);assert.equal(buf.slice(1,4).toString(),'PNG');assert.equal(buf.readUInt32BE(16),2064);assert.equal(buf.readUInt32BE(20),1132);
      const rows=fs.readFileSync(csv,'utf8').split(/\r?\n/);assert.equal(rows.length,18);assert(rows.every(r=>r.split(',').length===7));
      const obj=JSON.parse(fs.readFileSync(json,'utf8'));assert.equal(obj.scene.samples.length,1152);assert.equal(obj.layout.ids.length,8);assert.equal(obj.study.aiIds.length,20);assert(Math.abs(obj.study.ai-.292275)<.00001);
      await click('#close');await L('#district').selectOption('315');assert.equal(await count(),0);await click('#export');
      await L('#file').setInputFiles(json);await L('#dialog').waitFor({state:'hidden'});assert.equal(await read('#coverage'),'19.8%');assert.equal(await read('#planName'),'Imported plan');assert.equal(await count(),8);assert.equal(await L('#district').inputValue(),'142');
      await click('#export');await L('#file').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{"fake":true}')});await p.waitForTimeout(200);assert.match(await read('#loadMessage'),/valid/);await click('#close');
    });
    await tryIt('keyboard plant, select, zoom, undo',async()=>{
      await reload();await L('#scene').focus();await p.keyboard.press('t');await p.keyboard.press('ArrowRight');await wait();await p.keyboard.press('Enter');assert.equal(await count(),9);
      await p.keyboard.press('Enter');assert.equal(await count(),8);await p.keyboard.press('b');await p.keyboard.press('ArrowRight');assert(await L('#building').isVisible());await p.keyboard.press('Escape');assert(await L('#building').isHidden());
    });
    await tryIt('mobile compare, challenge, score and exports',async()=>{
      const m=await makePage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
      const tap=s=>m.locator(s).tap();
      await tap('#compare');await m.waitForTimeout(200);await m.screenshot({path:path.join(dir,'mobile-compare.png')});
      await tap('#design');await tap('#collapse');await tap('#challenge');await tap('#start');assert.equal(await m.locator('#count b').textContent(),'0');
      await m.screenshot({path:path.join(dir,'mobile-plant.png')});await tap('#optimize');await tap('#optimize');assert.equal(await m.locator('#count b').textContent(),'20');
      await tap('#method');await tap('#showFailure');await m.waitForTimeout(200);await m.screenshot({path:path.join(dir,'mobile-win.png')});await tap('#export');assert(await m.locator('#json').isVisible());await tap('#close');
      for(const [width,height] of [[320,568],[375,667],[667,375],[768,1024],[820,1180],[821,650],[1024,768]]){
        await m.setViewportSize({width,height});await tap('#design');await m.waitForTimeout(90);await m.screenshot({path:path.join(dir,'screen-'+width+'.png')});
        const overlaps=await m.evaluate(()=>{
          const rects=['.identity','nav','.header-right','#tools','#layers','#time','#panel','#legend','#mapButtons'].map(k=>[k,document.querySelector(k).getBoundingClientRect()]);const pairs=[];
          for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){
            const [k,r]=rects[i],[l,s]=rects[j];const area=Math.max(0,Math.min(r.right,s.right)-Math.max(r.left,s.left))*Math.max(0,Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top));if(area>4)pairs.push([k,l,Math.round(area)]);
          }return pairs;
        });if(overlaps.length)warn('Mobile overlap '+width+'x'+height,overlaps);
      }
      await m.close();
    });
  }finally{await b.close();fs.writeFileSync(path.join(dir,'summary.json'),JSON.stringify({failure,errors,warnings},null,2));console.log({failure,errors,warnings});process.exitCode=failure.length||errors.length?1:0}
})().catch(e=>{console.error(e);process.exitCode=1});
