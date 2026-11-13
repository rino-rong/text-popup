import { MarkdownView, Platform, editorInfoField } from 'obsidian';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { MapMode } from '@codemirror/state';
import type TextPopupPlugin from './main';
import { diagramFences, type DiagramFence } from './compare-fences';
import { renderDiagram } from './compare-render';

export function registerCompare(plugin: TextPopupPlugin): void {
 if (Platform.isMobile) return;
 plugin.registerEditorExtension(ViewPlugin.fromClass(class {
  fences: DiagramFence[] = [];
  pinned?: DiagramFence;
  target?: DiagramFence;
  button: HTMLButtonElement;
  pane?: HTMLElement;
  title?: HTMLElement;
  status?: HTMLElement;
  surface?: HTMLElement;
  last = '';
  version = 0;
  timer = 0;
  frame = 0;
  hover: Element | null = null;
  path?: string;
  abort = new AbortController();
  constructor(readonly view: EditorView) {
   this.fences=diagramFences(view.state.doc);
   this.button=view.dom.createEl('button',{cls:'tp-compare-entry',text:'对照编辑'});
   this.button.hidden=true;
   this.button.onmousedown=e=>e.preventDefault();
   this.button.onclick=e=>{e.stopPropagation();if(this.target)this.open(this.target)};
   const opts={signal:this.abort.signal};
   view.dom.addEventListener('pointerover',e=>{if(e.target instanceof Element && !this.button.contains(e.target)){this.hover=e.target;this.schedule()}},opts);
   view.dom.addEventListener('pointerleave',()=>{this.hover=null;this.schedule()},opts);
   view.scrollDOM.addEventListener('scroll',()=>{this.hover=null;this.schedule()},opts);
   this.schedule();
  }
  schedule() {
   if(!this.frame)this.frame=this.view.dom.win.requestAnimationFrame(()=>{this.frame=0;this.place()});
  }
  place() {
   const v=this.view,info=v.state.field(editorInfoField,false);
   this.target=undefined;this.button.hidden=true;
   if(!(info instanceof MarkdownView)||info.file?.extension!=='md'||!plugin.settings.enabled)return;
   let f:DiagramFence|undefined, rect: Pick<DOMRect,'top'|'right'|'bottom'> | null=null;
   const hit=this.hover?.closest('.cm-embed-block,.cm-line');
   if(hit && v.contentDOM.contains(hit)){
    const pos=v.posAtDOM(hit);
    f=this.fences.find(x=>x.start<=pos && pos<=x.end);
    if(f&&hit.matches('.cm-embed-block'))rect=hit.getBoundingClientRect();
   }
   f??=this.fences.find(x=>x.start<=v.state.selection.main.head&&v.state.selection.main.head<=x.end);
   if(!f)return;
   const bounds=v.dom.getBoundingClientRect();
   if(!rect){
    const top=v.coordsAtPos(f.start),bottom=v.coordsAtPos(f.end);
    if(!top||!bottom)return;
    rect={top:top.top,bottom:bottom.bottom,right:bounds.right};
   }
   if(rect.bottom<bounds.top||rect.top>bounds.bottom)return;
   this.button.style.top=Math.max(2,rect.top-bounds.top+2)+'px';
   this.button.style.right=Math.max(4,bounds.right-rect.right+48)+'px';
   this.target=f;this.button.hidden=false;
  }
  update(u: ViewUpdate) {
   if(this.path && this.path!==u.state.field(editorInfoField,false)?.file?.path)this.close(false);
   if(u.docChanged){
    this.fences=diagramFences(u.state.doc);
    if(this.pinned){
     const a=u.changes.mapPos(this.pinned.start,1,MapMode.TrackAfter);
     const z=u.changes.mapPos(this.pinned.close,1,MapMode.TrackAfter);
     this.pinned=this.fences.find(f=>f.start===a && f.close===z);
     if(!this.pinned)this.close(false);
     else this.refresh();
    }
   }
   if(u.docChanged||u.selectionSet||u.geometryChanged||u.viewportChanged)this.schedule();
  }
  open(f:DiagramFence) {
   const v=this.view,host=v.dom.parentElement, path=v.state.field(editorInfoField,false)?.file?.path;
   if(!host?.matches('.markdown-source-view')||!path)return;
   if(!this.pane){
    this.pane=host.createDiv({cls:'tp-compare-pane'});host.addClass('tp-compare-open');
    const bar=this.pane.createDiv({cls:'tp-compare-bar'});
    this.title=bar.createEl('strong');const back=bar.createEl('button',{text:'回到源码'});
    back.onclick=()=>{if(this.pinned)this.go(this.pinned)};
    const x=bar.createEl('button',{text:'×',attr:{'aria-label':'收起对照编辑'}});
    x.onmousedown=e=>e.preventDefault();x.onclick=()=>this.close(true);
    this.status=this.pane.createDiv({cls:'tp-compare-status',attr:{role:'status'}});
    this.surface=this.pane.createDiv({cls:'tp-compare-surface'});
    v.requestMeasure();
   }
   if(this.pinned?.start!==f.start){this.last='';this.surface?.empty();this.pinned=f;this.path=path;this.refresh(true)}
   const h=v.state.selection.main.head;
   if(h<f.start||h>f.end)this.go(f);else v.focus();
   this.hover=null;this.schedule();
  }
  go(f:DiagramFence) {
   this.view.dispatch({selection:{anchor:f.body},scrollIntoView:true});this.view.focus();
  }
  refresh(force=false) {
   const f=this.pinned,path=this.path;if(!f||!path)return;
   const src=this.view.state.doc.sliceString(f.body,Math.max(f.body,f.close-1));
   const key=f.lang+'\n'+src;
   if(!force&&key===this.last)return;
   this.last=key;const token=++this.version;
   this.title?.setText(f.lang==='mermaid'?'Mermaid':'PlantUML');
   this.status?.setText('正在更新预览…');
   this.view.dom.win.clearTimeout(this.timer);
   this.timer=this.view.dom.win.setTimeout(()=>{void (async()=>{
    try {
     const img=await renderDiagram(plugin.app,f.lang,src,path,this.view.dom.ownerDocument);
     if(token!==this.version||!this.surface)return;
     const y=this.surface.scrollTop,x=this.surface.scrollLeft;
     this.surface.replaceChildren(img);this.surface.scrollTop=y;this.surface.scrollLeft=x;
     this.status?.setText('');
     this.status?.removeAttribute('title');
    }catch(e){
     if(token!==this.version)return;
     this.status?.setText(this.surface?.firstChild?'预览未更新':'当前图块暂无可用预览');
     if(this.status)this.status.title=e instanceof Error?e.message:'渲染失败';
    }
   })()},force?0:400);
  }
  close(focus:boolean) {
   this.version++;this.view.dom.win.clearTimeout(this.timer);
   this.pane?.parentElement?.removeClass('tp-compare-open');this.pane?.remove();this.pane=undefined;
   this.pinned=undefined;this.path=undefined;this.last='';
   this.title=this.status=this.surface=undefined;
   if(focus){this.view.requestMeasure();this.view.focus()}
  }
  destroy(){this.abort.abort();this.view.dom.win.cancelAnimationFrame(this.frame);this.close(false);this.button.remove()}
 }));
}
