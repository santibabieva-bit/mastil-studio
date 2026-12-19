// Proyectar después del render mantiene las cifras nítidas incluso con desenfoque.
export function voiceOverlay(svg,host,camera,THREE,sag) {
  const canvas=document.createElement('canvas');
  canvas.className='voice-overlay';
  const ctx=canvas.getContext('2d');
  host.append(canvas);
  let frame=null;
  const receive=e=>{frame={...e.detail,time:performance.now()};};
  svg.addEventListener('voice-paths',receive);
  const point=new THREE.Vector3();
  function project(p) {
    point.set(p.x,sag(p.y)+16,p.y).project(camera);
    return [(1+point.x)*canvas.clientWidth/2,(1-point.y)*canvas.clientHeight/2];
  }
  let hadBends = false;
  function draw(enabled) {
    const bends = svg.querySelectorAll('[data-bend-tag]');
    if (!frame && !hadBends && !bends.length) return;
    hadBends = !!bends.length;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const ratio=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)) {
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.globalAlpha = 1;
    for (const tag of bends) {
      const [x,y] = project({ x: +tag.dataset.x, y: +tag.dataset.y });
      const label = tag.textContent;
      ctx.font = 'bold 15px system-ui';
      ctx.textAlign = 'center';
      const radius = ctx.measureText(label).width / 2 + 9;
      const cx = Math.max(radius, Math.min(w - radius, x));
      const cy = y < 50 ? y + 36 : y - 36;
      ctx.fillStyle = '#101729';
      ctx.beginPath();
      ctx.roundRect(cx - radius, cy - 13, radius * 2, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(label, cx, cy + 5);
    }
    if (!frame) return;
    const age=performance.now()-frame.time;
    if(!enabled || age>1400){frame=null;return;}
    ctx.globalAlpha=Math.min(1,(1400-age)/320);
    ctx.lineWidth=2;
    ctx.strokeStyle='#ffcf54';
    for(const p of frame.fixed){
      ctx.beginPath();ctx.arc(...project(p),21,0,Math.PI*2);ctx.stroke();
    }
    for(const {a,b,semis} of frame.paths) {
      const [x,y]=project(a),[u,v]=project(b);
      const color=semis<0?'#ff9aca':'#6bffe0';
      const length=Math.hypot(u-x,v-y)||1;
      const ex=u-17*(u-x)/length,ey=v-17*(v-y)/length;
      const mx=(x+u)/2,my=(y+v)/2-24;
      ctx.strokeStyle=ctx.fillStyle=color;
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(mx,my,ex,ey);ctx.stroke();
      ctx.save();ctx.translate(ex,ey);ctx.rotate(Math.atan2(ey-my,ex-mx));
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-9,-5);ctx.lineTo(-9,5);ctx.fill();ctx.restore();
      ctx.font='bold 14px Inter, sans-serif';ctx.textAlign='center';
      ctx.fillStyle='#080e20';ctx.fillRect(mx-17,my-13,34,19);
      ctx.fillStyle=color;ctx.fillText((semis>0?'+':'')+semis,mx,my+2);
    }
  }
  return {draw,dispose(){svg.removeEventListener('voice-paths',receive);canvas.remove();}};
}
