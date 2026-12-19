import test from 'node:test';
import assert from 'node:assert/strict';
import { palettes,roleColors,degreeIndex } from '../lab/js/ui/appearance.js';
import { settings } from '../lab/js/ui/stageDesign.js';
import { LOOKS_3D } from '../lab/js/ui/stage3d.js';
import { DIAGRAM_THEMES } from '../lab/js/ui/theme.js';

test('Las nueve paletas combinan diagramas y aspectos 3D disponibles',()=>{
  assert.equal(Object.keys(palettes).length,9);
  assert.equal(palettes.Neon[5],'neon');
  for(const [name,colors] of Object.entries(palettes)) {
    assert.ok(DIAGRAM_THEMES.some(t=>t.value===colors[4]),name);
    assert.ok(LOOKS_3D.some(([id])=>id===colors[5]),name);
    colors.slice(0,4).forEach(color=>assert.match(color,/^#[0-9a-f]{6}$/i));
  }
});
test('La tercera mayor y la menor comparten el mismo color',()=>{
  assert.equal(degreeIndex[3],degreeIndex[4]);
  assert.equal(new Set(degreeIndex.map(i=>roleColors[i])).size,7);
});
test('Un perfil 3D parcial respeta los límites y admite desactivar vibración',()=>{
  const opts=settings({size:700,reflection:-1,camera:'desconocida',vibration:false,material:'Carbono'});
  assert.equal(opts.size,125);
  assert.equal(opts.reflection,0);
  assert.equal(opts.camera,'Original');
  assert.equal(opts.material,'Carbono');
  assert.equal(opts.vibration,false);
  assert.deepEqual(settings(JSON.parse(JSON.stringify(opts))),opts);
});
