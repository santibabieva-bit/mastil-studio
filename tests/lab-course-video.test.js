import test from 'node:test';
import assert from 'node:assert/strict';
import { recordingEvents } from '../lab/js/core/courseTiming.js';

const timeline = {
  duration:4000,
  bars:[{bar:0,t:0,end:2000},{bar:1,t:2000,end:4000}],
  events:[0,1,2,3].map(beat=>({beat,t:beat*1000,end:beat*1000+1000,pass:1})),
};
test('vídeo del curso: introducción, repetición y marca final',()=>{
  const events=recordingEvents(timeline,[[0,10,0],[4,12,1],[0,14,0],[8,17,2]]);
  assert.deepEqual(events.map(e=>e.beat),[0,1,2,3,0,1,2,3]);
  assert.deepEqual(events.map(e=>e.t),[10,11,12,13,14,14.75,15.5,16.25]);
  assert.equal(events.at(-1).end,17);
});
test('vídeo del curso: no interpolar durante una explicación ni inventar marcas',()=>{
  assert.deepEqual(recordingEvents(timeline,[]),[]);
  const events=recordingEvents(timeline,[[0,0,0],[4,30,1]]);
  assert.deepEqual(events.map(e=>e.t),[0,1,30,31]);
});

test('Pickup muestra la notación sobre la tab y conserva cualquier pentagrama con notas', async () => {
  const { preparePickupScore } = await import('../lab/js/core/courseTiming.js');
  const at = {model:{Clef:{G2:4}}};
  for (const kind of ['solo-tab','vacío','con-notas']) {
    const tab = {showTablature:true,bars:[{}]};
    const staves = [tab];
    if (kind!=='solo-tab') staves.push({bars:[{voices:[{beats:[{notes:kind==='vacío'?[]:[{}]}]}]}]});
    const score = {tracks:[{staves}]};
    preparePickupScore(score,at);
    assert.equal(staves.length,kind==='con-notas'?2:1);
    if (kind==='con-notas') continue;
    assert.equal(tab.showStandardNotation,true);
    assert.equal(tab.showTablature,true);
    assert.equal(tab.displayTranspositionPitch,-12);
    assert.equal(tab.bars[0].clef,4);
  }
});
