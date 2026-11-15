import { Platform, requestUrl, loadMermaid, type App } from 'obsidian';

import type { PreviewRequestQueue } from './preview-request-queue';
import { serverDiagramUrl, serverResponseError } from './compare-server';

// The local PlantUML processor exposes an explicit error flag, unlike the image
// rendered in a Markdown block. Fail closed if the installed adapter differs.
interface PlantAdapter {
 settings: { localJar: string; server_url?: string; header?: string; darkHeader?: string; lightHeader?: string };
 replacer: { decodeWhiteSpaces(s: string): string; replaceLinks(s: string, path: string, type: string): string; insertHeaders?(s: string, ...headers: string[]): string; getPath(ctx: {sourcePath: string}): string };
 serverProcessor?: { getUrl?(): string };
 localProcessor: { resolveLocalJarCmd(): Promise<{cmd: string; args: string[]}>; generateLocalImage(s: string, type: string, cwd: string): Promise<{image: string; error: boolean}> };
}
let seq = 0;
export async function renderDiagram(app: App, lang: string, source: string, path: string, doc: Document, serverQueue: PreviewRequestQueue<string>): Promise<HTMLImageElement> {
 let svg: string;
 if (lang === 'mermaid') {
  const api = await loadMermaid() as { parse(s: string): Promise<unknown>; render(id: string, s: string, el: HTMLElement): Promise<{svg: string}> };
  await api.parse(source);
  const stage = doc.body.createDiv({cls:'tp-render-stage'});
  try { svg = (await api.render('tp-compare-'+(++seq),source,stage)).svg; }
  finally { stage.remove(); }
 } else {
  const p = (app as App & {plugins:{plugins:Record<string,PlantAdapter | undefined>}}).plugins.plugins['obsidian-plantuml'];
  if (!p?.settings || !p.replacer) throw new Error('请先启用 PlantUML 插件');
  const r = p.replacer, config = p.settings;
  const text=r.replaceLinks(r.decodeWhiteSpaces(source),path,'svg');
  const headers=[config.header ?? '',(doc.body.hasClass('theme-dark')?config.darkHeader:config.lightHeader) ?? ''];
  const prepared = r.insertHeaders ? r.insertHeaders(text,...headers) : [...headers,text].join('\n');
  if (!config.localJar) {
   // Use the same server as the installed plugin, never substitute another host.
   const base = config.server_url || p.serverProcessor?.getUrl?.();
   if (!base) throw new Error('未找到 PlantUML 服务器地址');
   svg = await serverQueue.submit(async () => {
    const url = await serverDiagramUrl(base, prepared, doc.body.hasClass('theme-dark'));
    const response = await requestUrl({url, method:'GET', throw:false});
    const error = serverResponseError(response.status,response.headers);
    if (error) throw new Error(error);
    return response.text;
   });
   const root = new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
   if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' ||
       root.getAttribute('data-diagram-type')?.toUpperCase() === 'ERROR') throw new Error('服务器未返回有效图表');
  } else if (!p.localProcessor?.generateLocalImage) {
   throw new Error('本地 PlantUML 渲染器不可用');
  } else if (r.insertHeaders) {
   const result=await p.localProcessor.generateLocalImage(prepared,'svg',r.getPath({sourcePath:path}));
   if(result.error)throw new Error('PlantUML 渲染失败');
   svg=result.image;
  } else {
   // Older local processors discard nonzero exit codes for some error diagrams.
   // Reuse the configured Java/JAR arguments, but retain the real exit status.
   const cwd=r.getPath({sourcePath:path});
   const {cmd,args}=await p.localProcessor.resolveLocalJarCmd();
   if (!Platform.isDesktop) throw new Error('本地渲染需要桌面版');
   const {execFile}=(window as Window & {require(id:string):unknown}).require('child_process') as typeof import('child_process');
   svg=await new Promise<string>((resolve,reject)=>{
    const child=execFile(cmd,[...args,'-tsvg','-pipe'],{cwd,encoding:'utf8',timeout:20000,maxBuffer:8*1024*1024,windowsHide:true},(err,out)=>{if(err)reject(new Error('PlantUML 渲染失败'));else resolve(out)});
    child.stdin?.on('error',reject);child.stdin?.end(prepared);
   });
  }
 }
 const img = doc.createElement('img');
 img.alt = lang === 'mermaid' ? 'Mermaid 预览' : 'PlantUML 预览';
 img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
 await img.decode();
 return img;
}
