import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRun, positions, link, mazeMove, pairs, materials, lessons } from '../lab/js/core/connections.js';
import { cell, collectionOf, tuning } from '../lab/js/core/academy.js';

const defaults={root:9,scale:'pentatonicMinor',pair:'ED',length:2,reverse:0,lesson:'bridge',string:5,
  seed:0,degree:3,art:'pick',bars:2};

test('La menor E–D conserva seis puntos y cruza en el octavo traste',()=>{
  const {events,edges}=buildRun({...defaults,art:'slide'});
  assert.deepEqual(events.map(n=>n.f),[5,8,10,8,5]);
  assert.deepEqual(events.map(n=>n.art),[null,null,'S','S',null]);
  assert.equal(events[1].finger,events[2].finger);
  assert.deepEqual(edges[0].shared.map(cell),['5/8','4/7','3/7','2/7','1/8','0/8']);
  assert.deepEqual(buildRun({...defaults,reverse:1}).events.map(n=>n.f),[10,8,5,8,10]);
});

test('Cada enlace cabe en la guitarra y conserva sus puntos al invertirlo',()=>{
  for(const {id} of materials) for(let root=0;root<12;root++) for(const pair of pairs) {
    const [a,b]=positions(root,id,pair);
    assert.deepEqual(positions(root,id,pair,2,true),[b,a]);
    const edge=link(a,b);
    assert.ok(edge.origin.length&&edge.shared.length&&edge.target.length);
    assert.ok(edge.all.every(n=>n.f>=0&&n.f<=24&&tuning[n.s]+n.f===n.midi));
    if(id.startsWith('pentatonic')) {
      assert.equal(new Set(edge.shared.map(n=>n.s)).size,6);
      assert.equal(edge.all.length,18);
    }
  }
});

test('Las escalas tienen todos los grados entre los extremos de cada forma',()=>{
  for(const {id} of materials.slice(0,-5)) for(const pair of pairs) {
    const pcs=collectionOf(9,id).notes.map(n=>n.pc);
    const [a]=positions(9,id,pair);
    const midis=a.notes.map(n=>n.midi);
    for(let i=midis[0];i<=midis.at(-1);i++) assert.equal(midis.includes(i),pcs.includes(i%12),id+pair+i);
  }
});

test('Las cadenas respetan el sentido y la frase conserva la altura con cambio de cuerda',()=>{
  for(const reverse of [0,1]) for(const pair of pairs) {
    const run=buildRun({...defaults,pair,reverse,length:5,lesson:'phrase'});
    assert.equal(run.events.length,40);
    assert.equal(run.zones.slice(0,2).map(z=>z.id).join(''),reverse?[...pair].reverse().join(''):pair);
    for(let i=0;i<40;i+=10) {
      const first=run.events.slice(i,i+5), second=run.events.slice(i+5,i+10);
      assert.deepEqual(first.map(n=>n.midi),second.map(n=>n.midi));
      assert.notEqual(first[0].s,second[0].s);
    }
  }
});

test('Los ejercicios parten de notas válidas y el laberinto exige un punto común',()=>{
  for(const lesson of Object.keys(lessons)) {
    const {events,edges}=buildRun({...defaults,lesson});
    assert.ok(events.length>0,lesson);
    assert.ok(events.every(n=>edges[n.edge].all.some(x=>cell(n)===cell(x))));
  }
  const {events:[a,b,c],edges:[edge]}=buildRun({...defaults,lesson:'maze'});
  assert.ok(!mazeMove(edge,[a],c,c,false));
  assert.ok(mazeMove(edge,[a],b,c,false));
  assert.ok(!mazeMove(edge,[a,b],a,c,false));
  assert.ok(mazeMove(edge,[a,b],c,c,false));
});

test('Puentes continuos en cinco formas y cambios de acorde a tiempo',()=>{
  for(const reverse of [0,1]) for(const pair of pairs) for(let string=0;string<6;string++) {
    const {events}=buildRun({...defaults,reverse,pair,string,length:5});
    assert.equal(events.length,6);
    assert.ok(events.every((n,i)=>n.s===string && (!i || (n.f-events[i-1].f)*(reverse?-1:1)>0)));
  }
  for(const bars of [1,2,4]) {
    const {events}=buildRun({...defaults,lesson:'improv',bars});
    assert.equal(events.length,bars*8);
    assert.ok(events.every((n,i)=>n.zone===(i<bars*4?'E':'D') && !!n.pad===(i%4===0)));
  }
});

