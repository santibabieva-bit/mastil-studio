import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceBars } from '../lab/js/tools/coursePlayer.js';
import { visualBeats } from '../lab/js/ui/playerCanvas.js';

const bar = (index,start) => ({masterBar:{index},start,end:start+960});
const timeline = [bar(0,0),bar(1,960),bar(0,1920)];
const beats = timeline.slice(0,2).map((bar,i)=>({
  voice:{bar}, playbackStart:0, playbackDuration:960,
  notes:i ? [] : [{string:6,fret:0},{string:1,fret:5,slideTarget:{fret:7}}],
}));

test('Mástil Player conserva las repeticiones y los silencios del transporte',()=>{
  const bars=practiceBars(beats,timeline);
  assert.deepEqual(bars.map(b=>b.density),[2,0,2]);
  const events=visualBeats(beats,bars,6);
  assert.deepEqual(events.map(e=>e.tick),[0,960,1920]);
  assert.equal(events[2].beat,beats[0]);
  assert.equal(events[1].notes.length,0);
  assert.equal(events[0].notes[0].s,0);
  assert.equal(events[0].notes[0].f,0);
  assert.equal(events[2].notes[1].slide,7);
});

test('Mástil Player separa notas rápidas y conserva la curva de bend',()=>{
  const rapid={...beats[0],playbackDuration:60,notes:[{string:2,fret:4,
    bendPoints:[{offset:0,value:0},{offset:60,value:4}]}]};
  const group=[rapid,{...rapid,playbackStart:60}];
  const [a,b]=visualBeats(group,practiceBars(group,timeline),6);
  assert.equal(a.notes[0].bend.peak,2);
  assert.ok(b.x-a.x>30);
  assert.equal(b.tick,60);
});
