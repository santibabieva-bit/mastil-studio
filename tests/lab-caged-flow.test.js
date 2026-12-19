import test from 'node:test';
import assert from 'node:assert/strict';
import * as at from '../lab/vendor/alphatab/alphaTab.core.min.mjs';
import { buildFlow, flowTex, keys, materials, modes, routine, stringGroups, tuning } from '../lab/js/core/cagedFlow.js';

const intervals={triad:[0,4,7],pentatonicMajor:[0,2,4,7,9],major:[0,2,4,5,7,9,11]};
test('CAGED Flow · los seis slides del arpegio de Re y su resolución',()=>{
  const {events,route}=buildFlow();
  assert.deepEqual(route.map(p=>p.a+p.b),['CA','AG','GE','ED','ED','DC']);
  assert.deepEqual(events.filter(n=>n.slide).map(n=>[n.s+1,n.f]),[[2,3],[5,5],[3,7],[6,10],[1,10],[4,12]]);
  assert.ok(events.filter(n=>n.linked).every(n=>n.degree===3));
  assert.equal(events.at(-1).f,15);
  assert.equal(events.at(-1).s,1);
  assert.equal(routine.reduce((sum,[min])=>sum+min,0),20);
});

test('CAGED Flow · tesitura, digitación, grados y enlaces en ambos sentidos y doce tonos',()=>{
  for (const root of keys.keys()) for (const material in materials) for (const mode in modes)
    for (const down of [true,false]) for (const string of mode==='horizontal'?tuning.keys():[0]) {
      const {events,route}=buildFlow({root,material,mode,down,string});
      assert.equal(events.at(-1).beat%4,0);
      assert.equal(events.at(-1).degree,1);
      if(mode==='layers')assert.equal(route.length,20);
      if(mode==='diagonal'||mode==='return'||mode==='improv'||mode==='layers')
        assert.equal(new Set(events.filter(n=>n.slide).map(n=>n.s)).size,6);
      if(mode==='return')assert.equal(events.filter(n=>n.slide).length,12);
      for(const [i,n] of events.entries()) {
        if(mode==='horizontal')assert.equal(n.s,string);
        assert.equal(n.midi,tuning[n.s]+n.f);
        assert.ok(n.f>=1&&n.f<=19&&n.finger>=1&&n.finger<=4);
        if(n.passing) {
          assert.equal(n.material,'triad');
          assert.equal((n.midi-root)%12,9);
        } else assert.ok(intervals[n.material].includes((n.midi-root)%12));
        if(!n.slide && events[i+1] && n.f!==events[i+1].f)
          assert.notEqual(n.finger,events[i+1].finger);
        if(!n.slide)continue;
        const to=events[i+1];
        assert.equal(to.s,n.s);
        assert.notEqual(to.f,n.f);
        assert.ok(Math.abs(to.f-n.f)<=4);
        assert.equal(to.finger,n.finger);
        assert.ok(to.linked&&!to.pick);
      }
    }
});

test('Quinta a tónica: slide corto o tríada pura con púa, sin alterar los compases',()=>{
  for(const root of keys.keys()) for(const mode of ['links','horizontal'])
    for(const down of [true,false]) for(const pure of [true,false]) for(const strings of [1,2,3]) {
      const {events,route}=buildFlow({mode,root,down,pure,strings});
      for(const [i,n] of events.entries()){
        if(pure)assert.ok(intervals.triad.includes((n.midi-root)%12));
        if(n.shift)assert.ok(n.pick && pure && !n.slide);
        if(n.slide) {
          const to=events[i+1];
          assert.ok(Math.abs(to.f-n.f)<=4);
          if(n.passing||to.passing)assert.equal(Math.abs(to.f-n.f),2);
          assert.equal(n.finger,to.finger);
        }
      }
      assert.equal(events.at(-1).beat,route.length*4);
    }
});

test('CAGED Flow · alphaTab lee slides ligados, digitaciones, tempo y compases completos',()=>{
  for(const root of keys.keys()) for(const mode in modes) {
    const {events}=buildFlow({root,mode,material:'major'});
    const bytes=new TextEncoder().encode(flowTex(events,75,'CAGED Flow',root));
    const score=at.importer.ScoreLoader.loadScoreFromBytes(bytes,new at.Settings());
    assert.equal(score.tempo,75);
    assert.equal(score.masterBars.length,events.at(-1).beat/4+1);
    const notes=score.tracks[0].staves[0].bars.flatMap(b=>b.voices[0].beats.flatMap(x=>x.notes));
    assert.deepEqual(notes.map(n=>n.slideOutType),events.map(n=>n.slide?2:0));
    assert.deepEqual(notes.map(n=>n.fret),events.map(n=>n.f));
  }
});

test('Cada enlace pasa por las seis cuerdas, incluso al descender',()=>{
  for(const root of keys.keys()) for(const material in materials) for(const down of [true,false]){
    const {route}=buildFlow({mode:'links',root,material,down});
    assert.equal(route.length,30);
    for(let i=0;i<30;i+=6) {
      const row=route.slice(i,i+6);
      assert.equal(new Set(row.map(p=>p.a+p.b)).size,1);
      assert.deepEqual(row.map(p=>p.notes[3].s),[0,1,2,3,4,5]);
      for(const {notes} of row)assert.equal(notes[3].f>notes[4].f,down);
    }
  }
});

test('Horizontal completa las cinco conexiones en cada cuerda, pareja o trío',()=>{
  for(const strings of [1,2,3]) for(const down of [false,true])for(const material in materials){
    const all=buildFlow({mode:'horizontal',strings,down,material});
    assert.deepEqual([...new Set(all.route.map(p=>p.block))],stringGroups(strings,true).map(g=>g.join('-')));
    for(const set of stringGroups(strings)) {
      const {route,events}=buildFlow({mode:'horizontal',strings,group:set.join('-'),down,material});
      assert.equal(route.length,5);
      assert.ok(events.every(n=>set.includes(n.s)));
      for(const [i,p] of route.entries()){
        if(i)assert.equal(route[i-1].b,p.a);
        assert.deepEqual(p.notes.filter(n=>n.slide).map(n=>n.s),set);
        assert.equal(p.notes.reduce((beats,n)=>beats+4/(n.dur??8),0),4);
      }
    }
  }
});
