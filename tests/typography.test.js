import test from 'node:test';
import assert from 'node:assert/strict';
import * as at from '../lab/vendor/alphatab/alphaTab.min.mjs';
import { normalizeType, profiles, scoreFonts } from '../lab/js/ui/typography.js';

test('La configuración valida las fuentes y deja espacio para los trastes',()=>{
  const p=normalizeType({profile:'incorrecto',head:'unknown',gap:13,size:80,weight:0,notes:-8});
  assert.equal(p.head,'Inter');
  const saved=normalizeType({head:'Fraunces',body:'Georgia',title:'Georgia',tab:'Fraunces'});
  assert.deepEqual([saved.head,saved.body,saved.title,saved.tab],['Inter','Inter','Inter','JetBrains Mono']);
  assert.equal(p.size,26);
  assert.equal(p.gap,25);
  assert.equal(p.weight,700);
  assert.equal(p.notes,80);
});

test('Cambiar perfiles de alphaTab conserva los símbolos y restaura el original',()=>{
  const r=new at.Settings().display.resources;
  const original=[r.tablatureFont.toCssString(),r.titleFont.size,r.engravingSettings.tabLineSpacing];
  const music=r.smuflFontFamilyName;
  for(const name of ['Lectura','Estudio','Editorial','Original']){
    scoreFonts(at,r,normalizeType({profile:name}));
    assert.equal(r.tablatureFont.family,profiles[name].tab);
    assert.equal(r.titleFont.family,profiles[name].title);
    assert.equal(r.engravingSettings.tabLineSpacing,profiles[name].gap);
    assert.equal(r.smuflFontFamilyName,music);
    for(const font of [...r.elementFonts.values(),r.fingeringFont,r.inlineFingeringFont,r.effectFont]){
      assert.ok(font.families.includes('sans-serif'));
    }
  }
  assert.deepEqual([r.tablatureFont.toCssString(),r.titleFont.size,r.engravingSettings.tabLineSpacing],original);
});

test('La fuente de acordes, la de trastes y la de títulos son independientes',()=>{
  const r=new at.Settings().display.resources;
  scoreFonts(at,r,normalizeType({profile:'Editorial',tab:'Inter',weight:600,chord:22}));
  assert.equal(r.titleFont.family,'Inter');
  assert.equal(r.tablatureFont.family,'Inter Semi');
  assert.equal(r.elementFonts.get(at.NotationElement.EffectChordNames).size,22);
});
