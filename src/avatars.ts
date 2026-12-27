export interface AvatarPreset {
  id: string;
  name: string;
  description: string;
  skin: string;
  shade: string;
  hair: string;
  style: 'afro' | 'locs' | 'fade' | 'curly' | 'bob' | 'bun' | 'waves' | 'braids';
  shirt: string;
  bg: string;
  beard?: boolean;
  glasses?: boolean;
}

export const AVATARS: AvatarPreset[] = [
  {id:'nia',name:'Nia',description:'Black woman with a natural afro',skin:'#70432c',shade:'#54301f',hair:'#211612',style:'afro',shirt:'#e0ad48',bg:'#315c4c'},
  {id:'marcus',name:'Marcus',description:'Black man with locs and a beard',skin:'#4e2e20',shade:'#392016',hair:'#19110f',style:'locs',shirt:'#b94f3d',bg:'#6c5030',beard:true},
  {id:'malik',name:'Malik',description:'Black man with a high-top fade',skin:'#8d5838',shade:'#6d4028',hair:'#201713',style:'fade',shirt:'#3f7969',bg:'#51405f'},
  {id:'zuri',name:'Zuri',description:'Black woman with long braids',skin:'#a66b45',shade:'#84502f',hair:'#241813',style:'braids',shirt:'#75558f',bg:'#9a633b'},
  {id:'lucia',name:'Lucía',description:'Latina woman with curly hair',skin:'#c68b60',shade:'#a66c45',hair:'#3b241a',style:'curly',shirt:'#c45c65',bg:'#386b70'},
  {id:'mateo',name:'Mateo',description:'Latino man with wavy hair',skin:'#a96f49',shade:'#895535',hair:'#2b1c15',style:'waves',shirt:'#d8c6a0',bg:'#80503c',beard:true},
  {id:'mei',name:'Mei',description:'Asian woman with a black bob',skin:'#e5bb91',shade:'#c99c72',hair:'#17191d',style:'bob',shirt:'#3d668f',bg:'#9b554d',glasses:true},
  {id:'kenji',name:'Kenji',description:'Asian man with a top bun',skin:'#d3a276',shade:'#b3835b',hair:'#202024',style:'bun',shirt:'#8b3f49',bg:'#42604b'},
  {id:'grace',name:'Grace',description:'White woman with wavy auburn hair',skin:'#f0cfb2',shade:'#d6ad8e',hair:'#8c4529',style:'curly',shirt:'#466d55',bg:'#6c5274'},
  {id:'owen',name:'Owen',description:'White man with short blond hair',skin:'#e8bfa0',shade:'#cda083',hair:'#b38b50',style:'waves',shirt:'#4c557f',bg:'#8b643e',glasses:true},
];

export const DEFAULT_AVATAR = 'nia';
export function validAvatar(id: unknown): id is string {
  return typeof id === 'string' && AVATARS.some(a=>a.id===id);
}

export function aiAvatar(index: number, used: (string | undefined)[]): string {
  const preferred = ['marcus','lucia','mei','owen','zuri','malik','mateo','kenji','grace','nia'];
  const order = [...preferred.slice(Math.max(0,index-1)),...preferred];
  return order.find(id=>!used.includes(id)) ?? preferred[0];
}

