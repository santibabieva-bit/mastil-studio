import { tabBend, tabBendAt } from '../core/bends.js';

export const palette = ['#c485ff','#55acff','#41e79a','#ffdf38','#ffa328','#ff5757','#ee79bb','#6fd7ed'];
const names = 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');
const ink = '#10141b';
const clamp = (x,lo,hi) => Math.max(lo,Math.min(x,hi));

/** Espacio horizontal proporcional a la duración, con un mínimo para leer acordes rápidos. */
export function visualBeats(beats, bars, strings) {
  const groups = new Map();
  for (const beat of beats) {
    const key = beat.voice.bar.masterBar.index + 1;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(beat);
  }
  let x = 0;
  return bars.flatMap((bar,i) => (groups.get(bar.number) ?? []).map((beat,j) => {
    const width = clamp(beat.playbackDuration / 9, 47, 190);
    const item = { x, width, beat, bar:i, first:j===0, tick:bar.start + beat.playbackStart,
      notes:beat.notes.filter(n=>n.string>0 && n.string<=strings).map(n=>({
        s:strings-n.string, f:n.fret, dead:n.isDead, slide:n.slideTarget?.fret,
        vibrato:n.vibrato, hammer:n.hammerPullDestination?.fret, bend:tabBend(n).tabBend,
      })) };
    x += width;
    return item;
  }));
}

