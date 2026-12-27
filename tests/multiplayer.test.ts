import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCode, inviteUrl, normalizeCode, parseInvite, PUBLIC_GAME_URL } from '../src/net/transport.ts';
import { ServerRoom, RECONNECT_GRACE_MS } from '../src/net/server-room.ts';
import type { OnlineData } from '../src/net/server-room.ts';
import { legalMoves } from '../src/engine/dominoes.ts';
import { AVATARS } from '../src/avatars.ts';

const settings={mode:'cutthroat' as const,variant:'block' as const,target:100 as const,blitz:false};

function table(capacity=4, now=100000) {
  const room=ServerRoom.create('BONE7',{name:'Host',avatar:'nia',capacity,settings},now);
  const host=room.members()[0];
  room.join({token:host.token},now);
  return {room,host,now};
}

test('online room codes and public invitations round-trip',()=>{
  const codes=new Set<string>();
  for(let i=0;i<200;i++){
    const code=generateCode();codes.add(code);
    assert.match(code,/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
    const url=inviteUrl(code);
    assert.equal(url,`https://level29ent.github.io/bones-level29-dominoes/?room=${code}`);
    assert.equal(parseInvite(url),code);
    assert.equal(normalizeCode(url),code);
  }
  assert.ok(codes.size>195);
  assert.equal(normalizeCode(' bone7 '),'BONE7');
  assert.equal(normalizeCode('abc-234'),'ABC234');
  assert.equal(normalizeCode('ABCDEFG'),null);
  assert.equal(normalizeCode(''),null);
  assert.equal(normalizeCode('<script>'),null);
  assert.equal(parseInvite(PUBLIC_GAME_URL),null);
  assert.equal(parseInvite('not a url'),null);
  assert.throws(()=>inviteUrl('!'));
  assert.equal(inviteUrl('bone7',PUBLIC_GAME_URL+'?old=1#hash'),PUBLIC_GAME_URL+'?room=BONE7');
});

test('two and four player tables fill every open seat with named AI bots',()=>{
  for(const capacity of [2,3,4]){
    const {room,host,now}=table(capacity);
    room.command(host.id,{type:'start'},now+1);
    const v=room.view(host.id).snapshot;
    assert.equal(v.seats.length,capacity);
    assert.equal(v.seats[0].kind,'human');
    for(const s of v.seats.slice(1)){
      assert.equal(s.kind,'ai');
      assert.ok(AVATARS.some(a=>a.name===s.name&&a.id===s.avatar));
    }
    assert.equal(v.game!.players.filter(p=>p.isAI).length,capacity-1);
  }
});

test('friends join live lobbies and receive private synchronized views',()=>{
  const {room,host,now}=table();
  const friend=room.join({name:'Mei',avatar:'mei'},now+1);
  assert.equal(room.view(host.id).snapshot.seats[1].name,'Mei');
  assert.equal(room.view(host.id).snapshot.seats[1].avatar,'mei');
  assert.throws(()=>room.command(friend.id,{type:'start'},now+2),/Only the host/);
  room.command(host.id,{type:'start'},now+3);
  const g=room.data.game!;
  assert.deepEqual(g.players.map(p=>p.isAI),[false,false,true,true]);
  for(const m of [host,friend]){
    const v=room.view(m.id);
    assert.deepEqual(v.snapshot.game!.players[v.seat].hand,g.players[v.seat].hand);
    v.snapshot.game!.players.forEach((p,i)=>{
      if(i!==v.seat)assert.ok(p.hand.every(t=>t.id.startsWith('hidden-')));
    });
    assert.equal(v.snapshot.game!.seed,0);
    const serialized=JSON.stringify(v);
    assert.ok(!serialized.includes(host.token));
    assert.ok(!serialized.includes(friend.token));
  }
  assert.throws(()=>room.join({name:'Late'},now+4),/already started/);
});

test('server validates turns, moves, and stale actions and synchronizes plays',()=>{
  const {room,host,now}=table(2);
  const friend=room.join({name:'Friend',avatar:'lucia'},now);
  room.command(host.id,{type:'start'},now);
  const members=[host,friend];
  let time=now;
  for(let n=0;n<4;n++){
    const g=room.data.game!;
    if(g.phase!=='playing')break;
    const turn=g.turn, actor=members[turn], other=members[1-turn];
    time+=10;
    const moves=legalMoves(g,turn);
    assert.throws(()=>room.command(other.id,{type:'pass'},time),/not your turn/);
    assert.throws(()=>room.command(actor.id,{type:'play',move:{tileId:'invalid',arm:'left'}},time),/Illegal/);
    const seq=g.seq;
    if(moves.length)room.command(actor.id,{type:'play',move:moves[0],gameId:g.id,seq},time);
    else {
      // Cutthroat block mode: pass when no move is available.
      room.command(actor.id,{type:'pass'},time);
    }
    assert.throws(()=>room.command(actor.id,{type:'pass',seq},time),/table changed|ended/);
    assert.deepEqual(room.view(host.id).snapshot.game!.board,room.view(friend.id).snapshot.game!.board);
  }
});

test('disconnected friends are replaced by bots and can reclaim their seats',()=>{
  const {room,host,now}=table(4);
  const friend=room.join({name:'Friend',avatar:'kenji'},now);
  room.command(host.id,{type:'start'},now);
  room.disconnect(friend.id,now+10);
  assert.equal(room.view(host.id).snapshot.seats[1].reconnecting,true);
  room.advance(now+10+RECONNECT_GRACE_MS);
  assert.equal(room.data.game!.players[1].isAI,true);
  assert.equal(room.view(host.id).snapshot.seats[1].kind,'ai');

  const restored=new ServerRoom(structuredClone(room.data) as OnlineData);
  const back=restored.join({token:friend.token},now+20+RECONNECT_GRACE_MS);
  assert.equal(back.id,friend.id);
  assert.equal(restored.view(friend.id).seat,1);
  assert.equal(restored.data.game!.players[1].isAI,false);
  assert.equal(restored.data.game!.players[1].name,'Friend');
});

test('host disconnect transfers hosting and bots keep the match moving',()=>{
  const {room,host,now}=table(4);
  const friend=room.join({name:'Friend',avatar:'zuri'},now);
  room.command(host.id,{type:'start'},now);
  room.disconnect(host.id,now+1);
  let time=now+1+RECONNECT_GRACE_MS;
  room.advance(time);
  assert.equal(room.view(friend.id).snapshot.hostSeat,1);
  const before=room.data.game!.seq;
  for(let i=0;i<4;i++){
    time+=1000;room.advance(time);
  }
  const g=room.data.game!;
  assert.ok(g.seq>before||g.turn===1);
  room.leave(friend.id,time);
  assert.equal(room.data.game!.players[1].isAI,true);
});

test('lobby capacity, full tables, settings, and rematches are enforced',()=>{
  const {room,host,now}=table(2);
  assert.throws(()=>room.command(host.id,{type:'settings',settings:{...settings,target:5}},now),/Invalid/);
  room.command(host.id,{type:'fill'},now);
  const friend=room.join({name:'Friend'},now);
  assert.equal(room.index(friend.id),1);
  assert.throws(()=>room.join({name:'Extra'},now),/full/);
  room.command(host.id,{type:'capacity',capacity:4},now);
  assert.equal(room.data.seats.length,4);
  room.disconnect(friend.id,now+1);
  room.advance(now+1+RECONNECT_GRACE_MS);
  assert.equal(room.data.seats[1],null);
  room.command(host.id,{type:'start'},now+5000);
  assert.equal(room.data.game!.players.length,4);
  room.data.game!.phase='match-over';
  room.command(host.id,{type:'lobby'},now+6000);
  assert.equal(room.data.game,null);
  assert.deepEqual(room.data.seats.slice(1),[null,null,null]);
});
