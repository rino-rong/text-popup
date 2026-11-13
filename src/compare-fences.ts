import type { Text } from '@codemirror/state';
import { scanTextBlocks } from './blocks';

export interface DiagramFence { start: number; body: number; close: number; end: number; lang: string }
export function diagramFences(doc: Text): DiagramFence[] {
 const result: DiagramFence[] = [];
 for (const b of scanTextBlocks(doc.toString())) {
  if (b.kind !== 'code' || b.startLine === b.endLine) continue;
  const first=doc.line(b.startLine+1), last=doc.line(b.endLine+1);
  const match=/^ {0,3}(`{3,}|~{3,})\s*(plantuml|puml|mermaid)\s*$/i.exec(first.text);
  if (!match) continue;
  const fence=match[1]!, tail=last.text.trim();
  if(tail.length<fence.length || [...tail].some(x=>x!==fence[0])) continue;
  result.push({start:first.from,body:first.to+1,close:last.from,end:last.to,lang:match[2]!.toLowerCase()});
 }
 return result;
}
