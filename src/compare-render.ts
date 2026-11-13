import { Platform, loadMermaid, type App } from 'obsidian';

// The local PlantUML processor exposes an explicit error flag, unlike the image
// rendered in a Markdown block. Fail closed if the installed adapter differs.
interface LocalPlant {
 settings: { localJar: string; header?: string; darkHeader?: string; lightHeader?: string };
 replacer: { decodeWhiteSpaces(s: string): string; replaceLinks(s: string, path: string, type: string): string; insertHeaders?(s: string, ...headers: string[]): string; getPath(ctx: {sourcePath: string}): string };
 localProcessor: { resolveLocalJarCmd(): Promise<{cmd: string; args: string[]}>; generateLocalImage(s: string, type: string, cwd: string): Promise<{image: string; error: boolean}> };
}
let seq = 0;
export async function renderDiagram(app: App, lang: string, source: string, path: string, doc: Document): Promise<HTMLImageElement> {
 let svg: string;
 if (lang === 'mermaid') {
  const api = await loadMermaid() as { parse(s: string): Promise<unknown>; render(id: string, s: string, el: HTMLElement): Promise<{svg: string}> };
  await api.parse(source);
  const stage = doc.body.createDiv({cls:'tp-render-stage'});
  try { svg = (await api.render('tp-compare-'+(++seq),source,stage)).svg; }
  finally { stage.remove(); }
 } else {
  const p = (app as App & {plugins:{plugins:Record<string,LocalPlant | undefined>}}).plugins.plugins['obsidian-plantuml'];
  if (!p?.settings.localJar || !p.localProcessor?.generateLocalImage) throw new Error('当前原型需要已配置本地 JAR 的 PlantUML 插件');
  const r = p.replacer, config = p.settings;
  const text=r.replaceLinks(r.decodeWhiteSpaces(source),path,'svg');
  const headers=[config.header ?? '',(doc.body.hasClass('theme-dark')?config.darkHeader:config.lightHeader) ?? ''];
  const cwd=r.getPath({sourcePath:path});
  if (r.insertHeaders) {
   const result=await p.localProcessor.generateLocalImage(r.insertHeaders(text,...headers),'svg',cwd);
   if(result.error)throw new Error('PlantUML 渲染失败');
   svg=result.image;
  } else {
   // Older local processors discard nonzero exit codes for some error diagrams.
   // Reuse the configured Java/JAR arguments, but retain the real exit status.
   const {cmd,args}=await p.localProcessor.resolveLocalJarCmd();
   if (!Platform.isDesktop) throw new Error('本地渲染需要桌面版');
   const {execFile}=(window as Window & {require(id:string):unknown}).require('child_process') as typeof import('child_process');
   svg=await new Promise<string>((resolve,reject)=>{
    const child=execFile(cmd,[...args,'-tsvg','-pipe'],{cwd,encoding:'utf8',timeout:20000,maxBuffer:8*1024*1024,windowsHide:true},(err,out)=>{if(err)reject(new Error('PlantUML 渲染失败'));else resolve(out)});
    child.stdin?.on('error',reject);child.stdin?.end([...headers,text].join('\n'));
   });
  }
 }
 const img = doc.createElement('img');
 img.alt = lang === 'mermaid' ? 'Mermaid 预览' : 'PlantUML 预览';
 img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
 await img.decode();
 return img;
}