export function avatarSVG(id?: string): string {
  const a=AVATARS.find(x=>x.id===id)??AVATARS[0];
  const ink='#2b1c15', h=a.hair;
  const female=['nia','zuri','lucia','mei','grace'].includes(a.id);
  const elder=a.id==='marcus'||a.id==='mateo';
  const light:Record<string,string>={nia:'#906044',marcus:'#704832',malik:'#ad7650',zuri:'#c3885c',lucia:'#dda77c',mateo:'#c68e63',mei:'#f3d2ad',kenji:'#e5bd94',grace:'#fbe2c8',owen:'#f6d6b8'};
  const hi=light[a.id]??a.skin;
  const hairLight:Record<string,string>={nia:'#493024',marcus:'#49372b',malik:'#493126',zuri:'#4b3023',lucia:'#65402b',mateo:'#594033',mei:'#3b3b3c',kenji:'#45413a',grace:'#b66b40',owen:'#d5b47a'};
  const hl=hairLight[a.id]??'#59402d';
  const backgrounds:Record<string,string>={nia:'#31594b',marcus:'#795638',malik:'#3e555b',zuri:'#8b5738',lucia:'#38666a',mateo:'#80503c',mei:'#8c5145',kenji:'#465f49',grace:'#756044',owen:'#496071'};
  const shirts:Record<string,string>={nia:'#d4a344',marcus:'#9e4937',malik:'#3d7865',zuri:'#a85d38',lucia:'#b95e52',mateo:'#dfcfa9',mei:'#3c627e',kenji:'#873f3d',grace:'#496e52',owen:'#4b5874'};
  const bg=backgrounds[a.id]??a.bg,shirt=shirts[a.id]??a.shirt;
  let seed=0;for(const c of a.id)seed+=c.charCodeAt(0);
  const rand=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646;};
  const f=(n:number)=>n.toFixed(1);
  let back='',front='',accessory='';

  if(a.style==='afro') {
    back=`<path d="M17 47C10 39 15 30 18 27C15 17 25 13 29 13C33 5 43 7 47 8C55 4 61 9 66 11C75 10 78 18 81 22C89 28 85 36 86 41C89 51 82 55 79 60C72 69 62 68 50 67C35 70 23 65 21 57C16 56 15 51 17 47Z" fill="${h}" stroke="${ink}" stroke-width="1.5"/>`;
    for(let i=0;i<100;i++){
      const ang=rand()*Math.PI*2,rad=Math.sqrt(rand());
      const x=50+Math.cos(ang)*31*rad,y=37+Math.sin(ang)*29*rad;
      back+=`<path d="M${f(x-1.7)} ${f(y+.5)}q.4-3 3-2.2t.4 3.2q-1.7.8-2.2-.7" fill="none" stroke="${i%3?'#493124':'#5d3e2c'}" stroke-width=".85"/>`;
    }
    front=`<path d="M29 43C27 28 34 20 49 20C64 19 72 29 71 43L67 35C61 31 57 29 51 28C43 32 36 33 33 36Z" fill="${h}"/>
    <path d="M28 34C29 23 37 17 50 17C63 16 71 23 72 33C60 28 43 29 28 34Z" fill="#a94732" stroke="${ink}" stroke-width="1.3"/>
    <path d="M30 29C43 22 59 22 70 29M29 33C43 27 60 27 71 32" fill="none" stroke="#e6bd70" stroke-width="1.3"/>
    <path d="M66 22C73 12 82 15 80 23C79 28 73 29 69 28C77 32 79 36 73 38C68 38 65 31 64 28Z" fill="#b45438" stroke="${ink}" stroke-width="1.2"/>
    <g fill="#efd49a"><circle cx="39" cy="26" r="1"/><circle cx="49" cy="23.8" r="1"/><circle cx="59" cy="24.5" r="1"/><circle cx="75" cy="21" r="1.2"/></g>`;
  } else if(a.style==='locs') {
    const locs=[[29,28,20,65],[33,22,25,72],[37,19,30,65],[63,19,70,67],[67,22,76,72],[71,29,81,62],[26,35,16,55],[74,35,85,53]];
    back=locs.map(([x1,y1,x2,y2],i)=>{
      let marks='';
      for(let j=1;j<8;j++){const t=j/8,x=x1+(x2-x1)*t,y=y1+(y2-y1)*t;marks+=`<path d="M${f(x-2)} ${f(y-1)}l4 2" stroke="${j%2?'#514033':'#3e3027'}" stroke-width="1"/>`;}
      return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${ink}" stroke-width="8.5" stroke-linecap="round"/><path d="M${x1} ${y1}L${x2} ${y2}" stroke="${i%2?'#30231c':h}" stroke-width="6.5" stroke-linecap="round"/>${marks}`;
    }).join('')+`<path d="M27 43C24 17 35 12 50 13C67 12 75 23 72 45Z" fill="${h}"/>`;
    front=`<path d="M29 39C28 23 37 18 50 19C64 18 72 26 71 40L66 31L61 34L57 28L49 32L44 28L36 34Z" fill="${h}"/>`;
    accessory=`<g transform="rotate(-7 50 23)"><path d="M29 27C29 20 32 9 37 8C42 7 45 12 50 11C56 10 61 6 65 9C69 13 70 22 72 27Z" fill="#4b4935" stroke="${ink}" stroke-width="1.5"/><path d="M37 11C35 17 35 21 35 24M64 12L67 24" stroke="#77705a" stroke-width="1.5" fill="none"/><path d="M30 23Q50 26 71 22L72 29Q50 32 29 29Z" fill="#29231c"/><path d="M16 28C25 23 31 27 40 28C57 30 70 24 82 25C88 26 83 32 74 34C54 39 28 36 18 32C15 31 14 29 16 28Z" fill="#5c5840" stroke="${ink}" stroke-width="1.5"/><path d="M22 30C39 35 65 34 80 28" fill="none" stroke="#8d8060" stroke-width="1"/><path d="M64 23l4-.5v6l-4 .6z" fill="#c6a15c"/></g>`;
  } else if(a.style==='fade') {
    front=`<path d="M28.5 43L27 25C26 16 29 12 35 12L63 11C70 11 73 16 72 24L71 43L67 43L66 30C57 27 42 28 34 31L32 43Z" fill="${h}" stroke="${ink}" stroke-width="1.2"/>
    <path d="M29 32L33 31L32 44L29 43ZM68 30L72 30L71 43L68 43Z" fill="#4b3325"/>
    <path d="M30 35L33 34M30 38L32.5 37M68 34L71.5 35M68.5 37L71 38" stroke="${a.skin}" stroke-width=".8"/>`;
    for(let i=0;i<55;i++){const x=30+rand()*39,y=14+rand()*13;front+=`<path d="M${f(x)} ${f(y)}l1.5-.6" stroke="${i%3?'#493527':'#5c4030'}" stroke-width="1" stroke-linecap="round"/>`;}
  } else if(a.style==='braids') {
    back=`<path d="M26 44C22 19 35 11 50 12C68 11 77 24 73 45L78 79L22 79Z" fill="${h}" stroke="${ink}" stroke-width="1.4"/>`;
    const braid=(x:number,y:number,len:number,dir:number)=>{
      let s=`<path d="M${x} ${y}Q${x+dir*5} ${y+len*.5} ${x+dir*2} ${y+len}" fill="none" stroke="${ink}" stroke-width="6.8" stroke-linecap="round"/>`;
      for(let j=0;j<len/4;j++){const yy=y+j*4,xx=x+dir*(2*Math.sin(j/(len/4)*Math.PI)+2*j/(len/4));s+=`<path d="M${f(xx-2.5)} ${f(yy)}q3-2 5 1q-1 3-5 2q-2-1 0-3" fill="${j%2?'#30221b':'#3c2a20'}" stroke="#1e1511" stroke-width=".6"/>`;}
      return s+`<rect x="${x+dir*2-2.7}" y="${y+len-5}" width="5.4" height="3.5" rx=".7" fill="#d0a653" stroke="#49301c" stroke-width=".6"/>`;
    };
    back+=braid(29,30,48,-1)+braid(35,23,48,-1)+braid(65,23,48,1)+braid(71,30,48,1)+braid(24,36,34,-1)+braid(76,36,34,1);
    front=`<path d="M29 43C26 24 36 15 50 15C65 15 73 25 71 43L66 33C59 29 54 24 50 20C45 27 38 31 34 34Z" fill="${h}" stroke="${ink}" stroke-width="1"/>
    <path d="M50 16V21M47 17Q39 23 31 31M43 18Q35 22 30 27M53 17Q61 23 69 31M57 18Q66 22 71 27M48 21Q40 29 32 36M52 21Q60 29 68 36" fill="none" stroke="#72503a" stroke-width="1.1"/>`;
  } else if(a.style==='curly') {
    const pts=[[27,60,9],[22,49,10],[21,37,10],[25,26,11],[34,17,11],[46,13,12],[59,14,11],[70,20,11],[77,30,10],[79,42,10],[77,54,10],[72,64,9],[63,68,8],[34,68,9]];
    for(const [x,y,r] of pts)back+=`<circle cx="${x}" cy="${y}" r="${r}" fill="${h}" stroke="${ink}" stroke-width="1.1"/>`;
    back+=`<ellipse cx="50" cy="39" rx="27" ry="27" fill="${h}"/>`;
    for(let i=0;i<65;i++){
      const ang=rand()*Math.PI*2,x=50+Math.cos(ang)*(24+rand()*8),y=40+Math.sin(ang)*(25+rand()*6);
      back+=`<path d="M${f(x-2)} ${f(y+2)}c-3-5 4-8 5-3c1 3-3 5-4 2" fill="none" stroke="${hl}" stroke-width="1.15" opacity=".85"/>`;
    }
    front=`<path d="M29 43C25 27 35 17 49 17C64 16 73 27 71 43C67 39 67 32 63 28C59 34 51 34 46 31C42 36 36 34 33 38L32 44Z" fill="${h}" stroke="${ink}" stroke-width="1"/>
    <path d="M33 32C33 23 43 20 48 22C42 25 43 29 37 29M48 25C51 18 61 20 62 25C58 23 55 28 51 28M63 27C68 28 69 34 68 37" fill="none" stroke="${hl}" stroke-width="1.5"/>`;
    if(a.id==='lucia')accessory=`<g transform="translate(72 29) rotate(15)"><g fill="#e8c77e" stroke="#593a25" stroke-width=".8"><ellipse cy="-5" rx="3.3" ry="5"/><ellipse cx="5" cy="-1" rx="5" ry="3.3"/><ellipse cx="3" cy="5" rx="3.3" ry="5"/><ellipse cx="-4" cy="4" rx="3.3" ry="5"/><ellipse cx="-5" cy="-2" rx="5" ry="3.3"/></g><circle r="2.5" fill="#9e432c"/></g>`;
    if(a.id==='grace')accessory=`<path d="M30 29Q49 17 70 27" fill="none" stroke="#3d5144" stroke-width="4"/><path d="M31 28Q49 18 69 26" fill="none" stroke="#d8bd83" stroke-width="1" stroke-dasharray="2 2"/>`;
  } else if(a.style==='bob') {
    back=`<path d="M23 65L22 35C22 18 34 11 50 12C68 11 78 22 78 37L77 65Q68 70 61 65H36Q29 70 23 65Z" fill="${h}" stroke="${ink}" stroke-width="1.5"/><path d="M26 35Q24 52 27 63M73 34Q76 51 73 64M29 29L28 57" fill="none" stroke="#45413b" stroke-width="1.4"/>`;
    front=`<path d="M27 43L26 32C27 18 38 13 51 14C66 14 74 23 73 39L70 44L68 30L61 32L62 25L53 32L43 33L45 27L35 34L32 34L31 45Z" fill="${h}" stroke="${ink}" stroke-width="1.1"/><path d="M33 25Q40 17 51 18M54 19Q65 18 69 27" fill="none" stroke="#4b4740" stroke-width="1.4"/>`;
    accessory=`<path d="M65 20l10-3 1 4-10 3z" fill="#c99d4e" stroke="${ink}" stroke-width=".8"/>`;
  } else if(a.style==='bun') {
    back=`<path d="M39 17C35 7 43 3 51 4C61 3 65 11 60 19Z" fill="${h}" stroke="${ink}" stroke-width="1.4"/><path d="M34 12L67 7" stroke="#c4a16a" stroke-width="2.5" stroke-linecap="round"/><path d="M43 13Q43 6 51 7Q57 7 57 13M46 15Q48 10 54 11" fill="none" stroke="${hl}" stroke-width="1.2"/>`;
    front=`<path d="M29 43C25 27 33 16 49 16C65 15 73 26 71 43L67 35L66 28C56 29 48 24 43 25C38 29 34 31 33 36L32 44Z" fill="${h}" stroke="${ink}" stroke-width="1.2"/><path d="M32 32Q34 20 47 19M36 28Q43 20 51 19M48 22Q59 19 68 29M54 25Q63 25 68 33" fill="none" stroke="${hl}" stroke-width="1.2"/>`;
  } else {
    front=`<path d="M28.5 43C25 35 26 24 32 20C34 14 42 15 46 12C51 10 55 14 60 13C69 14 74 23 72 32L70 43L67 42L66 29C59 27 55 24 52 23C47 29 39 28 34 32L32 43Z" fill="${h}" stroke="${ink}" stroke-width="1.2"/>
    <path d="M31 29C32 21 39 20 44 17C40 23 36 24 34 30M39 26C46 23 47 17 53 17C49 23 47 26 39 28M51 21C59 16 66 19 68 26M57 24C63 23 66 27 67 31" fill="none" stroke="${hl}" stroke-width="1.5" stroke-linecap="round"/>`;
    if(a.id==='mateo')accessory=`<path d="M27 31C26 19 35 12 48 12C63 10 73 19 74 29L70 34C55 30 40 31 28 35Z" fill="#59604a" stroke="${ink}" stroke-width="1.4"/><path d="M48 13L43 29M49 13L57 29M48 13L31 28M51 13L69 28" fill="none" stroke="#85836a" stroke-width="1"/><path d="M27 31C39 27 61 27 77 32C80 35 72 38 64 36C50 32 37 35 27 36C24 35 24 32 27 31Z" fill="#414737" stroke="${ink}" stroke-width="1.3"/>`;
  }

  const face=female?'M30 35C30 23 39 21 50 22C63 21 70 27 70 37L69 51C68 60 59 70 50 72C41 70 32 61 31 52Z':'M29 34C29 22 39 20 51 21C64 20 71 27 71 36L71 53C70 62 62 70 52 73C42 73 32 65 30 56Z';
  let clothing=`<path d="M8 101C9 87 15 81 28 77L40 73H60L72 77C86 81 92 88 94 101Z" fill="${shirt}" stroke="${ink}" stroke-width="1.6"/>
  <path d="M72 78C86 82 92 89 94 101H72L68 84Z" fill="#21170f" opacity=".22"/>
  <path d="M23 84L19 100M78 86L81 100M30 96Q34 89 33 84" fill="none" stroke="${ink}" stroke-width="1.1" opacity=".45"/>`;
  if(female){
    clothing+=`<path d="M38 74Q50 88 62 74L67 77Q61 94 50 94Q38 92 33 77Z" fill="${a.shade}" stroke="${ink}" stroke-width="1.1"/>
    <path d="M35 77Q40 91 50 92Q61 91 65 77" fill="none" stroke="#e8cf9e" stroke-width="1.3"/>
    <path d="M40 77Q43 86 50 87Q57 86 60 77" fill="none" stroke="#e4c17c" stroke-width="1.1"/><path d="M50 87l-2 3 2 2 2-2z" fill="#efd49a"/>`;
    if(['nia','zuri','lucia'].includes(a.id))for(let i=0;i<16;i++){const x=14+(i%8)*10+(Math.floor(i/8)%2)*3,y=i<8?88:97;if(x>36&&x<64&&y<96)continue;clothing+=`<path d="M${x} ${y-2}l2 2-2 2-2-2z" fill="#f0d7a4" opacity=".55"/>`;}
    if(a.id==='mei')clothing+=`<path d="M36 74L50 85L64 74L69 80L51 94L31 80Z" fill="#d8c8a6" stroke="${ink}" stroke-width="1"/>`;
  }else{
    clothing+=`<path d="M40 73L50 83L60 73L65 78L57 101H43L35 78Z" fill="#e4d4b1" stroke="${ink}" stroke-width="1"/>
    <path d="M39 73L49 84L40 91L32 78ZM61 73L51 84L60 91L68 78Z" fill="${shirt}" stroke="${ink}" stroke-width="1.2"/>
    <path d="M32 79L29 87L36 91L40 101M69 79L72 87L65 92L61 101" fill="none" stroke="${ink}" stroke-width="1.2" opacity=".7"/>`;
    if(a.id==='malik')clothing+=`<path d="M41 77Q50 94 60 77" fill="none" stroke="#e5bf6d" stroke-width="1.8"/><circle cx="50" cy="89" r="2" fill="#e5bf6d"/>`;
    if(a.id==='owen'||a.id==='marcus')clothing+=`<path d="M27 80L33 78L37 101H30ZM68 78L74 80L71 101H64Z" fill="#49382a" stroke="${ink}" stroke-width=".8"/><rect x="30" y="91" width="6" height="5" rx="1" fill="none" stroke="#c9a66a"/><rect x="65" y="91" width="6" height="5" rx="1" fill="none" stroke="#c9a66a"/>`;
    if(a.id==='mateo')clothing+=`<path d="M20 87h12v11h-12zM69 87h12v11H69zM26 87v11M75 87v11" fill="none" stroke="#8d7958" stroke-width=".9"/>`;
    if(a.id==='kenji')clothing+=`<path d="M37 74L61 101M64 75L43 101" fill="none" stroke="#d8c49e" stroke-width="3.5"/>`;
  }
  const asian=a.id==='mei'||a.id==='kenji';
  const eye=(x:number,right:boolean)=>{
    if(a.id==='malik'&&right)return `<path d="M${x-4.5} 44Q${x} 40.5 ${x+4.5} 43.7" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>`;
    return `<path d="M${x-4.6} 44.3Q${x-.5} ${asian?41:39.8} ${x+4.6} ${asian?43:44}Q${x+.5} 47.5 ${x-4.6} 44.3Z" fill="#f2e5ca" stroke="${ink}" stroke-width=".85"/>
    <ellipse cx="${x+.4}" cy="44" rx="2.15" ry="2.65" fill="${a.id==='owen'?'#4c6260':a.id==='grace'?'#665039':'#38251b'}"/><circle cx="${x+.5}" cy="44" r="1.15" fill="#1d1511"/><circle cx="${x-.3}" cy="43" r=".75" fill="#fff5df"/>
    <path d="M${x-5} 44Q${x} 39 ${x+5} ${asian?42.8:43.7}" fill="none" stroke="${ink}" stroke-width="1.45" stroke-linecap="round"/>`;
  };
  const brow=a.id==='owen'?'#765638':a.id==='grace'?'#653723':h;
  let beard='';
  if(a.beard)beard=`<path d="M30 49L33 55Q36 57 39 56Q44 54 47 55H53Q57 54 61 56Q66 57 68 54L71 48L69 61Q65 70 57 74L49 76Q39 73 34 67Q30 60 30 49Z" fill="${h}"/>
    <path d="M32 57Q35 69 43 72M37 65L40 70M61 70L66 63M67 56L65 64M45 72H54" fill="none" stroke="${elder?'#8c7960':hl}" stroke-width=".9" opacity=".8"/>
    <path d="M39 58Q43 53 49 55Q51 56 52 55Q58 53 62 58Q55 60 50 57Q44 60 39 58Z" fill="${h}"/>`;
  const openSmile=['nia','malik','lucia','zuri','owen'].includes(a.id);
  const mouth=openSmile
    ?`<path d="M40.5 60Q50 62 60 59.5Q58 68 50 68Q43 67 40.5 60Z" fill="#3d211a" stroke="${ink}" stroke-width=".9"/><path d="M42 61Q51 62.5 58.5 60.7L57 63.5Q49 65 43 63.5Z" fill="#f5e8ca"/><path d="M46 66Q51 64 55 66Q51 68 46 66Z" fill="#a85f48"/>`
    :`<path d="M41 60.5Q46 59 49 59.5L51 59.5Q55 58.5 60 60Q55 66 49 65.5Q44 65 41 60.5Z" fill="${a.beard?'#a66e50':female&&a.id!=='nia'&&a.id!=='zuri'?'#874b3b':'#593326'}"/><path d="M40.5 60Q50 63 60.5 59.5" fill="none" stroke="${a.beard?'#e0b995':ink}" stroke-width="1.1" stroke-linecap="round"/>`;
  let glasses='';
  if(a.glasses)glasses=a.id==='mei'
    ?`<g fill="#fff4d9" fill-opacity=".09" stroke="#3c2920" stroke-width="1.65"><circle cx="39.5" cy="44" r="7.2"/><circle cx="60.5" cy="44" r="7.2"/><path d="M46.7 43Q50 41 53.3 43M32.3 42L29 41M67.7 42L71 41" fill="none"/></g>`
    :`<g fill="#fff4d9" fill-opacity=".08" stroke="#3b3026" stroke-width="1.7"><path d="M32 39H46L45.5 48Q39 51 33 48Z"/><path d="M54 39H68L67 48Q61 51 54.5 48Z"/><path d="M46 42Q50 40 54 42M29 40H32M68 40H71" fill="none"/></g>`;
  const earrings=female?'<g fill="none" stroke="#e8c477" stroke-width="1.6"><ellipse cx="29" cy="54" rx="2.5" ry="4"/><ellipse cx="71" cy="54" rx="2.5" ry="4"/></g>':'';
  const freckles=['grace','owen','lucia','zuri'].includes(a.id)?`<g fill="${a.shade}"><circle cx="35" cy="51" r=".65"/><circle cx="38" cy="52.5" r=".6"/><circle cx="40" cy="50.5" r=".55"/><circle cx="61" cy="51" r=".6"/><circle cx="64" cy="52" r=".65"/><circle cx="66" cy="50" r=".55"/></g>`:'';

  return `<svg class="portrait" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
  <rect width="100" height="100" fill="${bg}"/>
  <path d="M9 100V39C9 17 27 5 50 5S91 17 91 39V100" fill="#f0d6a3" opacity=".10"/>
  <path d="M13 100V40C13 20 29 10 50 10S87 20 87 40V100M0 76H100M0 80H100" fill="none" stroke="#211a13" stroke-width="2" opacity=".18"/>
  ${back}${clothing}
  <path d="M41 62H59L60 76Q57 83 50 84Q43 82 40 76Z" fill="${a.shade}" stroke="${ink}" stroke-width="1.1"/>
  <path d="M30 41C22 37 23 52 31 54M70 41C78 37 77 52 69 54" fill="${a.skin}" stroke="${ink}" stroke-width="1.3"/>
  <path d="M28 44Q26 47 30 50M72 44Q74 47 70 50" fill="none" stroke="${a.shade}" stroke-width="1.2"/>
  <path d="${face}" fill="${a.skin}" stroke="${ink}" stroke-width="1.45" stroke-linejoin="round"/>
  <path d="M62 25C69 28 70 34 70 39L69 52C67 62 58 70 50 72C57 65 62 61 64 53C66 43 65 33 62 25Z" fill="${a.shade}" opacity=".65"/>
  <path d="M34 35Q39 30 47 31L43 35Q37 35 34 41ZM34 49Q38 47 42 49L39 55Q35 55 34 49Z" fill="${hi}" opacity=".65"/>
  <ellipse cx="36.5" cy="52" rx="4.5" ry="2.5" fill="#9e5138" opacity=".22"/><ellipse cx="63" cy="52" rx="4" ry="2.5" fill="#9e5138" opacity=".22"/>
  ${beard}
  <g fill="none" stroke="${brow}" stroke-width="${female?1.8:2.6}" stroke-linecap="round"><path d="M34.5 38.5Q39 35.5 44.5 38"/><path d="M55.5 38Q61 ${a.id==='marcus'||a.id==='lucia'?'33.8':'35.5'} 65.5 38"/></g>
  ${eye(39.5,false)}${eye(60.5,true)}
  <path d="M49.5 42L48 51Q47 54 45.5 54.5Q48 57 51 56Q54 56.5 55.5 54" fill="none" stroke="${a.shade}" stroke-width="1.7" stroke-linecap="round"/>
  <path d="M50 43L51.5 51L53.5 53" fill="none" stroke="${hi}" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M45.5 54.5q1.5-.8 2.5.2M53 54.7q1.2-1 2.5-.2" fill="none" stroke="${ink}" stroke-width="1" stroke-linecap="round"/>
  ${freckles}${mouth}
  ${elder?`<path d="M34 48l3 1M63 49l3-1M40 55l-2 4M61 55l2 4" fill="none" stroke="${a.shade}" stroke-width="1" stroke-linecap="round"/>`:''}
  ${front}${glasses}${earrings}${accessory}
  </svg>`;
}
