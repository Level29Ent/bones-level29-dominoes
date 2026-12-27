// Apply cached, pre-rendered bone faces without changing the game's controls.
export function applyBoneArt(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('.domino[data-face]').forEach(el=>{
    const [a,b]=(el.dataset.face??'0,0').split(',').map(Number);
    const horizontal=el.classList.contains('horizontal');
    const k=(el.classList.contains('spinner')?49:0)+a*7+b;
    const cols=horizontal?7:10,rows=horizontal?14:10;
    const x=(k%cols)/(cols-1)*100;
    const y=Math.floor(k/cols)/(rows-1)*100;
    el.style.setProperty('--bone-position',x.toFixed(4)+'% '+y.toFixed(4)+'%');
    el.classList.add('rendered-bone');
  });
}
