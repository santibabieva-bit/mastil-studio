import { detectOnsets, gridDeviations } from './timing.js';
import { detectPitch, rms } from './pitch.js';
import { freqToMidi } from './music.js';

export function assessRun({samples,sampleRate},events,tuning,step) {
  const size=Math.round(Math.min(.052,step*.68)*sampleRate);
  const onsets=detectOnsets(samples,sampleRate,{minGapMs:step*550,sensitivity:1.55});
  const first=onsets.find(t=>t<Math.min(.2,step*.5))??0;
  const deviations=gridDeviations({onsets,t0:first,bpm:60/step,count:events.length});
  const wrong=[], levels=[];
  events.forEach(({s,f},i)=>{
    const start=Math.round((first+step*(i+.22))*sampleRate);
    const block=samples.subarray(start,start+size);
    const freq=detectPitch(block,sampleRate,{minFreq:65,maxFreq:1600,threshold:.006});
    if(!freq || Math.abs(freqToMidi(freq)-(tuning[s]+f))>.46) wrong.push(i+1);
    levels.push(rms(block));
  });
  const clean=levels.filter(v=>v>.006).length;
  if(clean<events.length*.5 || size/sampleRate<.032) return { valid:false, message:'Señal insuficiente o notas muy breves. Reduce el tempo y revisa la entrada.' };
  const expected=events.filter(e=>!['H','P','T'].includes(e.art)).length;
  const distinct=new Set(deviations.map(x=>x.index)).size;
  const reliable=distinct>=expected*.65;
  if (!reliable && events.every(e=>tuning[e.s]+e.f===tuning[events[0].s]+events[0].f)) {
    return {valid:false,message:'No se distinguen suficientes ataques para evaluar las repeticiones de una misma nota.'};
  }
  const error=reliable?deviations.reduce((n,x)=>n+Math.abs(x.dev),0)/deviations.length:0;
  const precision=1-wrong.length/events.length;
  const coverage=Math.min(1,distinct/Math.max(1,expected));
  const score=Math.max(0,Math.round(100*precision-(reliable?Math.min(25,error/step*.1)+25*(1-coverage):0)));
  const message=score+'/100 · '+(events.length-wrong.length)+'/'+events.length+' alturas · '+
    (reliable?'desvío medio de los ataques '+Math.round(error)+' ms':'pulso sin medir, pocos ataques distinguibles')+
    (wrong.length?' · revisa las notas '+wrong.join(', '):'');
  return {valid:true,reliable,score,wrong,message};
}
