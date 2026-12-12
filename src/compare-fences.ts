import type { Text } from '@codemirror/state';
import { editorBlocks, type BlockUpdate } from './editor-blocks';
import { diagramName, type ReadYaml } from './compare-title';
import { matchHeading } from './convert/forward-heading';

export interface DiagramFence { start: number; body: number; close: number; end: number; lang: string }
export interface DiagramIndex {
 readonly fences: readonly DiagramFence[];
 titleFor(fence: DiagramFence, readYaml: ReadYaml): string;
}

// One immutable editor document, one block scan. The title resolver closes over
// the same lines and regions. No heading/name work is needed just to show an icon.
export function parseDiagramIndex(doc: Text, update?: BlockUpdate): DiagramIndex {
 const { lines, regions } = editorBlocks(doc, update);
 const fences: DiagramFence[]=[];
 const byLine=new Map<number,DiagramFence>();
 for(const b of regions){
  if(b.kind!=='code'||b.startLine===b.endLine)continue;
  const match=/^ {0,3}(`{3,}|~{3,})\s*(plantuml|puml|mermaid)\s*$/i.exec(lines[b.startLine]!);
  if(!match)continue;
  const marker=match[1]!, tail=lines[b.endLine]!.trim();
  if(tail.length<marker.length||[...tail].some(x=>x!==marker[0]))continue;
  const first=doc.line(b.startLine+1),last=doc.line(b.endLine+1);
  const f={start:first.from,body:first.to+1,close:last.from,end:last.to,lang:match[2]!.toLowerCase()};
  fences.push(f);byLine.set(b.startLine,f);
 }

 interface Section { heading: string; members: DiagramFence[] }
 const sections=new Map<DiagramFence,Section>();
 const titles=new Map<DiagramFence,string>();
 const names=new Map<DiagramFence,string>();
 function nameOf(f:DiagramFence,readYaml:ReadYaml){
  if(!names.has(f))names.set(f,diagramName(f.lang,doc.sliceString(f.body,f.close),readYaml));
  return names.get(f)!;
 }
 function indexSections(){
  let section:Section={heading:'',members:[]},line=0;
  if(lines[0]?.trim()==='---'){
   while(++line<lines.length&&!/^(?:---|\.\.\.)\s*$/.test(lines[line]!)){ /* skip YAML */ }
   line++;
  }
  for(const block of regions){
   // Only gaps between parsed blocks can supply headings.
   while(line<block.startLine){
    const text=lines[line]!,atx=matchHeading(text);
    if(atx)section={heading:atx.content,members:[]};
    else if(line+1<block.startLine && /^ {0,3}(?:=+|-+)\s*$/.test(lines[line+1]!) && /^ {0,3}\S/.test(text)){
     section={heading:text.trim(),members:[]};line++;
    }
    line++;
   }
   const f=byLine.get(block.startLine);
   if(f){section.members.push(f);sections.set(f,section)}
   line=Math.max(line,block.endLine+1);
  }
 }
 return {fences,titleFor(f,readYaml){
  const explicit=nameOf(f,readYaml);
  if(explicit)return explicit;
  if(!sections.size)indexSections();
  const section=sections.get(f);
  if(!section)return '';
  if(!titles.has(f)){
   const peers=section.members.filter(other=>!nameOf(other,readYaml));
   peers.forEach((peer,i)=>{
    const number='图 '+(i+1);
    titles.set(peer,peers.length===1?section.heading:section.heading?section.heading+' · '+number:number);
   });
  }
  return titles.get(f)!;
 }};
}

/** Only a hit on a diagram can supply its toolbar. A cursor fallback owns no hovered block. */
export function compareTarget(fences: readonly DiagramFence[], head: number, hit?: { pos: number; block: Element | null }) {
 const at = (pos: number) => fences.find(f => f.start <= pos && pos <= f.end);
 const hovered = hit && at(hit.pos);
 return hovered ? { fence: hovered, block: hit.block } : { fence: at(head), block: null };
}
