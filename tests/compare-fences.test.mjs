import assert from 'node:assert/strict';
import test from 'node:test';
import { Text, ChangeSet, MapMode } from '@codemirror/state';
import { createJiti } from 'jiti';
const { compareTarget, parseDiagramIndex } = await createJiti(import.meta.url).import('../src/compare-fences.ts');
test('compare only complete supported fences, not nested examples', () => {
 const doc=Text.of(['~~~~md','```puml','x','```','~~~~','~~~MERMAID','graph TD','~~~','```plantuml','unfinished']);
 assert.deepEqual(parseDiagramIndex(doc).fences.map(f=>f.lang),['mermaid']);
});
test('two identical diagrams retain separate anchors after insertion; deleting the second loses its anchor',()=>{
 const a=['```puml','A -> B','```'],doc=Text.of([...a,'',...a]),second=parseDiagramIndex(doc).fences[1];
 const add=ChangeSet.of({from:0,insert:'Heading\n'},doc.length),next=add.apply(doc);
 assert.equal(add.mapPos(second.start,1,MapMode.TrackAfter),parseDiagramIndex(next).fences[1].start);
 assert.equal(ChangeSet.of({from:second.start,to:second.end},doc.length).mapPos(second.start,1,MapMode.TrackAfter),null);
});

test('hovering an unrelated widget never gives it the cursor diagram controls', () => {
 const doc = Text.of(['~~~mermaid','graph TD','~~~','','> [!note] Example','','~~~puml','A -> B','~~~']);
 const { fences } = parseDiagramIndex(doc);
 const [a,b] = fences;
 const block = {};
 const fallback = { fence: a, block: null };
 assert.deepEqual(compareTarget(fences, a.body, {pos:doc.line(5).from,block}), fallback);
 assert.deepEqual(compareTarget(fences, a.body), fallback);
 assert.deepEqual(compareTarget(fences, a.body, {pos:b.start,block}), {fence:b,block});
 assert.deepEqual(compareTarget(fences, a.body, {pos:b.body,block:null}), {fence:b,block:null});
 assert.deepEqual(compareTarget(fences, a.start, {pos:doc.line(4).from,block}), fallback);
 assert.deepEqual(compareTarget(fences, doc.line(5).from, {pos:doc.line(5).from,block}), {fence:undefined,block:null});
});
