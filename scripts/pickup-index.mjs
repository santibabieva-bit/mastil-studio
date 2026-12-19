/** Indexa los vídeos de Pickup Music sin copiarlos. Ejecutar tras importar los MusicXML. */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, basename, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { TAB_TOPICS } from '../lab/js/core/tabcatalog.js';

const [id, base] = process.argv.slice(2);
const topic = TAB_TOPICS.find(t => t.id === id);
if (!topic || !base) throw Error('Uso: node scripts/pickup-index.mjs <id del curso> <carpeta>');
const files = readdirSync(base, { recursive: true });
const compare = (a,b) => a.localeCompare(b,'en',{numeric:true});
const xml = files.filter(f => f.endsWith('.musicxml')).sort(compare);
const entries = new Map(), videos = {}, items = [];
if (xml.length !== topic.items.length) throw Error('El catálogo no coincide con las partituras');
xml.forEach((f,i) => {
  const item = topic.items[i];
  const sha = createHash('sha1').update(readFileSync(join(base,f))).digest('hex');
  if (sha !== item.sha1) throw Error('Revisar el orden del catálogo en ' + f);
  const dir = dirname(f);
  if (!entries.has(dir)) entries.set(dir, []);
  entries.get(dir).push({ item, play: basename(f).startsWith('Play-Along') });
});
const folders = Object.groupBy(files.filter(f=>f.endsWith('.mp4')), f=>dirname(f));
const rank = s => /Grade Overview/.test(s) ? 0 : /Quiz/.test(s) ? 2 : /Performances/.test(s) ? 3 : 1;
const grade = s => Number(s.match(/^Grade (\d+)/)?.[1] || 0);
const sorted = Object.keys(folders).sort((a,b)=>grade(a)-grade(b)||rank(a)-rank(b)||compare(a,b));
let synced = 0;
for (const dir of sorted) {
  const html = join(base,dir,'Interactive Tab.html');
  const data = existsSync(html) ? readFileSync(html,'utf8').match(/^const TAKES\s*=\s*(.+);/m) : null;
  const takes = data ? JSON.parse(data[1]) : [];
  const clips = folders[dir].sort(compare).map(file=>{
    const key = createHash('sha256').update(file).digest('hex').slice(0,20);
    videos[key] = file.split(sep).join('/');
    const name = basename(file);
    const take = takes.find(t=>t.src===name);
    const anchors = take?.anchors?.filter(a=>Number.isFinite(a[1]) && Number.isInteger(a[2])) ?? [];
    if (anchors.length) synced++;
    const label = ({'No guitar':'Sin guitarra','Guitar':'Con guitarra','Video':'Vídeo'})[take?.name] || take?.name || name.replace('.mp4','').replace('Video','Vídeo');
    return { key, label:label.replace('Synced ','') + (anchors.length?' · sincronizado':''), anchors };
  });
  const group = basename(dirname(dir));
  const level = grade(dir) ? topic.items.find(t=>t.level.startsWith('Nivel '+grade(dir)+' '))?.level : 'Introducción';
  const fallback = {id:'video-'+clips[0].key,level,group:({'Grade Overview':'Resumen','Quiz':'Cuestionario'})[group]||group.replace(/^Day /,'Día ').replace(/^Performance /,'Pieza '),label:basename(dir)};
  for(const {item,play} of entries.get(dir) ?? [{item:fallback}]) {
    const choices = play ? clips.map(c=>({key:c.key,label:c.label.replace(' · sincronizado',''),anchors:[]})) : clips;
    items.push({id:item.id,...(!item.file ? fallback : {}), clips:choices});
  }
}
if (items.filter(i=>i.clips && !i.level).length!==xml.length) throw Error('Hay partituras sin vídeo asociado');
writeFileSync(new URL('../lab/assets/'+topic.folder+'/videos.json',import.meta.url),JSON.stringify({videos,items}));
console.log({lessons:sorted.length,clips:Object.keys(videos).length,synced,items:items.length});
