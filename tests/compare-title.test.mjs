import assert from 'node:assert/strict';
import test from 'node:test';
import { Text } from '@codemirror/state';
import { createJiti } from 'jiti';
const jiti=createJiti(import.meta.url);
const { diagramName }=await jiti.import('../src/compare-title.ts');
const { parseDiagramIndex }=await jiti.import('../src/compare-fences.ts');
const fence=(lang,...lines)=>['~~~'+lang,...lines,'~~~'];
test('pinned names prefer explicit titles and number only unnamed siblings in the same section',()=>{
 const doc=Text.of(['# Data',...fence('puml','X -> Y'),...fence('js','# Fake'),...fence('plantuml','title Header'),...fence('mermaid','graph TD'),'## Data',...fence('plantuml','X -> Y')]);
 const index=parseDiagramIndex(doc);
 assert.deepEqual(index.fences.map(f=>index.titleFor(f,()=>null)),['Data · 图 1','Header','Data · 图 2','Data']);
});
test('unheaded blocks, Setext sections and PlantUML multiline titles',()=>{
 const doc=Text.of([...fence('mermaid','graph TD'),'','Next','====',...fence('puml','note left: title','X -> Y'),...fence('puml','title','A','B','end title')]);
 const index=parseDiagramIndex(doc);
 assert.deepEqual(index.fences.map(f=>index.titleFor(f,()=>null)),['','Next','A B']);
});
test('Mermaid front matter, pie title, and incomplete metadata',()=>{
 assert.equal(diagramName('mermaid','---\ntitle: My graph\n---\nflowchart LR',()=>({title:'My graph'})),'My graph');
 assert.equal(diagramName('mermaid','pie showData title Sizes',()=>null),'Sizes');
 assert.equal(diagramName('mermaid','---\ntitle: [\n---\nflowchart LR',()=>{throw Error()}),'');
});
test('title metadata is lazy and scoped to one document version',()=>{
 const named=fence('mermaid','---','title: Named','---','graph TD');
 const a=fence('puml','A -> B'),doc=Text.of(['## Old',...a,...named,...a]);
 let reads=0;
 const yaml=()=>{reads++;return {title:'Named'}};
 const before=parseDiagramIndex(doc);
 assert.equal(reads,0);
 assert.equal(before.titleFor(before.fences[2],yaml),'Old · 图 2');
 assert.equal(before.titleFor(before.fences[1],yaml),'Named');
 assert.equal(before.titleFor(before.fences[0],yaml),'Old · 图 1');
 assert.equal(reads,1);
 const after=parseDiagramIndex(Text.of(['## New',...named,...a]));
 assert.equal(after.titleFor(after.fences[1],yaml),'New');
 assert.equal(before.titleFor(before.fences[2],yaml),'Old · 图 2');
});
