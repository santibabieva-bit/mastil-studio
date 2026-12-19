import { h,select } from './dom.js';
import { read,write } from './appearance.js';

export function countAhead(v) {
  return ['0','1','2','3','4','all'].includes(String(v)) ? String(v) : '1';
}

// Indexar una sola vez. Un compás de silencio también cuenta en la distancia.
export function indexBars(beats,bars) {
  const groups=new Map();
  beats.forEach((notes,i)=>{
    const bar=bars[i];
    if(!groups.has(bar)) groups.set(bar,[]);
    const rows=groups.get(bar);
    for(const n of notes) rows.push({n,i});
  });
  return groups;
}

export function barNotes(groups,bar,ahead,active=[],mask=null) {
  const key=n=>n.s+'-'+n.f;
  const seen=new Set(active.map(key));
  const result=[];
  for(let distance=0;distance<=ahead;distance++) {
    for(const {n,i} of groups.get(bar+distance)??[]) {
      if(mask?.[i]===false || seen.has(key(n))) continue;
      seen.add(key(n));
      result.push({n,i,distance});
    }
  }
  return result;
}

export function drawWindow(board,groups,bar,count,active,label,mask) {
  const dots=barNotes(groups,bar,count,active,mask).map(({n,i,distance})=>({
    key:'bar-'+n.s+'-'+n.f, s:n.s, f:n.f, label:label(n,i),
    fill:distance?'#96a5b8':'#2b2a26', text:'#fff', stroke:'#fffdf8',
    alpha:[.87,.39,.29,.21,.15][distance], scale:distance ? .78 : .93,
    instant:true, distance,
  }));
  board.dots(dots,'preview');
}

export function barSelector(redraw) {
  const input=select([
    {value:'0',label:'Solo el actual'},
    ...[1,2,3,4].map(n=>({value:String(n),label:n===1?'1 compás':n+' compases'})),
    {value:'all',label:'Vista anterior'},
  ],countAhead(read('neck-ahead','1')),value=>{
    write('neck-ahead',value);
    redraw();
  },{'aria-label':'Compases por anticipado'});
  const el=h('label',{class:'bar-ahead no-print'},'Anticipar',input);
  return {el,get value(){return input.value;}};
}
