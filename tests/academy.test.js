import test from 'node:test';
import assert from 'node:assert/strict';
import { challenge, lessons, scales, countPositions, tuning, cell } from '../lab/js/core/academy.js';
import { gestures, gesturePlan, evaluateGesture } from '../lab/js/core/expression.js';
import { planDay } from '../lab/js/core/triadmore.js';
import { analyzeBend, bendScore } from '../lab/js/core/bend.js';
import { buildDrill } from '../lab/js/core/drills.js';
import { updateSkill, reviewQueue, dailyPlan } from '../lab/js/core/learning.js';
import { assessRun } from '../lab/js/core/runAssessment.js';
import { midiToFreq } from '../lab/js/core/music.js';
import { curriculumStatus } from '../lab/js/core/curriculum.js';

const planFor = kind => gesturePlan({kind,amount:2,bpm:70,cycles:2,width:60,profile:'above'});
test('La sesión respeta la duración e intercala repasos pendientes',()=>{
  const history={one:{date:'2026-01-01',due:'2026-01-02',score:40,count:2,route:['bendlab',{kind:'pull'}],source:'Micrófono'}};
  for(const minutes of [12,18,25,30,45]){
    const blocks=dailyPlan(history,minutes,'2026-01-03');
    assert.equal(blocks.reduce((n,b)=>n+b.minutes,0),minutes);
    assert.equal(blocks[4].params.kind,'pull');
  }
});
test('Análisis de audio sintético · cruce, nota errónea y silencio',()=>{
  const events=buildDrill('escape',{tuning,variant:1}).events;
  const sampleRate=44100, step=.25, count=sampleRate*step;
  const samples=new Float32Array(events.length*count);
  const run=()=>assessRun({samples,sampleRate},events,tuning,step);
  assert.equal(run().valid,false);
  events.forEach(({s,f},i)=>{
    const freq=midiToFreq(tuning[s]+f);
    for(let k=0;k<count;k++)samples[i*count+k]=.5*Math.sin(2*Math.PI*k*freq/sampleRate)*Math.exp(-5*k/count);
  });
  assert.ok(run().score>=90);
  samples.fill(0,2*count,3*count);
  assert.deepEqual(run().wrong,[3]);
});
function simulate(plan, at=plan.at) {
  const track=Array.from({length:Math.ceil(plan.duration*50)},(_,i)=>({t:i/50,freq:440*2**(at(i/50)/1200),level:.2*(plan.phases.find(p=>p.end>i/50)?.weight??1)}));
  return evaluateGesture(plan,track,440);
}

test('Expresión · la referencia a 70 bpm pasa incluso con vibrato lento y pre-bend',()=>{
  for(const kind of Object.keys(gestures)){
    const a=simulate(planFor(kind));
    assert.ok(a.valid && a.score>=90,kind+' '+JSON.stringify(a.rows));
  }
  const plan=planFor('bend');
  assert.ok(simulate(plan,()=>200).score<70);
  assert.ok(simulate(planFor('combined'),()=>200).score<70);
  assert.equal(evaluateGesture(plan,[],440).valid,false);
  const targetFreq=440*2**(2/12);
  assert.equal(bendScore(analyzeBend(Array.from({length:60},(_,i)=>({freq:targetFreq,t:i/50})),{startFreq:440,targetFreq})),0);
});

test('El plan de 28 sesiones distribuye los 16 pares de calidad y cuerdas',()=>{
  const keys=Array.from({length:28},(_,d)=>planDay(d).params);
  assert.equal(new Set(keys.map(p=>p.set+p.quality)).size,16);
});
test('Economy repite ↓ hacia la primera y las pruebas de escape solo cambian la púa',()=>{
  const events=(id,variant)=>buildDrill(id,{tuning,variant}).events;
  assert.equal(events('economy',0).map(e=>e.pick).join(''),'DUD'.repeat(6));
  const up=events('escape',1), down=events('escape',2);
  assert.deepEqual(up.map(cell),down.map(cell));
  assert.ok(up.every((n,i)=>n.pick!==down[i].pick));
});
test('La ruta distingue pentatónica de otros registros',()=>{
  const done=key=>curriculumStatus({speed:{[key]:{best:95}}}).levels[0].competencies.find(c=>c.id==='l1-pent').done;
  assert.equal(done('sweep:1:4'),false);
  assert.equal(done('one-string:0:2'),true);
});
test('Retención por días, sin ascensos por repetir en una tarde ni por pistas',()=>{
  const a={score:100};
  const day='2026-01-02';
  let row=updateSkill(null,a,day);
  row=updateSkill(row,a,day);
  assert.equal(row.stage,1);
  assert.equal(reviewQueue({row},day).length,0);
  row=updateSkill(row,a,'2026-01-03');
  assert.equal(row.stage,2);
  row=updateSkill(row,{...a,aided:true},'2026-01-04');
  assert.equal(row.stage,1);
  assert.equal(row.due,'2026-01-04');
});
const base={root:9,scale:'pentatonicMinor',set:0,inv:0,quality:'maj',pos:0,string:1,degree:2,pattern:'straight',direction:'up',from:5,seed:1};
function verify(c){
  const q=challenge({...base,...c});
  assert.ok(q.notes.length && q.notes.every(n=>n.f>=q.low && n.f<=q.high && n.midi===tuning[n.s]+n.f), JSON.stringify(c));
  if(!q.ordered)assert.equal(new Set(q.notes.map(cell)).size,q.notes.length);
  return q;
}
test('Retos reproducibles y posiciones de todas las escalas',()=>{
  for (const topic of Object.values(lessons).flatMap(Object.keys)) verify({topic});
  for (const {id:scale} of scales)for(let root=0;root<12;root++)for(let pos=0;pos<countPositions(scale);pos++)
    for(const topic of ['sequence','bridge','layers','intruders','diagonal'])verify({topic,scale,root,pos});
});
test('576 tríadas y su construcción desde el bajo',()=>{
  for(let root=0;root<12;root++)for(let set=0;set<4;set++)for(let inv=0;inv<3;inv++)for(const quality of ['maj','m','dim','aug']){
    const c={root,set,inv,quality};
    assert.equal(verify({...c,topic:'inversion'}).notes.length,3);
    assert.equal(verify({...c,topic:'function'}).notes[0].midi%12,root);
  }
});
