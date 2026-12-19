import test from 'node:test';
import assert from 'node:assert/strict';
import { countAhead,indexBars,barNotes } from '../lab/js/ui/barWindow.js';
import { beatsToNeck } from '../lab/js/ui/tabneck.js';

const a={s:1,f:3},b={s:0,f:5},c={s:0,f:7};
test('Anticipación inicial de un compás, con cero y recuperación de la vista anterior',()=>{
  assert.equal(countAhead(''),'1');
  assert.equal(countAhead('9'),'1');
  assert.equal(countAhead('0'),'0');
  assert.equal(countAhead('all'),'all');
});
test('Las posiciones comunes se muestran una vez y gana el compás más cercano',()=>{
  const bars=indexBars([[a,b],[a],[b,c],[c]],[0,0,1,2]);
  assert.deepEqual(barNotes(bars,0,0,[a]).map(x=>x.n),[b]);
  assert.deepEqual(barNotes(bars,0,2,[a]).map(x=>[x.n,x.distance]),[[b,0],[c,1]]);
  assert.deepEqual(barNotes(bars,2,4).map(x=>x.n),[c]);
  assert.deepEqual(barNotes(bars,1,1,[],[true,true,false,true]).map(x=>x.n),[c]);
});
test('Un compás en silencio se cuenta sin traer notas del anterior',()=>{
  const bars=indexBars([[a],[],[b]],[0,1,2]);
  assert.deepEqual(barNotes(bars,0,1).map(x=>x.n),[a]);
  assert.deepEqual(barNotes(bars,1,0),[]);
  assert.equal(barNotes(bars,1,1)[0].distance,1);
});
test('Se usan las barras de alphaTab aunque varíe el número de pulsos',()=>{
  const staff={tuning:[64,59,55,50,45,40]};
  const beats=[0,0,0,1,2,2].map(index=>({voice:{bar:{staff,masterBar:{index}}},notes:[{string:6,fret:index}]}));
  const result=beatsToNeck({},beats);
  assert.deepEqual(result.bars,[0,0,0,1,2,2]);
  assert.deepEqual(barNotes(indexBars(result.beats,result.bars),1,0).map(x=>x.n),[{s:0,f:1}]);
});
import { tabBendAt } from '../lab/js/core/bends.js';

test('La tab conserva el bend, la meseta y el release en sus posiciones reales', () => {
  const bendPoints = [ [0,0], [15,4], [45,4], [60,0] ].map(([offset,value])=>({offset,value}));
  const staff = { tuning: [64,59,55,50,45,40] };
  const beat = { voice:{bar:{staff}}, notes:[{string:5,fret:12,bendPoints}] };
  const bend = beatsToNeck({}, [beat]).beats[0][0].tabBend;
  assert.equal(bend.label, '↑ 1 ↓');
  assert.deepEqual([0,.125,.25,.5,.75,.875,1,null].map(t=>tabBendAt(bend,t)), [0,1,2,2,2,1,0,2]);
  bendPoints.splice(0,3,{offset:0,value:1});
  assert.equal(beatsToNeck({}, [beat]).beats[0][0].tabBend.label,'pre ¼ ↓');
});
