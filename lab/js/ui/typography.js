import { h,select } from './dom.js';
import { read,write } from './appearance.js';

const key='typography-v1';
const fonts=['Inter','JetBrains Mono','Bahnschrift','Segoe UI','Verdana','Arial'];
export const profiles={
  Original:{head:'Inter',body:'Inter',title:'Inter',tab:'Arial',size:14,gap:13,weight:400,chord:12,notes:100},
  Estudio:{head:'Inter',body:'Inter',title:'Inter',tab:'Inter',size:16,gap:17,weight:700,chord:14,notes:100},
  Editorial:{head:'Inter',body:'Inter',title:'Inter',tab:'JetBrains Mono',size:16,gap:18,weight:700,chord:15,notes:105},
  Lectura:{head:'Bahnschrift',body:'Segoe UI',title:'Bahnschrift',tab:'Verdana',size:18,gap:21,weight:700,chord:16,notes:115},
};
const limits={size:[12,26],gap:[13,34],chord:[10,24],notes:[80,130]};
export function normalizeType(input) {
  const name=Object.hasOwn(profiles,input?.profile)?input.profile:'Editorial';
  const p={profile:name,...profiles[name]};
  for(const k of ['body','head','title','tab']) if(fonts.includes(input?.[k]))p[k]=input[k];
  for(const [k,[min,max]] of Object.entries(limits)) {
    if(Number.isFinite(input?.[k])) p[k]=Math.max(min,Math.min(max,Math.round(input[k])));
  }
  if([400,600,700].includes(input?.weight))p.weight=input.weight;
  p.gap=Math.max(p.gap,p.size-1);
  return p;
}
export function typography() {
  try {return normalizeType(JSON.parse(read(key,'null')));} catch {return normalizeType();}
}
const fallback={Bahnschrift:'Inter','Segoe UI':'Inter',Verdana:'Arial'};
function family(name) {return [name,fallback[name],'sans-serif'].filter(Boolean);}
function css(name) {return family(name).map(s=>s==='sans-serif'?s:'"'+s+'"').join(',');}
function isOriginal(p) {
  return Object.entries(profiles.Original).every(([k,v])=>p[k]===v);
}
export function applyType() {
  const p=typography();
  const root=document.documentElement;
  root.dataset.typography=p.profile;
  root.style.setProperty('--font-sans',css(p.body));
  root.style.setProperty('--font-display',css(p.head));
  root.style.setProperty('--tab-family',css(p.tab));
  root.style.setProperty('--note-size',p.notes/100);
  root.style.setProperty('--chord-size',p.chord/12);
}

