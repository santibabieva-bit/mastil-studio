import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons,board,phrase,correction } from '../src/course.js';
import { ROOT_OPTIONS,qualityOptions } from '../src/theory.js';
import { TOOLS } from '../lab/js/tools/index.js';
import { prompts } from '../lab/js/ui/coach.js';

test('El catálogo conserva las herramientas de estudio y sus guías',()=>{
  const ids=new Set(TOOLS.map(t=>t.id));
  for (const id of ['triadmotion','songanalysis','navigator','score','tab']) assert.ok(ids.has(id));
  for (const id of Object.keys(prompts)) assert.ok(ids.has(id),id);
  assert.ok(Object.keys(prompts).length>=49);
});

test('Todas las frases guiadas caben en la posición y en la capa indicada',()=>{
  for (const lesson of lessons) {
    const {cells}=board(lesson);
    const line=phrase(cells,lesson.path);
    assert.ok(line.every(c=>c?.visible),lesson.title);
    assert.ok(cells.every(c=>c.fret>=0 && c.fret<=15));
  }
});
test('La primera lección muestra exactamente tres La separados por octavas',()=>{
  const {cells}=board(lessons[0]);
  assert.deepEqual(cells.filter(c=>c.visible).map(c=>c.midi),[69,57,45]);
});
test('Explorar recorre las alturas en orden y sin duplicados',()=>{
  for(const {value:root} of ROOT_OPTIONS) for(const {id:quality} of qualityOptions('scale')) {
    const {cells,scale}=board({root,quality,start:0},16);
    const line=phrase(cells);
    assert.ok(line.every((c,i)=>!i || c.midi>line[i-1].midi));
    assert.deepEqual(new Set(line.map(c=>c.pc)),new Set(scale.noteByPc.keys()));
  }
});
test('La corrección distingue la dirección y una altura equivalente en otra cuerda',()=>{
  assert.match(correction(2),/Sube 2/);
  assert.match(correction(-1),/Baja 1 semitono\./);
  assert.match(correction(0),/cuerda/);
});
