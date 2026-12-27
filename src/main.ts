import './style.css';
import './parlor.css';
import './multiplayer.css';
import { AVATARS, aiAvatar, avatarSVG, DEFAULT_AVATAR, validAvatar } from './avatars.ts';
import { chooseMove, sortHand } from './engine/ai.ts';
import { canDraw, fivesScore, handPips, isDouble, legalMoves, openEndSum, placeTile } from './engine/dominoes.ts';
import { dailyLeaderboard, dayKey, recordMatch } from './engine/leaderboard.ts';
import type { Arm, GameEvent, GameState, Move, Settings } from './engine/types.ts';
import { DEFAULT_SETTINGS, RoomController } from './net/room.ts';
import { cleanName, inviteUrl, normalizeCode, parseInvite, PUBLIC_GAME_URL } from './net/transport.ts';
import { createOnlineRoom, lastSession, OnlineRoom, savedSession, forgetSession } from './net/online.ts';
import { Sound } from './ui/audio.ts';
import { layoutBoard } from './ui/layout.ts';
import { applyBoneArt } from './ui/bone-art.ts';

const app = document.querySelector<HTMLDivElement>('#app')!;
const sound = new Sound();
const esc = (v: unknown): string => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const store = {
  get(k: string, d = ''): string { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k: string, v: string): void { try { localStorage.setItem(k,v); } catch { /* ignore */ } },
};

let name = cleanName(store.get('bones-name','You'),'You');
const savedAvatar=store.get('bones-avatar',DEFAULT_AVATAR);
let selectedAvatar=validAvatar(savedAvatar)?savedAvatar:DEFAULT_AVATAR;
let capacity = 4;
let settings: Settings = { ...DEFAULT_SETTINGS };
let room: RoomController | OnlineRoom | null = null;
let joiningInvite = false;
let selected: string | null = null;
let modal: 'rules' | 'leaderboard' | 'leave' | 'pause' | null = null;
let dismissedMatch: string | null = null;
let lastGame = '';
let lastSeq = 0;
let zoom = 1, panX = 0, panY = 0;
let toastTimer = 0;
let joinCode = '';
let creating = false;
let boardObserver: ResizeObserver | null = null;
let surface: 'wood' | 'felt' = store.get('bones-surface','wood')==='felt'?'felt':'wood';
function setSurface(next: 'wood' | 'felt'): void {
 surface=next;store.set('bones-surface',surface);
 const table=document.querySelector<HTMLElement>('.table');
 if(table)table.dataset.surface=surface;
 document.querySelectorAll<HTMLButtonElement>('[data-action="surface"]').forEach(b=>{
   if(b.dataset.value){b.classList.toggle('active',b.dataset.value===surface);b.setAttribute('aria-pressed',String(b.dataset.value===surface));}
   else {
     b.innerHTML='<span class="surface-swatch" aria-hidden="true"></span>'+(surface==='wood'?'Wood':'Felt');
     b.setAttribute('aria-label',surface==='wood'?'Switch table to green felt':'Switch table to walnut wood');
   }
 });
}

