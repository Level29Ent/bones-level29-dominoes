import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLITZ_MS, canDraw, checkLocked, createDeck, createGame, drawTile, emptyBoard,
  finishRound, fivesScore, handPips, legalMoves, nextRound, openEndSum,
  passTurn, placeTile, playTile, roundToFive, tick,
} from '../src/engine/dominoes.ts';
import { chooseMove, rankMoves } from '../src/engine/ai.ts';
import type { Arm, GameState, Mode, Settings, Variant } from '../src/engine/types.ts';
import { layoutBoard } from '../src/ui/layout.ts';

const T = (id: string) => { const [a,b]=id.split('-').map(Number); return {id,a,b}; };
function game(n=2, mode: Mode='all-fives', variant: Variant='draw', seed=29): GameState {
  const settings: Settings={mode,variant,target:100,blitz:true};
  return createGame(Array.from({length:n},(_,i)=>({name:`P${i}`,isAI:i>0})),settings,seed);
}
function chain(ids: string[], mode: Mode='all-fives') {
  let b=emptyBoard();
  ids.forEach((id,i)=>{b=placeTile(b,T(id),i===0?'start':'right',mode);});
  return b;
}
function custom(n=2,mode:Mode='all-fives',variant:Variant='draw') {
  const s=game(n,mode,variant);
  s.openingTile=null;s.turn=0;
  return s;
}
function auto(s:GameState):void {
  const p=s.turn;
  if(s.phase==='round-over'){nextRound(s);return;}
  const m=chooseMove(s,p);
  if(m)playTile(s,p,m);
  else if(canDraw(s))drawTile(s,p);
  else passTurn(s,p);
}

