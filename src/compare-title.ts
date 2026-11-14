import type { Text } from '@codemirror/state';
import { scanTextBlocks } from './blocks';
import type { DiagramFence } from './compare-fences';
import { matchHeading } from './convert/forward-heading';

type ReadYaml = (text: string) => unknown;

export function diagramName(lang: string, source: string, readYaml: ReadYaml): string {
 let text = source.trim();
 if (lang === 'mermaid') {
  const front = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text);
  if (front) {
   try {
    const meta = readYaml(front[1]!) as { title?: unknown } | null;
    if (typeof meta?.title === 'string' && meta.title.trim()) return meta.title.trim();
   } catch { /* An incomplete edit can temporarily invalidate the front matter. */ }
   text = text.slice(front[0].length);
  }
  return (/^[ \t]*(?:pie(?:[ \t]+showData)?[ \t]+)?title[ \t]+(.+)$/im.exec(text)?.[1] ?? '').trim();
 }
 text = text.replace(/\/'[\s\S]*?'\//g, '');
 const title = /^[ \t]*title[ \t]+(.+)$/im.exec(text)?.[1] ??
  /^[ \t]*title[ \t]*\n([\s\S]*?)\n[ \t]*end[ \t]*title[ \t]*$/im.exec(text)?.[1];
 return (title ?? '').trim().replace(/\s*\n\s*/g, ' ');
}

// Section identity comes from its position, not its name: repeated headings
// and similar diagrams are common. Never use display numbering to pin a block.
export function sidebarTitle(doc: Text, fences: readonly DiagramFence[], pinned: DiagramFence, readYaml: ReadYaml): string {
 const name = (f: DiagramFence) => diagramName(f.lang, doc.sliceString(f.body, f.close), readYaml);
 const explicit = name(pinned);
 if (explicit) return explicit;
 const regions = scanTextBlocks(doc.toString());
 const sectionAt = new Map<number, number>();
 const headings = new Map<number, string>();
 let section = 0, line = 1;
 if (doc.line(1).text.trim() === '---') {
  while (++line <= doc.lines && !/^(?:---|\.\.\.)\s*$/.test(doc.line(line).text)) { /* skip YAML */ }
  line++;
 }
 for (const block of regions) {
  while (line <= block.startLine) {
   const text = doc.line(line).text;
   const atx = matchHeading(text);
   const setext = line < block.startLine && /^ {0,3}(?:=+|-+)\s*$/.test(doc.line(line+1).text) && /^ {0,3}\S/.test(text);
   if (atx || setext) {
    section = line;
    headings.set(section, atx?.content ?? text.trim());
    if (!atx) line++;
   }
   line++;
  }
  if (block.kind === 'code') sectionAt.set(doc.line(block.startLine+1).from, section);
  line = Math.max(line, block.endLine+2);
 }
 const key = sectionAt.get(pinned.start) ?? 0;
 const heading = headings.get(key) ?? '';
 const siblings = fences.filter(f => sectionAt.get(f.start) === key && !name(f));
 if (siblings.length < 2) return heading;
 const number = '图 ' + (siblings.findIndex(f => f.start === pinned.start) + 1);
 return heading ? heading + ' · ' + number : number;
}