const PIP_POS: Record<number, number[]> = {
  0:[], 1:[5], 2:[1,9], 3:[1,5,9], 4:[1,3,7,9], 5:[1,3,5,7,9], 6:[1,3,4,6,7,9],
};
function half(n: number): string {
  const on = new Set(PIP_POS[n] ?? []);
  return `<span class="half">${Array.from({length:9},(_,i)=>on.has(i+1)?`<i class="pip pip-${n}"></i>`:'<i></i>').join('')}</span>`;
}
function faces(a: number,b: number): string { return half(a)+'<span class="divider"></span>'+half(b); }
function soundIcon(): string {
  return sound.muted
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m16 9 5 6m0-6-5 6"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>';
}
function muteButton(): string {
  return `<button class="icon-btn" data-action="mute" aria-label="${sound.muted?'Unmute sound':'Mute sound'}" aria-pressed="${sound.muted}" title="${sound.muted?'Unmute sound':'Mute sound'}">${soundIcon()}</button>`;
}
function moreLink(cls=''): string {
  return `<a class="${cls}" href="https://level29ent.com/beta" target="_blank" rel="noopener noreferrer">More Level 29 Games <span aria-hidden="true">↗</span></a>`;
}
function footer(): string {
  return `<footer class="footer"><img src="./level29-logo.png" alt="Level 29 Entertainment" class="footer-logo"><div class="footer-copy"><strong>Level 29 Entertainment</strong><span>Houston, TX</span></div>${moreLink('more-link')}<div class="legal"><a href="./privacy.html">Privacy</a><a href="./support.html">Support</a></div></footer>`;
}
function timeText(ms: number): string {
  const sec=Math.ceil(ms/1000);
  return `${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;
}
function modeName(s: Settings): string {
  return s.mode==='all-fives'?'All Fives':`Cutthroat · ${s.variant==='draw'?'Draw':'Block'}`;
}
function currentSettings(): Settings { return room ? room.state.settings : settings; }

function toast(message: string): void {
  const el=document.querySelector<HTMLElement>('#toast');
  if(!el)return;
  el.textContent=message; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=window.setTimeout(()=>el.classList.remove('show'),3200);
}

function segment(action: string, options: [string,string][], value: string, disabled=false): string {
  return `<div class="segment">${options.map(([v,l])=>`<button type="button" data-action="${action}" data-value="${v}" class="${v===value?'active':''}" aria-pressed="${v===value}" ${disabled?'disabled':''}>${l}</button>`).join('')}</div>`;
}

function setupControls(disabled=false): string {
  const s=currentSettings();
  const n=room?room.state.capacity:capacity;
  return `
  <div class="mode-grid">
    <button class="mode-card ${s.mode==='all-fives'?'active':''}" data-action="mode" data-value="all-fives" aria-pressed="${s.mode==='all-fives'}" ${disabled?'disabled':''}>
      <span class="mode-top"><span class="mode-symbol">5</span><span class="radio"></span></span>
      <strong>All Fives</strong><small>Score on fives. Open the spinner.</small>
    </button>
    <button class="mode-card ${s.mode==='cutthroat'?'active':''}" data-action="mode" data-value="cutthroat" aria-pressed="${s.mode==='cutthroat'}" ${disabled?'disabled':''}>
      <span class="mode-top"><span class="mode-symbol crossed">×</span><span class="radio"></span></span>
      <strong>Cutthroat</strong><small>Empty your hand. Take every pip.</small>
    </button>
  </div>
  ${s.mode==='cutthroat'?`<div class="setting-row"><span>Cutthroat rules</span>${segment('variant',[['draw','Draw'],['block','Block']],s.variant,disabled)}</div>`:''}
  <div class="setting-row"><span>Players</span>${segment('capacity',[['2','2'],['3','3'],['4','4']],String(n),disabled)}</div>
  <div class="setting-row"><span>Match clock</span>${segment('blitz',[['on','3:00 Blitz'],['off','No timer']],s.blitz?'on':'off',disabled)}</div>
  <div class="setting-row"><span>Play to</span>${segment('target',[['100','100 pts'],['150','150 pts']],String(s.target),disabled)}</div>
  `;
}

function renderMenu(): string {
  return `<div class="menu-shell">
    <header class="menu-header">
      <div class="brand"><img src="./level29-logo.png" alt="Level 29 Entertainment"><span>LEVEL 29<br><b>ENTERTAINMENT</b></span></div>
      <div class="header-actions"><button class="text-btn" data-action="rules">How to play</button>${muteButton()}</div>
    </header>
    <main class="menu-main">
      <section class="hero">
        <div class="eyebrow"><span></span> PULL UP A CHAIR</div>
        <div class="hero-content">
          <div class="hero-copy"><div class="hero-kicker">LEVEL 29</div><h1>BONES</h1><div class="hero-sub">DOMINOES</div></div>
          <div class="hero-art" role="img" aria-label="Two carved bone dominoes on a walnut table"><div class="domino vertical" data-face="6,3">${faces(6,3)}</div><div class="domino vertical" data-face="5,2">${faces(5,2)}</div></div>
        </div>
        <p>Good company. Heavy hands.<br><em>Make the whole table hear it.</em></p>
        <div class="hero-tags"><span>2–4 PLAYERS</span><span>DOUBLE-SIX SET</span><span>3-MIN BLITZ</span></div>
      </section>
      <section class="setup panel">
        <div class="section-heading"><h2>Set the table</h2><span>CHOOSE YOUR GAME</span></div>
        <label class="name-row"><span>Your name</span><input id="player-name" maxlength="18" value="${esc(name)}" autocomplete="nickname" aria-label="Your name"></label>
        ${avatarPicker()}
        ${setupControls()}
        <button class="btn primary play-btn" data-action="solo">Quick Play vs Bots <span aria-hidden="true">→</span></button>
        <p class="fine center">Play right away, even when you're offline.</p>
      </section>
      <section class="friends panel" id="friends">
        <div class="section-heading"><div><div class="eyebrow small">BRING YOUR PEOPLE</div><h2>Play with Friends</h2></div><span class="friend-mark" aria-hidden="true">✦</span></div>
        <p class="muted">Challenge friends on their own phones. Any empty seats are filled with Level 29 AI bots.</p>
        <button class="btn secondary full" data-action="create">${creating?'Creating table…':'Create private table'}</button>
        <div class="friend-divider"><span>or join a friend's table</span></div>
        <form id="join-form" class="join-form"><input id="join-code" maxlength="200" placeholder="ROOM CODE" value="${esc(joinCode)}" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Room code"><button class="btn ghost" type="submit">Join table</button></form>
        ${resumeButton()}
        <p class="fine">Play across devices with a private room code or invite link.</p>
      </section>
      <section class="daily panel">
        <div class="section-heading"><div><div class="eyebrow small">TODAY AT THE TABLE</div><h2>Daily leaderboard</h2></div><button class="text-btn gold" data-action="leaderboard">View all →</button></div>
        ${leaderboardTable(3)}
      </section>
    </main>
    ${footer()}
  </div>`;
}

function leaderboardTable(limit=100): string {
  const rows=dailyLeaderboard().slice(0,limit);
  return `<div class="table-wrap"><table class="leaderboard"><thead><tr><th>#</th><th>Player</th><th>Wins</th><th>Best slam</th><th>Points</th></tr></thead><tbody>
  ${rows.map((e,i)=>`<tr class="${e.local?'local':''}"><td><span class="rank r${i+1}">${i+1}</span></td><td>${esc(e.name)}${e.local?' <small class="you-tag">YOU</small>':''}</td><td>${e.wins}</td><td>${e.highestSlam}</td><td><b>${e.totalPoints}</b></td></tr>`).join('')}
  </tbody></table></div>`;
}

function currentInvite(): string {
  if(!room?.code)return '';
  return inviteUrl(room.code,PUBLIC_GAME_URL);
}
function resumeButton(): string {
  const s=lastSession();
  return s?`<button class="btn ghost full resume-table" data-action="resume" data-value="${esc(s.code)}">Return to your table · ${esc(s.code)}</button>`:'';
}
function renderJoin(): string {
  const previous=savedSession(joinCode);
  return `<div class="menu-shell lobby-shell">
  <header class="menu-header"><button class="text-btn" data-action="cancel-join">← Main menu</button><div class="brand"><img src="./level29-logo.png" alt="Level 29 Entertainment"></div>${muteButton()}</header>
  <main class="lobby-main"><section class="panel lobby-card join-card">
    <div class="eyebrow center-flex">YOU'RE INVITED</div>
    <h1 class="lobby-title">Join Room</h1>
    <p class="muted center">Choose your name and portrait, then take your seat.</p>
    <form id="join-form" class="invite-join">
      <label class="invite-label">Room code<input id="join-code" class="join-code-large" maxlength="200" value="${esc(joinCode)}" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Room code" required></label>
      <label class="name-row"><span>Your name</span><input id="player-name" maxlength="18" value="${esc(name)}" autocomplete="nickname" aria-label="Your name"></label>
      ${avatarPicker()}
      <button class="btn primary full" type="submit">${previous?'Rejoin table':'Join table'} →</button>
    </form>
  </section></main>${footer()}</div>`;
}
function connectionNotice(): string {
  if(!(room instanceof OnlineRoom))return '';
  if(room.terminal)return `<div class="connection-notice" role="status"><span>This table connection has ended.</span><button class="text-btn" data-action="return-join">Join again</button></div>`;
  if(!room.connected)return `<div class="connection-notice" role="status"><span>Reconnecting to room ${esc(room.code)}…</span></div>`;
  const away=room.state.seats.map((s,i)=>({s,i})).filter(({s,i})=>s.reconnecting&&i!==room!.seat);
  if(!away.length)return '';
  return `<div class="connection-notice" role="status"><span>${away.map(({s})=>s.kind==='ai'?`${esc(s.name)} is covering for a disconnected friend`:'A friend disconnected — AI will take over shortly').join(' · ')}</span></div>`;
}

function avatarPicker(): string {
  const chosen=AVATARS.find(a=>a.id===selectedAvatar)??AVATARS[0];
  return `<div class="avatar-picker"><div class="avatar-picker-head"><span>Your character</span><b>${esc(chosen.name)}</b></div><div class="avatar-options" role="group" aria-label="Choose your character">${AVATARS.map(a=>`<button type="button" class="avatar-option ${a.id===selectedAvatar?'active':''}" data-action="avatar" data-value="${a.id}" aria-label="${esc(a.name)} — ${esc(a.description)}" aria-pressed="${a.id===selectedAvatar}" title="${esc(a.name)}">${avatarSVG(a.id)}</button>`).join('')}</div></div>`;
}

function renderLobby(): string {
  const r=room!, st=r.state;
  return `<div class="menu-shell lobby-shell">
  <header class="menu-header"><button class="text-btn" data-action="leave">← Leave table</button><div class="brand"><img src="./level29-logo.png" alt="Level 29 Entertainment"></div>${muteButton()}</header>
  <main class="lobby-main">
    ${connectionNotice()}
    <section class="panel lobby-card">
      <div class="eyebrow center-flex">PRIVATE FRIEND TABLE · ${st.capacity} SEATS</div>
      <h1 class="lobby-title">Save them a seat.</h1>
      <p class="muted center">${r.connected?'Share this code with your friends.':'Connecting to the online table…'}</p>
      <div class="room-code-label">ROOM CODE</div>
      <div class="room-code" aria-label="Room code">${esc(r.code)}</div>
      <div class="button-row"><button class="btn secondary" data-action="copy-link">Copy Invite Link</button><button class="btn ghost" data-action="copy-code">Copy code</button></div>
      ${typeof navigator.share==='function'?'<button class="btn ghost full share-invite" data-action="share-link">Share invite</button>':''}
      <label class="invite-label">Invite URL<input readonly id="invite-url" value="${esc(currentInvite())}" aria-label="Invite URL"></label>
      <p class="fine">Friends can open this link on any phone or computer.</p>
      <div class="section-heading lobby-seats-heading"><h2>At the table</h2><span>${st.seats.filter(s=>s.clientId).length} / ${st.capacity} FRIENDS</span></div>
      <div class="seats">
      ${st.seats.map((s,i)=>{
        const preview=s.kind==='open'?previewBot(i):null;
        return `<div class="seat ${s.kind}" data-seat="${i}"><span class="avatar av${i}">${preview?avatarSVG(preview.id):avatarSVG(s.avatar)}</span><div><strong>${esc(preview?preview.name:s.name)}${i===r.seat?' (you)':''}</strong><small>${s.reconnecting?'Reconnecting…':preview?'Open seat · AI if unfilled':s.kind==='ai'?'Level 29 AI bot':i===st.hostSeat||(st.hostSeat===undefined&&i===0)?'Host':'Friend · Connected'}</small></div><span class="seat-status">${s.kind==='open'?'OPEN':'READY'}</span></div>`;
      }).join('')}
      </div>
      ${r.connected?avatarPicker():''}
      ${setupControls(!r.isHost || !r.connected)}
      ${r.isHost?`<div class="lobby-actions"><button class="btn primary full start-friends" data-action="start" ${!r.connected?'disabled':''}>Start Match (Fill Empty Seats with Bots)</button><p class="fine center">Start now or wait for more friends. Every empty seat gets a named Level 29 AI bot.</p></div>`:'<p class="waiting">Waiting for the host to start the match…</p>'}
    </section>
  </main>${footer()}</div>`;
}
function previewBot(index: number): {id:string;name:string} {
  const seats=room!.state.seats;
  const used=seats.filter(s=>s.kind!=='open').map(s=>s.avatar);
  let id=DEFAULT_AVATAR;
  for(let i=0;i<=index;i++){
    if(seats[i].kind==='open'){id=aiAvatar(i,used);used.push(id);}
  }
  return {id,name:AVATARS.find(a=>a.id===id)!.name};
}

function avatar(i: number, n: string): string {
  const id=room?.state.game?.players[i]?.avatar ?? room?.state.seats[i]?.avatar;
  return `<span class="avatar av${i%4}" role="img" aria-label="${esc(n)} avatar" data-avatar="${esc(id??DEFAULT_AVATAR)}">${avatarSVG(id)}</span>`;
}

function renderGame(): string {
  const r=room!, g=r.state.game!, me=r.seat;
  const moves=g.turn===me?legalMoves(g,me):[];
  const playable=new Set(moves.map(m=>m.tileId));
  if(selected&&!playable.has(selected))selected=null;
  const sum=openEndSum(g.board);
  const opponents=g.players.map((p,i)=>({p,i})).filter(x=>x.i!==me);
  const mine=g.players[me];
  const myTurn=g.phase==='playing'&&g.turn===me;
  const selectedMoves=moves.filter(m=>m.tileId===selected);
  let status='';
  if(!r.connected)status='Reconnecting to the table…';
  else if(r.state.paused)status='Game paused';
  else if(g.phase==='match-over')status='Match complete';
  else if(g.phase==='round-over')status='Round complete — next deal coming up';
  else if(myTurn) {
    if(g.openingTile)status='You lead with the highlighted opening bone';
    else if(moves.length)status=selected?'Choose an open end for your bone':'Your turn — choose a bone';
    else if(canDraw(g))status='No matching bone — draw from the boneyard';
    else status='No matching bone — pass your turn';
  } else status=`${esc(g.players[g.turn].name)} is taking a turn…`;

  let controls='';
  if(myTurn&&!r.state.paused) {
    if(selectedMoves.length) {
      const t=mine.hand.find(t=>t.id===selected)!;
      controls=selectedMoves.map(m=>{
        const b=placeTile(g.board,t,m.arm,g.settings.mode,me);
        const pts=g.settings.mode==='all-fives'?fivesScore(openEndSum(b)):0;
        const label=m.arm==='start'?'Play opening bone':`${m.arm[0].toUpperCase()+m.arm.slice(1)} · ${g.board.ends[m.arm as Arm]!.value}`;
        return `<button class="btn small-btn ${pts?'primary':'secondary'}" data-action="place" data-value="${m.arm}">${label}${pts?` <b>+${pts}</b>`:''}</button>`;
      }).join('');
    } else if(!moves.length) {
      controls=canDraw(g)?'<button class="btn primary small-btn" data-action="draw">Draw a bone</button>':'<button class="btn primary small-btn" data-action="pass">Pass turn</button>';
    } else controls='<button class="btn ghost small-btn" data-action="hint">✦ Suggest a move</button>';
  } else if(g.phase==='round-over'&&r.isHost) {
    controls='<button class="btn primary small-btn" data-action="next">Deal next round</button>';
  } else if(g.phase==='match-over') {
    controls='<button class="btn primary small-btn" data-action="results">View results</button>';
  }

  return `<div class="game-shell" id="game-shell">
  <header class="game-header">
    <button class="icon-btn" data-action="leave" aria-label="Leave game">←</button>
    <div class="game-title"><img src="./level29-logo.png" alt="Level 29 Entertainment"><div><strong>BONES</strong><small>${esc(modeName(g.settings))}</small></div></div>
    <div class="clock ${g.settings.blitz&&g.remainingMs<=20000?'urgent':''}" id="clock"><small>${g.settings.blitz?'BLITZ':'TARGET'}</small><b>${g.settings.blitz?timeText(g.remainingMs):g.settings.target}</b></div>
    <div class="header-actions">${muteButton()}<button class="icon-btn" data-action="pause" aria-label="Game menu">Ⅱ</button></div>
  </header>
  ${connectionNotice()}
  <div class="game-layout">
    <aside class="side-panel">
      <div class="side-brand"><img src="./level29-logo.png" alt="Level 29 Entertainment"><div><strong>LEVEL 29 TABLE</strong><small>Round ${g.round} · First to ${g.settings.target}</small></div></div>
      <div class="side-section"><h3>Table talk</h3><ol class="log">${g.events.slice(-9).reverse().map(e=>`<li class="${e.points?'scored':''}">${esc(e.message)}</li>`).join('')}</ol></div>
      <button class="btn ghost full" data-action="rules">How to play</button>
      ${moreLink('btn secondary full')}
    </aside>
    <main class="play-area">
      <section class="opponents count-${opponents.length}" aria-label="Opponents">
        ${opponents.map(({p,i})=>`<div class="opponent ${g.turn===i&&g.phase==='playing'?'turn':''}">
          ${avatar(i,p.name)}<div class="opp-info"><strong>${esc(p.name)}</strong><small>${p.isAI?'AI · ':''}${p.hand.length} bone${p.hand.length===1?'':'s'}</small></div><b class="opp-score" data-bones="${p.hand.length} bone${p.hand.length===1?'':'s'}" title="${p.isAI?'AI · ':''}${p.hand.length} bones remaining">${p.score}</b>
        </div>`).join('')}
      </section>
      <section class="table" data-surface="${surface}" aria-label="Domino table">
        <div class="table-top">
          <span class="table-chip">ROUND ${g.round}</span>
          <span class="table-chip">${g.settings.mode==='all-fives'?`OPEN ENDS <b>${sum}</b>`:`${g.players.length}-PLAYER CUTTHROAT`}</span>
          <span class="table-chip">BONEYARD <b>${g.boneyard.length}</b></span>
          ${r.code?`<button class="table-chip room-chip" data-action="copy-code">ROOM <b>${esc(r.code)}</b></button>`:''}
        </div>
        <div id="board" class="board" aria-label="Domino board. Drag to pan, scroll or pinch to zoom.">
          <div class="board-watermark">LEVEL 29<span>BONES</span></div>
          <div id="world" class="world"></div>
          <canvas id="effects" class="effects" aria-hidden="true"></canvas>
          <div id="callouts" class="callouts" aria-live="polite"></div>
        </div>
        <div class="table-bottom">
          <span class="spinner-note">${g.settings.mode==='all-fives'?(g.board.spinnerId?'✦ Spinner marked in gold':'First double becomes the spinner'):(g.settings.variant==='block'||g.players.length===4?'Block play · pass if stuck':'Draw until you can play')}</span>
          <button class="surface-switch" data-action="surface" aria-label="${surface==='wood'?'Switch table to green felt':'Switch table to walnut wood'}" title="Change table surface"><span class="surface-swatch" aria-hidden="true"></span>${surface==='wood'?'Wood':'Felt'}</button>
          <div class="zoom-controls"><button data-action="zoom-out" aria-label="Zoom out">−</button><button data-action="fit" aria-label="Fit board">Fit</button><button data-action="zoom-in" aria-label="Zoom in">+</button></div>
        </div>
      </section>
      <section class="hand-panel ${myTurn?'my-turn':''}">
        <div class="hand-heading"><div class="me">${avatar(me,mine.name)}<div><strong>${esc(mine.name)}</strong><small>${mine.hand.length} bones · ${handPips(mine.hand)} pips</small></div><b class="my-score">${mine.score}<small> / ${g.settings.target}</small></b></div>
        <div class="hand-tools"><button class="text-btn" data-action="rules">Rules</button><button class="text-btn" data-action="leaderboard">Daily ranks</button></div></div>
        <div class="status-row"><div class="status ${myTurn?'active':''}" role="status"><span class="status-dot"></span>${status}</div><div class="turn-controls">${controls}</div></div>
        <div class="hand" aria-label="Your dominoes">
          ${sortHand(mine.hand).map(t=>{
            const ok=playable.has(t.id);
            return `<button data-face="${t.a},${t.b}" class="hand-tile domino vertical ${selected===t.id?'selected':''} ${ok?'playable':''} ${myTurn&&!ok?'unplayable':''}" data-action="select" data-value="${t.id}" aria-label="Domino ${t.a} and ${t.b}${ok?', playable':''}" aria-pressed="${selected===t.id}" ${!ok?'aria-disabled="true"':''}>${faces(t.a,t.b)}</button>`;
          }).join('') || '<div class="empty-hand">Empty hand. Domino!</div>'}
        </div>
        <div class="last-event">${esc(g.events[g.events.length-1]?.message??'')}</div>
      </section>
    </main>
  </div>
  ${footer()}
  </div>`;
}

function renderModal(): string {
  const g=room?.state.game;
  let content='';
  if(modal==='rules') {
    content=`<div class="eyebrow">THE HOUSE RULES</div><h2>How to play Bones</h2>
    <div class="rules">
    <p>Match one end of a bone to an open end on the table. The first round starts with the highest double dealt, or the highest bone if nobody has a double. Two players get seven bones; three or four get six.</p>
    <h3>All Fives</h3><p>Add the open ends after every play. If the total is a positive multiple of 5, you score it immediately. An exposed double counts both halves. The first double is the <b>spinner</b>: once both main sides are covered, two side arms open, for up to four arms. Unused side arms add no points.</p>
    <h3>Cutthroat</h3><p>Every player is on their own. Going out scores the exact pips left in all opponents’ hands. In All Fives, that end-of-round bonus rounds to the nearest 5.</p>
    <h3>Draw, block & locked boards</h3><p>With 2–3 players in Draw, draw until you find a playable bone or the boneyard runs out. Four-player games and Block mode have no drawing. If nobody can move and no draws remain, the lowest pip count wins the round. Tied lowest hands receive no bonus.</p>
    <h3>Beat the clock</h3><p>The first player to reach 100 or 150 wins. In Blitz, the match also ends after 3:00; the highest score at that moment wins. Equal scores share the win.</p>
    <p>Tap a highlighted bone, then tap a glowing end or a placement button. Double-tap a bone to play it when only one end fits. Drag the board to pan; pinch or use + and − to zoom.</p>
    </div>`;
  } else if(modal==='leaderboard') {
    content=`<div class="eyebrow">${dayKey()} · DAILY CHALLENGE</div><h2>Daily leaderboard</h2><p class="muted">Your completed matches are saved on this device. Compete with today’s seeded house challengers.</p>${leaderboardTable()}`;
  } else if(modal==='leave') {
    content=`<h2>Leave this table?</h2><p class="muted">${room?.code?'A Level 29 AI bot will take your seat, and your friends can keep playing.':'Your current match will end and will not be added to the leaderboard.'}</p><div class="stack"><button class="btn primary" data-action="confirm-leave">Leave table</button><button class="btn ghost" data-action="close-modal">Keep playing</button></div>`;
  } else if(modal==='pause') {
    content=`<h2>${room?.state.paused?'Game paused':'Table menu'}</h2><p class="muted">${room?.code?'The clock keeps running at a private friend table.':'Take a breath. The table will be here.'}</p><div class="surface-setting"><span>Table surface</span>${segment('surface',[['wood','Walnut'],['felt','Green felt']],surface)}</div>
    <div class="stack"><button class="btn primary" data-action="close-modal">Resume game</button><button class="btn secondary" data-action="rules">How to play</button><button class="btn ghost" data-action="mute">${sound.muted?'Turn sound on':'Mute sound'}</button>${moreLink('btn ghost')}<button class="btn ghost" data-action="leave">Leave table</button></div>`;
  } else if(g&&room) {
    if(g.phase==='match-over'&&dismissedMatch!==g.id) {
      const won=g.winners.includes(room.seat);
      content=`<div class="result-emblem">${won?'♛':'✦'}</div><div class="eyebrow center-flex">${g.endReason==='time'?'TIME ON THE CLOCK':'TARGET REACHED'}</div>
      <h2 class="center">${g.winners.length>1?'Shared victory!':won?'You run this table!':`${esc(g.players[g.winners[0]].name)} wins!`}</h2>
      ${standings(g)}
      <div class="stack">${room.isHost?'<button class="btn primary" data-action="start">Play again →</button>':'<p class="center muted">Waiting for the host to start another match…</p>'}
      ${room.isHost&&room.code?'<button class="btn secondary" data-action="lobby">Return to lobby</button>':''}
      <button class="btn secondary" data-action="leaderboard">Daily leaderboard</button>
      <button class="btn ghost" data-action="view-board">View final board</button>
      <button class="btn ghost" data-action="confirm-leave">Main menu</button></div>`;
    } else if(g.phase==='round-over'&&g.roundResult) {
      const rr=g.roundResult;
      content=`<div class="eyebrow center-flex">ROUND ${g.round} COMPLETE</div><h2 class="center">${rr.locked?'Locked board':rr.winners.includes(room.seat)?'DOMINO!':`${esc(g.players[rr.winners[0]].name)} wins the round`}</h2>
      <p class="center muted">${rr.winners.length>1?'Lowest hands are tied. No bonus points.':`${esc(g.players[rr.winners[0]].name)} collects +${rr.points[rr.winners[0]]} from the remaining bones.`}</p>
      <div class="standings">${g.players.map((p,i)=>`<div class="standing"><span>${esc(p.name)}<small>${rr.pips[i]} pips left</small></span><b>${p.score}</b></div>`).join('')}</div>
      ${room.isHost?'<button class="btn primary full" data-action="next">Deal next round →</button>':'<p class="center muted">Next round starts automatically.</p>'}`;
    }
  }
  if(!content)return '';
  const closable=!!modal;
  return `<div class="modal-backdrop" data-action="${closable?'backdrop':''}"><section class="modal" role="dialog" aria-modal="true" aria-label="${modal??'Round results'}">${closable?'<button class="modal-close icon-btn" data-action="close-modal" aria-label="Close dialog">×</button>':''}${content}</section></div>`;
}

function standings(g: GameState): string {
  return `<div class="standings">${g.players.map((p,i)=>({p,i})).sort((a,b)=>b.p.score-a.p.score).map(({p,i},rank)=>`<div class="standing ${g.winners.includes(i)?'winner':''}"><span><em>${rank+1}</em> ${esc(p.name)}${i===room?.seat?' (you)':''}</span><b>${p.score}</b></div>`).join('')}</div>`;
}

function render(): void {
  const active=document.activeElement as HTMLElement | null;
  const focusId=active?.id;
  const selection=active instanceof HTMLInputElement?[active.selectionStart,active.selectionEnd]:null;
  boardObserver?.disconnect();
  app.innerHTML=!room?(joiningInvite?renderJoin():renderMenu()):!room.state.game?renderLobby():renderGame();
  applyBoneArt(app);
  const modalRoot=document.querySelector<HTMLElement>('#modal-root')!;
  modalRoot.innerHTML=renderModal();
  if(room?.state.game) {
    drawBoard();
    const board=document.querySelector<HTMLElement>('#board');
    if(board) {
      let first=true;
      boardObserver=new ResizeObserver(()=>{ if(first){first=false;return;} drawBoard(); });
      boardObserver.observe(board);
      bindPan(board);
    }
  }
  if(focusId) {
    const el=document.getElementById(focusId);
    if(el) { el.focus({preventScroll:true}); if(el instanceof HTMLInputElement&&selection) {try{el.setSelectionRange(selection[0],selection[1]);}catch{/* ignore */}} }
  }
}

function drawBoard(): void {
  const g=room?.state.game;
  const board=document.querySelector<HTMLElement>('#board');
  const world=document.querySelector<HTMLElement>('#world');
  if(!g||!board||!world)return;
  const W=board.clientWidth,H=board.clientHeight;
  const layout=layoutBoard(g.board,W<H*1.15);
  const unit=Math.min(64,(W-28)/Math.max(layout.width,5),(H-24)/Math.max(layout.height,5));
  const size=Math.max(1,unit);
  const width=layout.width*size,height=layout.height*size;
  world.style.width=`${width}px`;
  world.style.height=`${height}px`;
  world.style.left=`${(W-width)/2}px`;
  world.style.top=`${(H-height)/2}px`;
  const me=room!.seat;
  const moves=g.turn===me&&!room!.state.paused?legalMoves(g,me):[];
  const allowed=new Set(moves.filter(m=>!selected||m.tileId===selected).map(m=>m.arm));

  world.innerHTML=layout.tiles.map(t=>{
    const p=g.board.tiles.find(p=>p.tile.id===t.id)!;
    // Layout first/second cells are ordered left-to-right or top-to-bottom for display.
    const reverse=t.horizontal?t.first.x>t.second.x:t.first.y>t.second.y;
    const a=reverse?t.secondValue:t.firstValue,b=reverse?t.firstValue:t.secondValue;
    return `<div data-face="${a},${b}" class="board-tile domino ${t.horizontal?'horizontal':'vertical'} ${p.spinner?'spinner':''}" data-tile="${t.id}" aria-label="${p.tile.a} and ${p.tile.b}${p.spinner?', spinner':''}" style="left:${(t.x-layout.minX)*size}px;top:${(t.y-layout.minY)*size}px;width:${t.w*size-3}px;height:${t.h*size-3}px">${faces(a,b)}</div>`;
  }).join('')+layout.ends.map(e=>{
    const can=allowed.has(e.arm);
    const d=Math.max(18,Math.min(34,size*.82));
    return `<button class="end-marker ${can?'available':''} ${selected&&can?'chosen':''}" data-action="end" data-value="${e.arm}" aria-label="${e.arm} end, ${e.value}" ${can?'':'tabindex="-1"'} style="left:${(e.x-layout.minX)*size}px;top:${(e.y-layout.minY)*size}px;width:${d}px;height:${d}px">${e.value}</button>`;
  }).join('');
  applyBoneArt(world);
  applyTransform();
  const canvas=document.querySelector<HTMLCanvasElement>('#effects');
  if(canvas) {
    const dpr=window.devicePixelRatio||1;
    canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    canvas.style.width=`${W}px`;canvas.style.height=`${H}px`;
  }
}

function applyTransform(): void {
  const world=document.querySelector<HTMLElement>('#world');
  if(world)world.style.transform=`translate(${panX}px,${panY}px) scale(${zoom})`;
}
function setZoom(z: number): void {
  zoom=Math.max(1,Math.min(3.5,z));
  if(zoom===1){panX=0;panY=0;}
  clampPan();applyTransform();
}
function clampPan(): void {
  const b=document.querySelector<HTMLElement>('#board');
  if(!b)return;
  const mx=b.clientWidth*(zoom-.5)/1.5, my=b.clientHeight*(zoom-.5)/1.5;
  panX=Math.max(-mx,Math.min(mx,panX));panY=Math.max(-my,Math.min(my,panY));
}
function bindPan(board: HTMLElement): void {
  const pointers=new Map<number,{x:number;y:number}>();
  let distance=0;
  board.addEventListener('wheel',e=>{e.preventDefault();setZoom(zoom*Math.exp(-e.deltaY*.0015));},{passive:false});
  board.addEventListener('pointerdown',e=>{
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2) {
      const [a,b]=[...pointers.values()];distance=Math.hypot(a.x-b.x,a.y-b.y);
    }
  });
  board.addEventListener('pointermove',e=>{
    const prev=pointers.get(e.pointerId);
    if(!prev)return;
    const next={x:e.clientX,y:e.clientY};
    pointers.set(e.pointerId,next);
    if(pointers.size===2) {
      const [a,b]=[...pointers.values()];
      const d=Math.hypot(a.x-b.x,a.y-b.y);
      if(distance>0)setZoom(zoom*d/distance);
      distance=d;
    } else if(zoom>1) {
      panX+=next.x-prev.x;panY+=next.y-prev.y;clampPan();applyTransform();
    }
  });
  const end=(e:PointerEvent)=>{pointers.delete(e.pointerId);distance=0;};
  board.addEventListener('pointerup',end);
  board.addEventListener('pointercancel',end);
  board.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')end(e);});
}

function burst(x: number,y: number,hard: boolean): void {
  const canvas=document.querySelector<HTMLCanvasElement>('#effects');
  if(!canvas||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const dpr=window.devicePixelRatio||1;
  const count=hard?24:12;
  const particles=Array.from({length:count},()=>{
    const a=Math.random()*Math.PI*2, speed=(hard?35:18)+Math.random()*(hard?75:40);
    return {x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed*.65,r:1.5+Math.random()*(hard?4:2.5)};
  });
  const start=performance.now();
  const frame=(now:number)=>{
    if(!canvas.isConnected)return;
    const t=Math.max(0,(now-start)/1000);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,canvas.width/dpr,canvas.height/dpr);
    if(t>.65)return;
    const alpha=1-t/.65;
    ctx.strokeStyle='rgba(239,216,174,'+(alpha*.48)+')';
    ctx.lineWidth=hard?2:1.2;
    ctx.beginPath();ctx.ellipse(x,y,10+t*(hard?125:75),7+t*(hard?85:50),0,0,Math.PI*2);ctx.stroke();
    for(const p of particles) {
      p.x+=p.vx/60;p.y+=p.vy/60;p.vx*=.94;p.vy*=.94;
      ctx.fillStyle='rgba(224,199,157,'+(alpha*.32)+')';
      ctx.beginPath();ctx.arc(p.x,p.y,p.r+t*5,0,Math.PI*2);ctx.fill();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function callout(text: string, sub=''): void {
  const root=document.querySelector<HTMLElement>('#callouts');
  if(!root)return;
  root.innerHTML=`<div class="callout"><strong>${esc(text)}</strong>${sub?`<small>${esc(sub)}</small>`:''}</div>`;
}

function animateEvents(g: GameState, events: GameEvent[]): void {
  const gameId=g.id;
  for(const e of events) {
    if(e.type==='deal') {
      sound.shuffle();zoom=1;panX=0;panY=0;applyTransform();
    } else if(e.type==='draw') sound.draw();
    else if(e.type==='pass') sound.pass();
    else if(e.type==='play') {
      const el=document.querySelector<HTMLElement>(`[data-tile="${e.tileId}"]`);
      const hard=!!e.hard;
      el?.classList.add(hard?'slam-hard':'slam');
      sound.slam(hard);
      window.setTimeout(()=>{
        if(room?.state.game?.id!==gameId)return;
        const board=document.querySelector<HTMLElement>('#board');
        const tile=document.querySelector<HTMLElement>(`[data-tile="${e.tileId}"]`);
        if(board&&tile) {
          const b=board.getBoundingClientRect(),t=tile.getBoundingClientRect();
          burst(t.left-b.left+t.width/2,t.top-b.top+t.height/2,hard);
        }
        if(board&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const table=board.closest<HTMLElement>('.table');
          table?.classList.remove('impact','impact-hard');
          void table?.offsetWidth;
          table?.classList.add(hard?'impact-hard':'impact');
        }
      },160);
      if(e.points) {sound.chime();callout(`+${e.points}!`,g.players[e.player].name);}
      else {
        const p=g.board.tiles.find(t=>t.tile.id===e.tileId);
        if(p&&isDouble(p.tile))callout(p.spinner?'SPINNER!':'DOUBLE!',g.players[e.player].name);
      }
    } else if(e.type==='round') {
      window.setTimeout(()=>{
        if(room?.state.game?.id===gameId)callout(g.roundResult?.locked?'LOCKED!':'DOMINO!',e.points?`+${e.points} bonus`:'');
      },e.points?300:200);
    } else if(e.type==='match') {
      if(room&&g.winners.includes(room.seat))sound.victory();
      else sound.chime(.3);
    }
  }
}

function onRoomChange(): void {
  if(!room)return;
  const g=room.state.game;
  let fresh: GameEvent[]=[];
  if(g) {
    if(g.id!==lastGame) {
      lastGame=g.id;lastSeq=0;selected=null;zoom=1;panX=0;panY=0;
    }
    fresh=g.events.filter(e=>e.seq>lastSeq);
    lastSeq=g.seq;
    if(g.turn!==room.seat)selected=null;
    if(g.phase==='match-over'&&room.seat>=0) {
      const p=g.players[room.seat];
      recordMatch({id:g.id,name:p.name,won:g.winners.includes(room.seat),points:p.score,highestSlam:p.highestSlam});
    }
    if(g.phase==='match-over'&&modal==='pause')modal=null;
  }
  render();
  if(g&&fresh.length)animateEvents(g,fresh);
}

function attach(r: RoomController | OnlineRoom): void {
  room?.close();
  joiningInvite=false;
  room=r;modal=null;selected=null;lastGame='';lastSeq=0;
  r.onChange=onRoomChange;
  r.onError=message=>toast(message);
  if(r.code) {
    const url=new URL(location.href);url.searchParams.set('room',r.code);
    history.replaceState(null,'',url);
  }
  onRoomChange();
  window.scrollTo(0,0);
}

function leave(): void {
  room?.close();room=null;joiningInvite=false;modal=null;selected=null;lastGame='';
  const url=new URL(location.href);url.searchParams.delete('room');
  history.replaceState(null,'',url);
  render();
}

function joinOnline(code: string): void {
  attach(new OnlineRoom({code,name,avatar:selectedAvatar}));
}

async function copy(text: string, success: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);toast(success);
  } catch {
    const input=document.createElement('textarea');
    input.value=text;input.style.position='fixed';input.style.opacity='0';
    document.body.appendChild(input);input.select();
    const ok=document.execCommand('copy');input.remove();
    toast(ok?success:'Copy unavailable. Select the invite URL to copy it.');
  }
}

function readName(): void {
  const input=document.querySelector<HTMLInputElement>('#player-name');
  if(input){name=cleanName(input.value,'You');store.set('bones-name',name);}
}
function changeSettings(patch: Partial<Settings>): void {
  if(room) {
    if(room.isHost)room.updateSettings({...room.state.settings,...patch});
  } else {settings={...settings,...patch};render();}
}
function closeModal(): void {
  if(room?.state.paused)room.dispatch({type:'pause'});
  modal=null;render();
}

document.addEventListener('pointerdown',e=>{
 sound.unlock();
 const tile=(e.target as HTMLElement).closest<HTMLElement>('.hand-tile.playable');
 if(tile)tile.classList.add('dragging');
},{capture:true});
const releaseTile=()=>document.querySelectorAll('.hand-tile.dragging').forEach(t=>t.classList.remove('dragging'));
document.addEventListener('pointerup',releaseTile);
document.addEventListener('pointercancel',releaseTile);
document.addEventListener('keydown',e=>{
  sound.unlock();
  if(e.key==='Escape'&&modal)closeModal();
});

document.addEventListener('input',e=>{
  const el=e.target as HTMLInputElement;
  if(el.id==='player-name'){name=el.value;store.set('bones-name',name);}
  if(el.id==='join-code'){
    const value=el.value;
    el.value=/^https?:/i.test(value.trim())?(normalizeCode(value)??value):value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
    joinCode=el.value;
  }
});

document.addEventListener('submit',e=>{
  if((e.target as HTMLElement).id!=='join-form')return;
  e.preventDefault();readName();
  const code=normalizeCode(joinCode);
  if(!code||code.length<5){toast('Enter the 5-character room code from your friend.');return;}
  try{joinOnline(code);}catch(err){toast((err as Error).message);}
});

document.addEventListener('dblclick',e=>{
  const el=(e.target as HTMLElement).closest<HTMLElement>('[data-action="select"]');
  if(!el||!room?.state.game)return;
  const g=room.state.game;
  if(g.turn!==room.seat)return;
  const moves=legalMoves(g,room.seat).filter(m=>m.tileId===el.dataset.value);
  if(moves.length===1)room.dispatch({type:'play',move:moves[0]});
});

document.addEventListener('click',async e=>{
  const el=(e.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if(!el||(el as HTMLButtonElement).disabled)return;
  const action=el.dataset.action!, value=el.dataset.value??'';
  const g=room?.state.game;
  try {
    switch(action) {
      case 'surface': setSurface(value==='wood'||value==='felt'?value:surface==='wood'?'felt':'wood');break;
      case 'mute': sound.toggle();render();break;
      case 'rules': modal='rules';render();break;
      case 'leaderboard': modal='leaderboard';render();break;
      case 'backdrop': if(e.target===el)closeModal();break;
      case 'close-modal': closeModal();break;
      case 'avatar':
        if(validAvatar(value)) {
          selectedAvatar=value;store.set('bones-avatar',value);
          if(room)room.dispatch({type:'avatar',avatar:value});else render();
        }
        break;
      case 'mode': changeSettings({mode:value as Settings['mode'],variant:value==='all-fives'?'draw':currentSettings().variant});break;
      case 'variant': changeSettings({variant:value as Settings['variant']});break;
      case 'blitz': changeSettings({blitz:value==='on'});break;
      case 'target': changeSettings({target:Number(value) as 100|150});break;
      case 'capacity':
        if(room)room.setCapacity(Number(value));else{capacity=Number(value);render();}
        break;
      case 'solo': {
        readName();
        const r=new RoomController({host:true,solo:true,name,avatar:selectedAvatar,capacity,settings});
        attach(r);r.dispatch({type:'start'});break;
      }
      case 'create': {
        if(creating)break;
        creating=true;readName();
        const button=el as HTMLButtonElement;button.disabled=true;button.textContent='Creating table…';
        try {
          const session=await createOnlineRoom({name,avatar:selectedAvatar,capacity,settings});
          attach(new OnlineRoom({code:session.code,token:session.token,name,avatar:selectedAvatar}));
        } finally {creating=false;if(!room)render();}
        break;
      }
      case 'resume': {
        readName();
        const code=normalizeCode(value);
        if(code)joinOnline(code);
        break;
      }
      case 'cancel-join': leave();break;
      case 'return-join': {
        const code=room?.code??'';
        if(room instanceof OnlineRoom)room.suspend();
        room=null;modal=null;
        if(code)forgetSession(code);
        joinCode=code;joiningInvite=true;render();
        break;
      }
      case 'share-link': {
        if(room?.code&&navigator.share){
          try{await navigator.share({title:'Bones: Level 29 Dominoes',text:`Join my Bones dominoes table. Room code: ${room.code}`,url:currentInvite()});}
          catch(err){if((err as Error).name!=='AbortError')await copy(currentInvite(),'Invite link copied.');}
        }
        break;
      }
      case 'copy-code': if(room?.code)await copy(room.code,'Room code copied.');break;
      case 'copy-link': if(room?.code)await copy(currentInvite(),'Invite link copied.');break;
      case 'fill': room?.dispatch({type:'fill'});break;
      case 'start': modal=null;room?.dispatch({type:'start'});break;
      case 'lobby': modal=null;room?.lobby();break;
      case 'select': {
        if(!g||!room)break;
        if(g.turn!==room.seat){toast('Wait for your turn.');break;}
        if(!legalMoves(g,room.seat).some(m=>m.tileId===value)){toast(g.openingTile?'Start with the highlighted opening bone.':'That bone does not match an open end.');break;}
        selected=selected===value?null:value;render();break;
      }
      case 'place':
        if(selected){const move:Move={tileId:selected,arm:value as Move['arm']};selected=null;room?.dispatch({type:'play',move});}
        break;
      case 'end': {
        if(!g||!room||g.turn!==room.seat)break;
        const moves=legalMoves(g,room.seat).filter(m=>m.arm===value);
        if(selected) {
          const m=moves.find(m=>m.tileId===selected);
          if(m){selected=null;room.dispatch({type:'play',move:m});}
        } else if(moves.length)toast('Select a bone from your hand first.');
        break;
      }
      case 'hint': {
        if(g&&room){const m=chooseMove(g,room.seat);if(m){selected=m.tileId;render();}}
        break;
      }
      case 'draw': room?.dispatch({type:'draw'});break;
      case 'pass': room?.dispatch({type:'pass'});break;
      case 'next': room?.dispatch({type:'next'});break;
      case 'zoom-in': setZoom(zoom*1.25);break;
      case 'zoom-out': setZoom(zoom/1.25);break;
      case 'fit': setZoom(1);break;
      case 'pause':
        if(room&&!room.code&&g&&g.phase!=='match-over'&&!room.state.paused)room.dispatch({type:'pause'});
        modal='pause';render();break;
      case 'leave':
        if(g&&g.phase!=='match-over'&&room?.connected){modal='leave';render();}
        else leave();
        break;
      case 'confirm-leave': leave();break;
      case 'view-board': if(g){dismissedMatch=g.id;render();}break;
      case 'results': dismissedMatch=null;render();break;
    }
  } catch(err){toast((err as Error).message);}
});

let previousSecond=-1;
window.setInterval(()=>{
  const g=room?.state.game;
  const clock=document.querySelector<HTMLElement>('#clock');
  if(!g||!clock||!g.settings.blitz)return;
  const b=clock.querySelector('b');
  if(b)b.textContent=timeText(g.remainingMs);
  clock.classList.toggle('urgent',g.remainingMs<=20000);
  const sec=Math.ceil(g.remainingMs/1000);
  if(sec!==previousSecond) {
    previousSecond=sec;
    if(sec>0&&sec<=5&&g.phase!=='match-over'&&!room?.state.paused)sound.tick();
  }
},200);



window.addEventListener('pagehide',()=>{
  if(room instanceof OnlineRoom)room.suspend();
  else room?.close();
});
window.addEventListener('pageshow',e=>{
  if(e.persisted&&room?.closed)location.reload();
});

const initialCode=parseInvite(location.href);
if(new URLSearchParams(location.search).has('room')) {
  if(initialCode&&initialCode.length>=5) {
    joinCode=initialCode;
    if(savedSession(initialCode))joinOnline(initialCode);
    else {joiningInvite=true;render();}
  } else {
    render();
    toast('That invite does not contain a valid room code.');
  }
} else render();