// El motor de alphaTab usa solo Regular/Bold. Las familias seminegritas
// apuntan a la variante 600 de las fuentes variables incluidas.
function tabFamily(p) {
  if(p.weight!==600)return p.tab;
  return ['Inter','JetBrains Mono'].includes(p.tab)?p.tab+' Semi':p.tab;
}
export function scoreFonts(at,resources,p) {
  const base=new at.Settings().display.resources;
  const fresh=new Map();
  for(const [id,f] of base.elementFonts) fresh.set(id,f.withSize(f.size));
  resources.elementFonts=fresh;
  resources.tablatureFont=base.tablatureFont;
  resources.engravingSettings.tabLineSpacing=base.engravingSettings.tabLineSpacing;
  // alphaTab también usa fuentes propias en créditos, efectos y digitaciones.
  for(const font of [...fresh.values(),resources.fingeringFont,resources.inlineFingeringFont,resources.effectFont]) {
    font.families=family(p.body);
  }
  if(isOriginal(p))return;
  function set(font,name,size,bold=false) {
    if(!font)return;
    font.families=family(name);
    font.size=size;
    font.weight=bold?at.model.FontWeight.Bold:at.model.FontWeight.Regular;
  }
  const element=name=>fresh.get(at.NotationElement[name]);
  set(resources.titleFont,p.title,30,true);
  set(resources.subTitleFont,p.body,17);
  set(resources.barNumberFont,p.body,13,true);
  set(element('GuitarTuning'),p.body,13);
  set(element('EffectChordNames'),p.head,p.chord,true);
  set(element('ChordDiagrams'),p.head,p.chord,true);
  set(element('EffectFingering'),p.tab,Math.max(11,p.size-3),true);
  const tab=tabFamily(p);
  set(resources.tablatureFont,tab,p.size,p.weight===700 || (p.weight===600 && tab===p.tab));
  resources.engravingSettings.tabLineSpacing=p.gap;
}
export async function prepareFonts(p) {
  const load=(name,weight)=>document.fonts.load(weight+' 18px '+css(name));
  await Promise.allSettled([load(p.head,700),load(p.title,700),load(p.body,400),load(tabFamily(p),p.weight===700?700:400)]);
}
export function initTypography() {
  applyType();
  window.addEventListener('storage',e=>{if(e.key==='lab:'+key)applyType();});
}
export function typeButton() {
  const trigger=h('button',{class:'btn btn-outline btn-sm type-btn',type:'button',title:'Tipografía','aria-label':'Tipografía'},'Aa');
  const dialog=h('dialog',{class:'type-dialog','aria-label':'Tipografía'});
  document.body.append(dialog);
  trigger.onclick=()=>{
    let p=typography();
    const sample=h('div',{class:'type-sample'});
    const form=h('div',{class:'type-fields'});
    const tabs=h('div',{class:'type-profiles'});
    const fields={};
    function update(){
      p=normalizeType(p);
      for(const [k,field] of Object.entries(fields)){
        field.value=k==='density'?({'14-15':'1','16-18':'2','20-24':'3'}[p.size+'-'+p.gap]??''):p[k];
        if(field.type==='range'){
          field.nextSibling.textContent=p[k]+(k==='notes'?' %':' px');
          field.style.setProperty('--range-fill',100*(p[k]-field.min)/(field.max-field.min)+'%');
        }
      }
      for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.textContent===p.profile));
      sample.replaceChildren(
        h('strong',{style:'font:700 22px '+css(p.head)},'Tríadas en movimiento'),
        h('span',{style:'font:15px '+css(p.body)},'Sigue la tónica de cada acorde.'),
        h('div',{class:'type-example'},h('b',{style:'font:700 '+p.chord+'px '+css(p.head)},'Cmaj7'),
          h('span',{style:'font:700 19px '+css(p.title)},'Inversiones en horizontal'),
          h('b',{style:'font:700 '+(14*p.notes/100)+'px '+css(p.body)},'Do')),
        h('div',{class:'type-frets',style:'--gap:'+p.gap+'px;font:'+p.weight+' '+p.size+'px/'+p.gap+'px '+css(p.tab)},
          ['3','8','12','15','5','8','13','17','5','9','12','17'].map(n=>h('span',{},n))));
    }
    function add(k,label,input){
      fields[k]=input;
      form.append(h('label',{},label,input,input.type==='range'?h('output'):null));
    }
    for(const name of Object.keys(profiles))tabs.append(h('button',{type:'button',onClick:()=>{p=normalizeType({profile:name});update();}},name));
    for(const [k,label] of Object.entries({head:'Títulos',body:'Interfaz',title:'Título de alphaTab',tab:'Números de tablatura'})){
      add(k,label,select(fonts,p[k],v=>{p[k]=v;update();}));
    }
    add('weight','Grosor de los trastes',select(['Normal','Seminegrita','Negrita'].map((label,i)=>({label,value:[400,600,700][i]})),p.weight,v=>{p.weight=+v;update();}));
    add('density','Perfil de lectura',select([{value:'',label:'Personalizado'},...['Compacto','Estándar','Ampliado'].map((label,i)=>({label,value:i+1}))],'',v=>{
      if(!v)return;
      [p.size,p.gap]=[[14,15],[16,18],[20,24]][+v-1];update();
    }));
    for(const [k,label] of Object.entries({size:'Tamaño de trastes',gap:'Separación de cuerdas',chord:'Acordes',notes:'Notas del mástil'})){
      const [min,max]=limits[k];
      add(k,label,h('input',{type:'range',min,max,onInput:e=>{p[k]=+e.target.value;update();}}));
    }
    dialog.replaceChildren(h('h2',{},'Tipografía'),tabs,sample,form,
      h('p',{class:'hint'},'Los perfiles son puntos de partida. La separación se ajusta si los números no caben. La seminegrita usa negrita en fuentes del sistema.'),
      h('div',{class:'row'},h('button',{class:'btn btn-outline',onClick:()=>dialog.close()},'Cancelar'),
        h('button',{class:'btn btn-accent',onClick:()=>{
          write(key,JSON.stringify(p));applyType();dialog.close();
          document.dispatchEvent(new Event('typography-change'));
        }},'Aplicar')));
    update();dialog.showModal();
  };
  return trigger;
}
