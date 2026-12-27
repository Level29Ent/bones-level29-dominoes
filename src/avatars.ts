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
  const h=a.hair;
  let back='',front='';
  switch(a.style) {
    case 'afro':
      back=`<g fill="${h}"><circle cx="32" cy="25" r="21"/><circle cx="16" cy="27" r="10"/><circle cx="48" cy="27" r="10"/><circle cx="22" cy="12" r="10"/><circle cx="41" cy="12" r="11"/></g>`;
      front=`<path d="M19 28 Q19 12 32 12 Q46 12 45 28 Q39 19 32 19 Q25 20 19 28Z" fill="${h}"/>`;
      break;
    case 'locs':
      back=`<g fill="none" stroke="${h}" stroke-width="7" stroke-linecap="round"><path d="M19 23 L14 49M23 17 L19 51M45 23 L50 49M41 17 L45 51M32 12 L24 12M32 12 L41 13"/></g><path d="M17 29 Q16 9 32 9 Q49 9 47 29Z" fill="${h}"/>`;
      front=`<path d="M19 27 Q20 12 33 13 Q44 13 45 26 L39 20 L32 22 L26 19Z" fill="${h}"/>`;
      break;
    case 'braids':
      back=`<g stroke="${h}" stroke-width="5" stroke-linecap="round"><path d="M20 23 Q12 39 17 57M24 18 Q18 40 21 55M44 23 Q52 39 47 57M40 18 Q46 40 43 55"/></g><path d="M17 30 Q16 9 32 10 Q48 9 47 30Z" fill="${h}"/><circle cx="17" cy="55" r="2" fill="#e8bd62"/><circle cx="47" cy="55" r="2" fill="#e8bd62"/>`;
      front=`<path d="M19 29 Q18 13 32 13 Q46 13 45 29 Q39 23 32 16 Q26 24 19 29Z" fill="${h}"/>`;
      break;
    case 'fade':
      front=`<path d="M19 29 L18 17 Q18 9 25 9 L41 9 Q46 10 46 17 L45 29 L42 20 Q31 18 22 21Z" fill="${h}"/>`;
      break;
    case 'curly':
      back=`<g fill="${h}"><circle cx="32" cy="20" r="16"/><circle cx="19" cy="24" r="9"/><circle cx="45" cy="24" r="9"/><circle cx="17" cy="35" r="8"/><circle cx="47" cy="35" r="8"/><circle cx="19" cy="45" r="7"/><circle cx="45" cy="45" r="7"/></g>`;
      front=`<path d="M19 28 Q17 12 33 12 Q47 13 45 28 Q40 25 38 19 Q29 25 19 28Z" fill="${h}"/>`;
      break;
    case 'bob':
      back=`<path d="M16 46 L16 27 Q16 10 32 10 Q48 10 48 27 L48 46 Q40 49 37 44 L26 44 Q22 49 16 46Z" fill="${h}"/>`;
      front=`<path d="M18 29 L18 23 Q20 12 32 12 Q45 12 46 25 L46 29 L42 22 L21 23Z" fill="${h}"/>`;
      break;
    case 'bun':
      back=`<circle cx="33" cy="10" r="7" fill="${h}"/>`;
      front=`<path d="M19 29 Q16 13 32 13 Q47 13 45 29 L41 20 Q30 23 23 21Z" fill="${h}"/>`;
      break;
    case 'waves':
      front=`<path d="M19 29 Q15 18 23 14 Q28 9 35 12 Q46 11 46 22 L45 29 L41 20 Q34 23 29 19 Q25 23 22 23Z" fill="${h}"/>`;
      break;
  }
  return `<svg class="portrait" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" fill="${a.bg}"/>${back}<path d="M10 64 Q12 48 25 46 L39 46 Q53 48 55 64Z" fill="${a.shirt}"/><path d="M27 39 H37 V48 Q32 53 27 48Z" fill="${a.shade}"/><circle cx="19" cy="32" r="3.5" fill="${a.skin}"/><circle cx="45" cy="32" r="3.5" fill="${a.skin}"/><path d="M19 27 Q19 15 32 15 Q45 15 45 27 L44 36 Q42 46 32 47 Q22 46 20 36Z" fill="${a.skin}"/>${front}${a.beard?`<path d="M21 35 Q24 40 28 40 Q32 38 36 40 Q41 39 44 35 Q44 47 32 48 Q21 47 21 35Z" fill="${h}" opacity=".9"/>`:''}<circle cx="26.5" cy="30" r="1.45" fill="#211712"/><circle cx="37.5" cy="30" r="1.45" fill="#211712"/><path d="M32 30 L30.5 35.5 L33 35.5" fill="none" stroke="${a.shade}" stroke-width="1.4" stroke-linecap="round"/><path d="M27 39 Q32 43 37 39" fill="none" stroke="${a.beard?'#e6c0a0':'#43271d'}" stroke-width="1.6" stroke-linecap="round"/>${a.glasses?'<g fill="none" stroke="#f1d99d" stroke-width="1.2"><rect x="22.5" y="27" width="8" height="6" rx="2"/><rect x="33.5" y="27" width="8" height="6" rx="2"/><path d="M30.5 30h3"/></g>':''}</svg>`;
}
