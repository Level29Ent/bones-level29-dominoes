// Two isolated browser contexts play through the deployed WebSocket service.
// Usage: node scripts/e2e-multiplayer.mjs [game-url]
// Set PLAYWRIGHT_MODULE to the installed Playwright module path if it is not a local dependency.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.argv[2]||'http://127.0.0.1:4350/';
const artifacts=resolve(process.env.E2E_ARTIFACTS||'/tmp/bones-e2e');
await mkdir(artifacts,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const errors=[];
const contexts=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function context(){
 const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 contexts.push(c);
 await c.grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(base).origin});
 // Optional local relay is used only for pre-deployment development checks.
 if(process.env.E2E_LOCAL_RELAY){
   const local=process.env.E2E_LOCAL_RELAY;
   await c.route('https://bones-multiplayer.l3v3l29.workers.dev/**',async route=>{
     const req=route.request();const u=new URL(req.url());
     const response=await route.fetch({url:local+u.pathname+u.search});
     await route.fulfill({response});
   });
   await c.routeWebSocket(/bones-multiplayer\.l3v3l29\.workers\.dev/,ws=>{
     const u=new URL(ws.url());
     const server=ws.connectToServer(local.replace(/^http/,'ws')+u.pathname+u.search);
     ws.onMessage(m=>server.send(m));server.onMessage(m=>ws.send(m));
   });
 }
 const p=await c.newPage();
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 p.states=[];p.sockets=[];
 p.on('websocket',ws=>{
   p.sockets.push(ws.url());
   ws.on('framereceived',f=>{
     try{const m=JSON.parse(String(f.payload));if(m.type==='state'&&m.snapshot)p.states.push(m);}catch{}
   });
 });
 return p;
}
const latest=p=>p.states[p.states.length-1];
async function until(fn,label,timeout=20000){
 const end=Date.now()+timeout;
 while(Date.now()<end){if(await fn())return;await sleep(100);}
 throw new Error('Timed out: '+label);
}
async function noOverflow(p,label){
 const ok=await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
 assert.ok(ok,label+' has horizontal overflow');
}
try{
 const a=await context(),b=await context();
 await a.goto(base);
 await a.locator('#player-name').fill('Host Nia');
 await a.locator('[data-action="avatar"][data-value="nia"]').click();
 await a.locator('[data-action="capacity"][data-value="4"]').click();
 await a.locator('[data-action="blitz"][data-value="off"]').click();
 await a.locator('[data-action="create"]').click();
 await a.locator('.room-code').waitFor();
 await until(()=>latest(a),'host connection');
 const code=(await a.locator('.room-code').innerText()).trim();
 assert.match(code,/^[A-Z0-9]{5}$/);
 await a.locator('[data-action="copy-link"]').click();
 const invite=await a.locator('#invite-url').inputValue();
 assert.equal(invite,'https://level29ent.github.io/bones-level29-dominoes/?room='+code);
 assert.equal(await a.evaluate(()=>navigator.clipboard.readText()),invite);

 const target=base.startsWith('https://level29ent.github.io/')?invite:new URL('?room='+code,base).href;
 await b.goto(target);
 await b.getByRole('heading',{name:'Join Room'}).waitFor();
 assert.equal(await b.locator('#join-code').inputValue(),code);
 assert.equal(await b.evaluate(()=>localStorage.getItem('bones-name')),null);
 await b.locator('#player-name').fill('Friend Mei');
 await b.locator('[data-action="avatar"][data-value="mei"]').click();
 await noOverflow(b,'join');
 await b.screenshot({path:resolve(artifacts,'join.png'),fullPage:true});
 await b.locator('#join-form button[type="submit"]').click();
 await b.locator('.room-code').waitFor();
 await until(async()=> (await a.locator('.seats').innerText()).includes('Friend Mei'),'friend appears in host lobby');
 assert.equal(latest(a).snapshot.seats[1].avatar,'mei');
 assert.equal(await b.locator('[data-action="start"]').count(),0);
 await noOverflow(a,'lobby');
 await a.screenshot({path:resolve(artifacts,'lobby.png'),fullPage:true});

 await a.getByRole('button',{name:'Start Match (Fill Empty Seats with Bots)'}).click();
 await until(()=>latest(a)?.snapshot.game&&latest(b)?.snapshot.game,'both players start');
 for(const p of [a,b]){
   assert.deepEqual(latest(p).snapshot.seats.map(s=>s.kind),['human','human','ai','ai']);
   const v=latest(p);
   v.snapshot.game.players.forEach((pl,i)=>{
     if(i!==v.seat)assert.ok(pl.hand.every(t=>t.id.startsWith('hidden-')));
   });
 }

 const played=[0,0];
 const deadline=Date.now()+60000;
 while((played[0]<1||played[1]<1)&&Date.now()<deadline){
   let acted=false;
   for(const [i,p] of [a,b].entries()){
     const v=latest(p),g=v.snapshot.game;
     if(g.phase!=='playing'||g.turn!==v.seat)continue;
     const tile=p.locator('.hand-tile.playable').first();
     if(await tile.count()){
       const id=await tile.getAttribute('data-value');
       await tile.click();
       await p.locator('[data-action="place"]').first().click();
       await until(()=>[a,b].every(q=>latest(q).snapshot.game.events.some(e=>e.type==='play'&&e.player===v.seat&&e.tileId===id&&latest(q).snapshot.game.seq>g.seq)),'synchronized domino play');
       for(const q of [a,b])await q.locator('.board-tile[data-tile="'+id+'"]').waitFor();
       played[i]++;acted=true;
     }else{
       const action=p.locator('[data-action="draw"],[data-action="pass"]').first();
       if(await action.count()){
         await action.click();
         await until(()=>latest(p).snapshot.game.seq!==g.seq,'draw or pass');
         acted=true;
       }
     }
   }
   if(!acted)await sleep(150);
 }
 assert.ok(played[0]>0&&played[1]>0,'both humans played a domino');
 await noOverflow(a,'host game');await noOverflow(b,'guest game');
 await a.screenshot({path:resolve(artifacts,'game-host.png'),fullPage:true});
 await b.screenshot({path:resolve(artifacts,'game-guest.png'),fullPage:true});

 // Close the friend's page to simulate a disconnect, then reopen the invitation.
 await b.goto('about:blank');
 await until(()=>latest(a).snapshot.game.players[1].isAI,'AI takes over disconnected friend');
 await b.goto(target);
 await until(()=>latest(b)&&!latest(a).snapshot.game.players[1].isAI&&latest(b).seat===1&&!latest(b).snapshot.game.players[1].isAI,'friend reconnects');
 await b.locator('#game-shell').waitFor();

 // The host can also refresh without ending the table.
 const gameId=latest(a).snapshot.game.id;
 a.states.length=0;
 await a.reload();
 await until(()=>latest(a)?.snapshot.game?.id===gameId,'host refresh restores match');

 await a.setViewportSize({width:320,height:568});
 await noOverflow(a,'320px game');

 // Leave explicitly and verify offline solo play.
 await a.locator('[data-action="leave"]').first().click();
 if(await a.locator('[data-action="confirm-leave"]').count())await a.locator('[data-action="confirm-leave"]').click();
 await a.context().setOffline(true);
 await a.locator('[data-action="solo"]').click();
 await a.locator('#game-shell').waitFor();
 assert.equal(await a.locator('.opponent').count(),3);

 assert.ok(a.sockets.length&&b.sockets.length);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({ok:true,base,code,invite,played,sockets:[...a.sockets,...b.sockets],errors,artifacts},null,2));
}catch(e){
 for(const [i,c] of contexts.entries()){
   for(const p of c.pages())try{await p.screenshot({path:resolve(artifacts,'failure-'+i+'.png'),fullPage:true});}catch{}
 }
 console.error(e);console.error('Browser errors:',errors);
 process.exitCode=1;
}finally{
 await browser.close();
}
