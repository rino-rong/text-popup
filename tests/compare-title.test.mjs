import assert from 'node:assert/strict';
import test from 'node:test';
import { Text } from '@codemirror/state';
import { createJiti } from 'jiti';
const jiti=createJiti(import.meta.url);
const { diagramName, sidebarTitle }=await jiti.import('../src/compare-title.ts');
const { diagramFences }=await jiti.import('../src/compare-fences.ts');
const fence=(lang,...lines)=>['~~~'+lang,...lines,'~~~'];
test('pinned names prefer explicit titles and number only unnamed siblings in the same section',()=>{
 const doc=Text.of(['# Data',...fence('puml','X -> Y'),...fence('js','# Fake'),...fence('plantuml','title Header'),...fence('mermaid','graph TD'),'## Data',...fence('plantuml','X -> Y')]);
 const all=diagramFences(doc);
 assert.deepEqual(all.map(f=>sidebarTitle(doc,all,f,()=>null)),['Data · 图 1','Header','Data · 图 2','Data']);
});
test('unheaded blocks, Setext sections and PlantUML multiline titles',()=>{
 const doc=Text.of([...fence('mermaid','graph TD'),'','Next','====',...fence('puml','note left: title','X -> Y'),...fence('puml','title','A','B','end title')]);
 const all=diagramFences(doc);
 assert.deepEqual(all.map(f=>sidebarTitle(doc,all,f,()=>null)),['','Next','A B']);
});
test('Mermaid front matter, pie title, and incomplete metadata',()=>{
 assert.equal(diagramName('mermaid','---\ntitle: My graph\n---\nflowchart LR',()=>({title:'My graph'})),'My graph');
 assert.equal(diagramName('mermaid','pie showData title Sizes',()=>null),'Sizes');
 assert.equal(diagramName('mermaid','---\ntitle: [\n---\nflowchart LR',()=>{throw Error()}),'');
});
