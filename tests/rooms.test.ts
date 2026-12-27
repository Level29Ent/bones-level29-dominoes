import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomController } from '../src/net/room.ts';
import { generateCode, inviteUrl, normalizeCode } from '../src/net/transport.ts';
import type { RoomTransport } from '../src/net/transport.ts';
import { dailyLeaderboard, recordMatch } from '../src/engine/leaderboard.ts';
import { legalMoves } from '../src/engine/dominoes.ts';
import { AVATARS } from '../src/avatars.ts';

function hub() {
  const listeners=new Set<(m:unknown)=>void>();
  return ():RoomTransport=>{
    let own:((m:unknown)=>void)|null=null;
    return {
      send(m){for(const l of [...listeners])if(l!==own)l(structuredClone(m));},
      subscribe(l){own=l;listeners.add(l);return()=>{listeners.delete(l);};},
      close(){if(own)listeners.delete(own);},
    };
  };
}

test('room codes are five uppercase characters and invites preserve the code',()=>{
  for(let i=0;i<100;i++)assert.match(generateCode(),/^[A-Z2-9]{5}$/);
  assert.equal(normalizeCode(' abcd '),'ABCD');
  assert.equal(normalizeCode('AB1!'),null);
  assert.equal(normalizeCode('ABC'),null);
  assert.equal(inviteUrl('ABCD','https://example.com/game/?x=1#top'),'https://example.com/game/?room=ABCD');
});

test('private room syncs friends, avatars, AI fill and hidden hands',()=>{
  const factory=hub();
  const host=new RoomController({host:true,code:'BONE',name:'Host',capacity:3,avatar:'nia',transportFactory:factory});
  const guest=new RoomController({host:false,code:'BONE',name:'Friend',avatar:'mei',transportFactory:factory});
  try {
    assert.equal(guest.connected,true);
    assert.equal(guest.seat,1);
    assert.equal(host.state.seats[1].avatar,'mei');
    guest.dispatch({type:'avatar',avatar:'lucia'});
    assert.equal(host.state.seats[1].avatar,'lucia');
    guest.dispatch({type:'start'});
    assert.equal(host.state.game,null);
    host.dispatch({type:'fill'});
    assert.equal(host.state.seats[2].kind,'ai');
    host.dispatch({type:'start'});
    assert.ok(guest.state.game);
    assert.deepEqual(guest.state.game!.players[1].hand,host.state.game!.players[1].hand);
    assert.ok(guest.state.game!.players[0].hand.every(t=>t.id.startsWith('hidden-')));
    assert.equal(guest.state.game!.players[1].avatar,'lucia');
    const g=host.state.game!;
    if(g.turn===1){
      const m=legalMoves(g,1)[0];
      guest.dispatch({type:'play',move:m});
      assert.equal(host.state.game!.board.tiles.length,1);
      assert.equal(guest.state.game!.board.tiles.length,1);
    }
    guest.close();
    assert.equal(host.state.seats[1].kind,'ai');
    assert.equal(host.state.game!.players[1].isAI,true);
  } finally {guest.close();host.close();}
});

test('full rooms reject additional friends',()=>{
  const factory=hub();
  const host=new RoomController({host:true,code:'FULL',name:'Host',capacity:2,transportFactory:factory});
  const a=new RoomController({host:false,code:'FULL',name:'A',transportFactory:factory});
  const b=new RoomController({host:false,code:'FULL',name:'B',transportFactory:factory});
  try {assert.equal(a.connected,true);assert.equal(b.connected,false);}
  finally{a.close();b.close();host.close();}
});

test('daily leaderboard persists results once and resets by day',()=>{
  const data=new Map<string,string>();
  const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
  const seeded=dailyLeaderboard(storage,'2026-12-26');
  assert.equal(seeded.length,5);
  assert.deepEqual(seeded,dailyLeaderboard(storage,'2026-12-26'));
  const m={id:'one',name:'Tester',won:true,points:120,highestSlam:20};
  recordMatch(m,storage,'2026-12-26');
  recordMatch(m,storage,'2026-12-26');
  recordMatch({...m,id:'two',won:false,points:30,highestSlam:10},storage,'2026-12-26');
  const e=dailyLeaderboard(storage,'2026-12-26').find(e=>e.local)!;
  assert.deepEqual({wins:e.wins,points:e.totalPoints,best:e.highestSlam,games:e.games},{wins:1,points:150,best:20,games:2});
  assert.equal(dailyLeaderboard(storage,'2026-12-27').some(e=>e.local),false);
});

test('default table and avatar presets provide diverse characters',()=>{
  const r=new RoomController({host:true,solo:true,name:'Host',capacity:4});
  try{
    r.dispatch({type:'start'});
    const ids=r.state.game!.players.map(p=>p.avatar);
    assert.equal(new Set(ids).size,4);
    assert.equal(ids[0],'nia');
    assert.ok(ids.every(id=>AVATARS.some(a=>a.id===id)));
  }finally{r.close();}
});
