export const palettes = {
  Obsidian:['#10101b','#1c1c30','#bb9aff','#619dff','mocha','holographic'],
  Midnight:['#081726','#10283c','#53e4d7','#408dff','slate','tron'],
  Emerald:['#081a17','#102d26','#60e6ac','#efbd60','boreal','aurora'],
  Sunset:['#21142b','#38203e','#ffac76','#fb6aa4','synth','synth'],
  Bourbon:['#1e1510','#30211a','#ffbd70','#de8054','wood','amber'],
  Nordic:['#edf4fa','#ffffff','#125eac','#0a7d88','glass','flat'],
  Rosewood:['#200f15','#391d23','#f4be78','#ef6881','wood','rosewood'],
  Carbon:['#101114','#202227','#ff737a','#ccd5e2','night','pearls'],
  Neon:['#06091b','#101630','#40f6ff','#ff42d7','neon','neon'],
};
export const roleColors=['#ffcf54','#62e6ef','#ff9156','#c9a1ff','#6eaaff','#53e5a1','#ff85c6'];
export const degreeIndex=[0,1,1,2,2,3,3,4,5,5,6,6];
export const read=(key,fallback='')=>{try{return localStorage.getItem('lab:'+key)??fallback;}catch{return fallback;}};
export const write=(key,value)=>{try{localStorage.setItem('lab:'+key,value);}catch{}};
export function applyPalette(root) {
  const name=read('palette');
  const palette=palettes[name];
  const roles=read('interval-colors')==='1';
  root.toggleAttribute('data-intervals',roles);
  root.dataset.palette=palette?name:'';
  const [bg,panel,accent,alt]=palette||[];
  const custom=read('accent-'+name);
  const props={base:bg,card:panel,accent:/^#[0-9a-f]{6}$/i.test(custom)?custom:accent,alt};
  for(const [key,value] of Object.entries(props)) {
    if(palette) root.style.setProperty('--studio-'+key,value);
    else root.style.removeProperty('--studio-'+key);
  }
  if(palette) {
    const [r,g,b]=props.accent.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    root.style.setProperty('--studio-on',.2126*r+.7152*g+.0722*b>.18?'#070a12':'#fff');
  }
}
