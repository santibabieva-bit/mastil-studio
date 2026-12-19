import { h } from './dom.js';
import { read,write } from './appearance.js';

const fields = {
  material:['Diapasón','Original','Ébano','Palisandro','Nogal','Arce tostado','Arce flameado','Carbono'],
  inlay:['Incrustaciones','Original','Nácar','Abulón','Marfil','Sin marcas'],
  frets:['Trastes','Original','Acero','Latón','Titanio'],
  marker:['Notas','Original','Cristal','Perla','Metal','Halo','Minimal','Holograma','Dedo'],
  light:['Iluminación','Original','Cálida','Fría','Contraluz'],
  camera:['Cámara','Original','Guitarrista','Profesor','Cenital','Macro','Cine','Seguimiento'],
  brightness:['Exposición',60,145,100], reflection:['Reflejos',0,180,100],
  bloom:['Resplandor',0,160,100], depth:['Desenfoque',0,150,100], size:['Tamaño de nota',70,125,100],
  vibration:['Vibración de cuerdas',true], voices:['Conducción de voces',true],
  anticipate:['Anticipar posición',true], intervals:['Colores por intervalo',false],
};
export function settings(values={}) {
  const result={};
  for (const [key,[,a,b,d]] of Object.entries(fields)) {
    const v=values?.[key];
    if(typeof a==='boolean') result[key]=typeof v==='boolean'?v:a;
    else if(typeof a==='number') result[key]=Number.isFinite(v)?Math.min(b,Math.max(a,v)):d;
    else result[key]=fields[key].slice(1).includes(v)?v:a;
  }
  return result;
}
function load(key) {
  try {return JSON.parse(read(key,'{}')) || {};} catch {return {};}
}
export function designPanel(overlay, onChange) {
  const options=settings(load('stage-design'));
  options.intervals=read('interval-colors')==='1';
  const panel=h('section',{class:'stage-design',hidden:true,'aria-label':'Personalizar 3D'});
  const toggle=h('button',{class:'stage-btn stage-btn--wide design-toggle',type:'button','aria-expanded':'false'},'Ajustes 3D');
  overlay.append(panel);
  const close=()=>{panel.hidden=true; toggle.setAttribute('aria-expanded','false');};
  toggle.onclick=()=>{panel.hidden=!panel.hidden; toggle.setAttribute('aria-expanded',String(!panel.hidden));};
  const looks=h('select',{'aria-label':'Aspecto 3D'});
  const controls={};
  const profiles=load('stage-profiles');
  const saved=h('select',{'aria-label':'Mis temas'});
  const title=h('input',{placeholder:'Nombre del tema',maxlength:32,'aria-label':'Nombre del tema'});
  const updateProfiles=()=>saved.replaceChildren(new Option('Mis temas…',''),...Object.keys(profiles).map(name=>new Option(name,name)));
  updateProfiles();
  function apply(name) {
    for(const [key,input] of Object.entries(controls)) {
      if(input.type==='checkbox') input.checked=options[key];
      else input.value=options[key];
    }
    write('stage-design',JSON.stringify(options));
    write('interval-colors',options.intervals?'1':'0');
    document.documentElement.toggleAttribute('data-intervals',options.intervals);
    onChange(name,options);
  }
  panel.append(h('div',{},h('strong',{},'Diseña tu mástil'),h('button',{type:'button',onClick:close},'Cerrar')),
    h('label',{},'Aspecto',looks));
  looks.onchange=()=>apply(looks.value);
  for (const [key,[caption,a,b]] of Object.entries(fields)) {
    const input=typeof a==='boolean'?h('input',{type:'checkbox',checked:options[key]}):
      typeof a==='number'?h('input',{type:'range',min:a,max:b,value:options[key]}):
      h('select',{},fields[key].slice(1).map(v=>new Option(v,v,false,v===options[key])));
    controls[key]=input;
    input.dataset.setting=key;
    input.oninput=()=>{
      options[key]=input.type==='checkbox'?input.checked:input.type==='range'?+input.value:input.value;
      apply();
    };
    panel.append(h('label',{},caption,input));
  }
  saved.onchange=()=>{
    if(!saved.value)return;
    const profile=profiles[saved.value];
    title.value=saved.value;
    Object.assign(options,settings(profile.options));
    apply(profile.look);
  };
  panel.append(h('small',{},'El desenfoque y el resplandor dependen de la calidad gráfica. En Baja se omite el posprocesado.'),saved,
    h('div',{},title,h('button',{type:'button',onClick:()=>{
      const name=title.value.trim();
      if(!name || name==='__proto__') return title.focus();
      profiles[name]={look:looks.value,options:{...options}};
      write('stage-profiles',JSON.stringify(profiles));
      updateProfiles(); saved.value=name;
    }},'Guardar')),
    h('button',{type:'button',onClick:()=>{Object.assign(options,settings());saved.value='';apply();}},'Restablecer ajustes'));
  return {toggle,options,close,panel,setLook(list,id){
    if(!looks.length) looks.append(...list.map(([value,name])=>new Option(name,value)));
    looks.value=id;
  }};
}
