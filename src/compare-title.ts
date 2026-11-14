export type ReadYaml = (text: string) => unknown;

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