export function playerCanvas(canvas, seek) {
  const c = canvas.getContext('2d');
  let events = [], tuning = [], bars = [], index = 0, count = 8, start = 0;
  let w, h, top, cursor, scroll, previous, frame, lastTime;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const line = (x,y,u,v,color,size=1) => {
    c.beginPath(); c.moveTo(x,y); c.lineTo(u,v);
    c.strokeStyle=color; c.lineWidth=size; c.stroke();
  };
  function text(value,x,y,color,size=15) {
    c.font='700 '+size+'px Inter, sans-serif';
    c.textAlign='center'; c.textBaseline='middle';
    c.fillStyle=color; c.fillText(value,x,y);
  }
  function drawTab(event, progress) {
    c.fillStyle=ink; c.fillRect(0,0,w,top);
    const step = (top-48)/Math.max(1,tuning.length-1);
    cursor = w*.29;
    scroll = event.x + (reduced ? 0 : progress*event.width) - cursor;
    for (let s=0;s<tuning.length;s++) {
      const y=32+s*step;
      line(0,y,w,y,palette[s%8]+'55');
    }
    let from=index;
    while(from && events[from].x>scroll-80) from--;
    for(let i=from;i<events.length && events[i].x<scroll+w+45;i++) {
      const item=events[i], x=item.x-scroll;
      if(item.first) {
        line(x-21,22,x-21,top-9,'#667180');
        text(bars[item.bar].number,x-10,12,'#b3af9f',12);
      }
      if(i===index) {
        c.fillStyle='#ffb52922'; c.fillRect(x-18,22,36,top-25);
        line(x-18,22,x-18,top-3,'#ffb529',2);
      }
      for(const n of item.notes) {
        const y=32+n.s*step, color=palette[n.s%8];
        c.fillStyle=ink; c.fillRect(x-14,y-step*.45,28,step*.9);
        text(n.dead?'×':n.f,x,y,i===index?'#fff':color,Math.min(step*.86,23));
        const fx=n.bend?.label || (n.slide!=null ? (n.slide>n.f?'╱':'╲') :
          n.hammer!=null ? (n.hammer>n.f?'h':'p') : n.vibrato?'∿':'');
        if(fx) text(fx,x+21,y-8,color,12);
      }
    }
  }
  function drawNeck(event, progress, dt) {
    const height=h-top, slope=Math.min(.105,height*.24/w);
    const gap=height*.55/Math.max(1,tuning.length-1), unit=(w-44)/count;
    const active=event.notes.filter(n=>!n.dead && n.f>=0);
    const frets=active.map(n=>n.f).filter(Boolean);
    let goal=start;
    if(frets.length) {
      const lo=Math.min(...frets), hi=Math.max(...frets);
      if(lo<start+.6 || hi>start+count-1 || previous==null)
        goal=Math.max(0,Math.floor((lo+hi-count)/2));
    }
    if(goal!==start) start=goal;
    previous=previous==null || reduced ? start : previous+(start-previous)*(1-Math.exp(-dt/65));
    const X=(f,s)=>(f-previous+.5)*unit+26+(0.5-s/Math.max(1,tuning.length-1))*unit*.24;
    const Y=(x,s)=>top+height*.48+(x-w/2)*slope+(s-(tuning.length-1)/2)*gap;
    const bottom=tuning.length-.5;
    c.save(); c.beginPath(); c.rect(0,top,w,height); c.clip();
    const bg=c.createLinearGradient(0,top,0,h);
    bg.addColorStop(0,'#090d15'); bg.addColorStop(.55,'#1b1b20'); bg.addColorStop(1,'#080b11');
    c.fillStyle=bg; c.fillRect(0,top,w,height);
    for(const s of [-.5,bottom]) line(0,Y(0,s),w,Y(w,s),'#d7c9aa',s<0?5:12);
    for(let f=Math.max(0,Math.floor(previous)-1);f<=previous+count+1;f++) {
      const a=X(f-.5,-.5),b=X(f-.5,bottom);
      line(a,Y(a,-.5),b,Y(b,bottom),'#746046',5);
      line(a,Y(a,-.5),b,Y(b,bottom),'#e7d3a8',1.6);
      const x=X(f,bottom);
      text(f,x,Y(x,bottom)+20,frets.includes(f)?'#fff':'#999797',14);
      if(f && [0,3,5,7,9].includes(f%12))
        for(const p of f%12===0?[.25,.75]:[.5]) {
          const s=p*(tuning.length-1);
          text('◆',X(f,s),Y(X(f,s),s),'#ffffff26',Math.min(unit*.5,48));
        }
    }
    tuning.forEach((pitch,s)=>{
      const color=palette[s%8], n=active.find(n=>n.s===s);
      let x=X(n?.f || previous,s), y=Y(x,s);
      if(n && !reduced) {
        if(n.slide!=null) x+=(X(n.slide,s)-x)*clamp((progress-.45)*2,0,1);
        const lift = n.bend ? tabBendAt(n.bend,progress)*.38 : n.vibrato ? .09*Math.sin(progress*30) : 0;
        y=Y(x,s)+(s<tuning.length/2?1:-1)*gap*lift;
      }
      c.shadowColor=color; c.shadowBlur=n?12:0;
      line(0,Y(0,s),x,y,n?color:color+'ab',n?3:1+s*.27);
      line(x,y,w,Y(w,s),n?color:color+'ab',n?3:1+s*.27);
      if(n) {
        const width=Math.min(unit*.81,106), size=Math.min(gap*.85,36);
        const glow=c.createLinearGradient(x,y,x,y-gap*2.7);
        glow.addColorStop(0,color+'a0'); glow.addColorStop(1,color+'00');
        c.fillStyle=glow; c.fillRect(x-width/2,y-gap*2.7,width,gap*2.7);
        c.fillStyle=color; c.fillRect(x-width/2,y-size/2,width,size);
        c.shadowBlur=0; c.strokeStyle='#fff'; c.lineWidth=1.5;
        c.strokeRect(x-width/2,y-size/2,width,size);
        text(n.f,x,y,'#090e14',Math.min(size*.82,23));
      }
      c.shadowBlur=0;
      text(names[pitch%12],14,Y(14,s),color,Math.min(16,gap*.72));
    });
    c.restore();
  }
  function paint(progress=0) {
    const time=performance.now(), dt=time-(lastTime??time);
    lastTime=time;
    w=canvas.clientWidth; h=canvas.clientHeight;
    if(!w || !h) return;
    const scale=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)) {
      canvas.width=Math.round(w*scale); canvas.height=Math.round(h*scale);
    }
    c.setTransform(scale,0,0,scale,0,0);
    top=Math.round(h*.34);
    const event=events[index];
    if(!event || !tuning.length) {
      c.clearRect(0,0,w,h);
      text('Selecciona una pista con tablatura',w/2,h/2,'#efe5cf');
      return;
    }
    drawTab(event,progress);
    drawNeck(event,progress,dt);
  }
  canvas.onclick=e=>{
    if(e.offsetY>top || !events.length) return;
    const x=e.offsetX+scroll;
    const target=events.reduce((a,b)=>Math.abs(a.x-x)<Math.abs(b.x-x)?a:b);
    seek(target.tick);
    index=events.indexOf(target);
    paint();
  };
  return {
    load(beats,sequence,tick) {
      bars=sequence; tuning=beats[0]?.voice.bar.staff.tuning ?? [];
      events=visualBeats(beats,bars,tuning.length);
      index=Math.max(0,events.findLastIndex(e=>e.tick<=tick)); previous=null; start=0;
      paint();
      return events;
    },
    jump(bar) {
      index=Math.max(0,events.findIndex(e=>e.bar===bar));
      previous=null;
      paint();
    },
    follow(beat,bar) {
      const next=events[index+1];
      if(next?.beat===beat && next.bar===bar) index++;
      else index=Math.max(0,events.findIndex(e=>e.beat===beat && e.bar===bar));
      paint();
    },
    run(api) {
      cancelAnimationFrame(frame);
      function tick() {
        const event=events[index];
        if(event && api) paint(clamp((api.tickPosition-event.tick)/Math.max(1,event.beat.playbackDuration),0,1));
        frame=requestAnimationFrame(tick);
      }
      tick();
    },
    stop() { cancelAnimationFrame(frame); },
    paint, zoom(n) { count=n; previous=null; paint(); },
  };
}