test('double-six deck contains 28 unique tiles and 168 pips',()=>{
  const d=createDeck();
  assert.equal(d.length,28);
  assert.equal(new Set(d.map(t=>t.id)).size,28);
  assert.equal(d.filter(t=>t.a===t.b).length,7);
  assert.equal(handPips(d),168);
  assert.ok(d.every(t=>t.a>=0&&t.b<=6&&t.a<=t.b));
});
for(const n of [2,3,4]) test(`deal conserves all tiles for ${n} players`,()=>{
  const s=game(n);
  assert.equal(s.players.length,n);
  for(const p of s.players)assert.equal(p.hand.length,n===2?7:6);
  const all=[...s.players.flatMap(p=>p.hand),...s.boneyard];
  assert.equal(all.length,28);assert.equal(new Set(all.map(t=>t.id)).size,28);
  assert.equal(legalMoves(s,s.turn).length,1);
  const opening=s.players[s.turn].hand.find(t=>t.id===s.openingTile)!;
  const doubles=s.players.flatMap(p=>p.hand).filter(t=>t.a===t.b);
  if(doubles.length)assert.equal(opening.a===opening.b?opening.a:-1,Math.max(...doubles.map(t=>t.a)));
});
test('reject invalid player counts and targets',()=>{
  assert.throws(()=>game(1));assert.throws(()=>game(5));
  assert.throws(()=>createGame([{name:'a',isAI:false},{name:'b',isAI:false}],{mode:'all-fives',variant:'draw',target:75 as 100,blitz:true}));
});
test('seeded shuffles are reproducible',()=>{
  assert.deepEqual(game(3).players,game(3).players);
});
test('opening tile counts both halves and scores only positive multiples of five',()=>{
  assert.equal(openEndSum(emptyBoard()),0);
  assert.equal(openEndSum(chain(['2-3'])),5);
  assert.equal(fivesScore(5),5);assert.equal(fivesScore(0),0);assert.equal(fivesScore(7),0);
  assert.equal(fivesScore(20),20);
  assert.equal(openEndSum(chain(['5-5'])),10);
});
test('spinner side arms open only after both main ends are covered',()=>{
  let b=chain(['4-4']);
  assert.equal(b.spinnerId,'4-4');
  assert.equal(b.ends.up,undefined);
  b=placeTile(b,T('4-6'),'left','all-fives');
  assert.equal(openEndSum(b),14);
  assert.equal(b.ends.up,undefined);
  b=placeTile(b,T('1-4'),'right','all-fives');
  assert.equal(openEndSum(b),7);
  assert.ok(b.ends.up&&b.ends.down);
  b=placeTile(b,T('3-4'),'up','all-fives');
  assert.equal(openEndSum(b),10);
  b=placeTile(b,T('2-4'),'down','all-fives');
  assert.equal(openEndSum(b),12);
});
test('first double played mid-chain becomes spinner; later doubles do not',()=>{
  let b=chain(['1-2','2-6']);
  assert.equal(b.spinnerId,null);
  b=placeTile(b,T('6-6'),'right','all-fives');
  assert.equal(b.spinnerId,'6-6');
  assert.equal(openEndSum(b),13);
  assert.equal(b.ends.up,undefined);
  b=placeTile(b,T('0-6'),'right','all-fives');
  assert.ok(b.ends.up&&b.ends.down);
  assert.equal(openEndSum(b),1);
  b=placeTile(b,T('0-0'),'right','all-fives');
  assert.equal(b.spinnerId,'6-6');
  assert.equal(b.tiles.filter(t=>t.spinner).length,1);
});
test('exposed double counts twice and orientation matches connecting end',()=>{
  const b=chain(['0-3','3-3']);
  assert.equal(openEndSum(b),6);
  const c=placeTile(chain(['1-2']),T('2-5'),'right','all-fives');
  assert.equal(c.tiles[1].inner,2);assert.equal(c.tiles[1].outer,5);
  assert.throws(()=>placeTile(c,T('0-6'),'right','all-fives'));
});
test('cutthroat is a linear chain without spinner branches',()=>{
  const b=chain(['3-3','3-4','4-4'],'cutthroat');
  assert.equal(b.spinnerId,null);
  assert.deepEqual(Object.keys(b.ends).sort(),['left','right']);
});
test('All Fives awards immediate points and tracks highest slam',()=>{
  const s=custom();
  s.players[0].hand=[T('5-5'),T('0-1')];
  assert.equal(playTile(s,0,{tileId:'5-5',arm:'start'}),10);
  assert.equal(s.players[0].score,10);
  assert.equal(s.players[0].highestSlam,10);
  assert.equal(s.turn,1);
});
test('illegal and out-of-turn moves leave state unchanged',()=>{
  const s=game();
  const before=structuredClone(s);
  assert.throws(()=>playTile(s,(s.turn+1)%2,{tileId:'0-0',arm:'start'}));
  assert.throws(()=>playTile(s,s.turn,{tileId:'9-9',arm:'start'}));
  assert.deepEqual(s,before);
});
test('Cutthroat domino awards exact opposing pips',()=>{
  const s=custom(3,'cutthroat');
  s.players[0].hand=[T('5-5')];
  s.players[1].hand=[T('1-2')];
  s.players[2].hand=[T('3-6')];
  assert.equal(playTile(s,0,{tileId:'5-5',arm:'start'}),0);
  assert.equal(s.players[0].score,12);
  assert.equal(s.phase,'round-over');
  assert.deepEqual(s.roundResult?.winners,[0]);
});
test('All Fives end bonus rounds to nearest five',()=>{
  assert.equal(roundToFive(12),10);assert.equal(roundToFive(13),15);
  const s=custom();
  s.players[0].hand=[T('1-2')];s.players[1].hand=[T('3-6')];
  playTile(s,0,{tileId:'1-2',arm:'start'});
  assert.equal(s.players[0].score,10);
});
test('locked board awards round to lowest pip count',()=>{
  const s=custom(3,'cutthroat','block');
  s.board=chain(['6-6'],'cutthroat');
  s.players[0].hand=[T('0-1')];
  s.players[1].hand=[T('0-0')];
  s.players[2].hand=[T('2-3')];
  assert.equal(checkLocked(s),true);
  assert.deepEqual(s.roundResult?.winners,[1]);
  assert.equal(s.players[1].score,6);
  assert.equal(s.roundResult?.locked,true);
});
test('locked board tie gives no bonus and next round starts',()=>{
  const s=custom(2,'cutthroat','block');
  s.board=chain(['6-6'],'cutthroat');
  s.players[0].hand=[T('0-1')];s.players[1].hand=[T('0-1')];
  checkLocked(s);
  assert.deepEqual(s.roundResult?.winners,[0,1]);
  assert.deepEqual(s.roundResult?.points,[0,0]);
  nextRound(s);
  assert.equal(s.round,2);assert.equal(s.board.tiles.length,0);assert.equal(s.phase,'playing');
});
for(const n of [2,3])test(`${n}-player draw continues until a playable tile`,()=>{
  const s=custom(n);
  s.board=chain(['6-6']);
  s.players[0].hand=[T('0-1')];
  s.players[1].hand=[T('5-6')];
  s.boneyard=[T('4-6'),T('2-3')];
  assert.throws(()=>passTurn(s,0));
  assert.equal(drawTile(s,0).id,'2-3');
  assert.equal(s.turn,0);
  assert.equal(drawTile(s,0).id,'4-6');
  assert.throws(()=>drawTile(s,0));
  assert.equal(legalMoves(s,0).length,2);
});
test('empty boneyard allows passing and records known voids',()=>{
  const s=custom();
  s.board=chain(['6-6']);s.boneyard=[];
  s.players[0].hand=[T('0-1')];s.players[1].hand=[T('5-6')];
  assert.throws(()=>drawTile(s,0));
  passTurn(s,0);
  assert.equal(s.turn,1);assert.deepEqual(s.players[0].voids,[6]);
});
for(const [n,v] of [[4,'draw'],[2,'block'],[3,'block']] as [number,Variant][]) {
  test(`${n}-player ${v} mode passes without drawing`,()=>{
    const s=custom(n,'cutthroat',v);
    s.board=chain(['6-6'],'cutthroat');
    s.players.forEach(p=>p.hand=[T('0-1')]);
    s.players[1].hand=[T('5-6')];
    s.boneyard=[T('4-6')];
    assert.equal(canDraw(s),false);
    assert.throws(()=>drawTile(s,0));
    passTurn(s,0);
    assert.equal(s.turn,1);assert.equal(s.boneyard.length,1);
  });
}
test('blitz starts at three minutes and resolves highest score at expiry',()=>{
  const s=game(4);
  assert.equal(s.remainingMs,BLITZ_MS);
  s.players[2].score=45;s.players[0].score=30;
  assert.equal(tick(s,179999),false);
  assert.equal(s.remainingMs,1);
  assert.equal(tick(s,1),true);
  assert.equal(s.phase,'match-over');assert.equal(s.endReason,'time');
  assert.deepEqual(s.winners,[2]);
  assert.equal(tick(s,1000),false);
  assert.throws(()=>playTile(s,s.turn,{tileId:'0-0',arm:'start'}));
});
test('timer resolves between rounds and preserves ties',()=>{
  const s=game();
  finishRound(s,[0],false);
  s.players.forEach(p=>p.score=20);
  tick(s,BLITZ_MS+500);
  assert.equal(s.remainingMs,0);assert.deepEqual(s.winners,[0,1]);
});
test('disabled timer never expires',()=>{
  const s=game();s.settings.blitz=false;
  assert.equal(tick(s,BLITZ_MS*2),false);
  assert.equal(s.remainingMs,BLITZ_MS);assert.equal(s.phase,'playing');
});
test('target score ends match',()=>{
  const s=custom();s.players[0].score=95;
  s.players[0].hand=[T('5-5'),T('0-1')];
  playTile(s,0,{tileId:'5-5',arm:'start'});
  assert.equal(s.phase,'match-over');assert.equal(s.endReason,'target');
  assert.deepEqual(s.winners,[0]);
});
test('AI chooses the highest All Fives scoring move',()=>{
  const s=custom();
  s.board=chain(['1-2']); // ends 1 and 2
  s.players[0].hand=[T('2-3'),T('1-6'),T('0-1')];
  // 2-3 on right -> 1+3=4; 1-6 on left -> 6+2=8; 0-1 -> 2.
  s.players[0].hand.push(T('2-4')); // 1+4=5
  const m=chooseMove(s,0)!;
  assert.deepEqual(m,{tileId:'2-4',arm:'right'});
  assert.equal(rankMoves(s,0)[0].points,5);
});
test('AI blocks an opponent known to lack a suit',()=>{
  const s=custom(2,'cutthroat');
  s.board=chain(['1-2'],'cutthroat');
  s.players[0].hand=[T('1-3'),T('1-4'),T('3-3'),T('4-5')];
  // Simplify to two choices with equal weight.
  s.players[0].hand=[T('1-3'),T('1-4')];
  s.players[1].voids=[2,3];
  assert.deepEqual(chooseMove(s,0),{tileId:'1-3',arm:'left'});
});
test('AI sheds heavy doubles early',()=>{
  const s=custom(2,'cutthroat');s.board=chain(['1-6'],'cutthroat');
  s.players[0].hand=[T('6-6'),T('1-6'),T('0-6')];
  assert.equal(chooseMove(s,0)?.tileId,'6-6');
});
test('AI returns null when no legal move exists',()=>{
  const s=custom();s.board=chain(['6-6']);s.players[0].hand=[T('0-0')];
  assert.equal(chooseMove(s,0),null);
});
test('full AI matches finish legally with nonoverlapping board layouts',()=>{
  for(const n of [2,3,4])for(const mode of ['all-fives','cutthroat'] as Mode[]) {
    for(let seed=1;seed<=5;seed++) {
      const s=game(n,mode,seed%2?'draw':'block',seed);
      let steps=0;
      while(s.phase!=='match-over'&&steps++<1500) {
        if(s.phase==='playing') {
          const m=chooseMove(s,s.turn);
          if(m)assert.ok(legalMoves(s,s.turn).some(l=>l.tileId===m.tileId&&l.arm===m.arm));
        }
        auto(s);
        const layout=layoutBoard(s.board,seed%2===0);
        const cells=new Set<string>();
        for(const t of layout.tiles)for(const c of [t.first,t.second]) {
          const k=`${c.x},${c.y}`;
          assert.ok(!cells.has(k),`overlap at ${k}`);cells.add(k);
        }
        for(const arm of Object.keys(s.board.ends) as Arm[])assert.ok(layout.ends.some(e=>e.arm===arm));
        assert.equal(s.players.reduce((a,p)=>a+p.hand.length,0)+s.boneyard.length+s.board.tiles.length,28);
      }
      assert.equal(s.phase,'match-over',`match did not finish: ${n} ${mode} ${seed}`);
      assert.ok(s.players.every(p=>p.score>=0));
    }
  }
});
