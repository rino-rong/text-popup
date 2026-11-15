import { editorLivePreviewField, parseYaml, setIcon, MarkdownView, Platform, editorInfoField } from 'obsidian';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { inlinePreviewField, setInlinePreview } from './compare-inline';
import { MapMode, Transaction } from '@codemirror/state';
import type TextPopupPlugin from './main';
import { parseDiagramIndex, type DiagramIndex, type DiagramFence } from './compare-fences';
import { PreviewRequestQueue } from './preview-request-queue';
import { renderDiagram } from './compare-render';

const SLOW_RENDER_MS = 450;

export function registerCompare(plugin: TextPopupPlugin): void {
 if (Platform.isMobile) return;
 plugin.registerEditorExtension(inlinePreviewField);
 plugin.registerEditorExtension(ViewPlugin.fromClass(class {
  index: DiagramIndex;
  pinned?: DiagramFence;
  target?: DiagramFence;
  entries: HTMLElement;
  inlineButton: HTMLButtonElement;
  sideButton: HTMLButtonElement;
  pane?: HTMLElement;
  side = false;
  // Keep the layout buttons under the pointer when a native widget becomes source.
  sourceRightInset?: number;
  layout?: HTMLButtonElement;
  back?: HTMLButtonElement;
  title?: HTMLElement;
  format?: HTMLElement;
  status?: HTMLElement;
  surface?: HTMLElement;
  last = '';
  readonly serverQueue = new PreviewRequestQueue<string>();
  version = 0;
  timer = 0;
  slowTimer = 0;
  frame = 0;
  hover: Element | null = null;
  path?: string;
  abort = new AbortController();
  constructor(readonly view: EditorView) {
   this.index=parseDiagramIndex(view.state.doc);
   this.entries=view.dom.createDiv({cls:'tp-compare-entries interactive-child',attr:{role:'group','aria-label':'图表对照布局'}});
   this.inlineButton=this.createEntry(false);
   this.sideButton=this.createEntry(true);
   this.entries.hidden=true;
   const opts={signal:this.abort.signal};
   view.dom.addEventListener('pointerover',e=>{if(e.target instanceof Element && !this.entries.contains(e.target)){this.hover=e.target;this.schedule()}},opts);
   view.dom.addEventListener('pointerleave',()=>{this.hover=null;this.schedule()},opts);
   view.scrollDOM.addEventListener('scroll',()=>{this.hover=null;this.schedule()},opts);
   this.schedule();
  }
  createEntry(side:boolean) {
   const label=side?'固定到左侧栏':'块下预览';
   const button=this.entries.createEl('button',{cls:'tp-compare-entry',attr:{type:'button','aria-label':label,'aria-pressed':'false','data-layout':side?'side':'inline'}});
   setIcon(button,side?'panel-left':'panel-bottom');
   button.title=label;
   button.onmousedown=e=>{e.preventDefault();e.stopPropagation()};
   button.onclick=e=>{
    e.preventDefault();e.stopPropagation();
    const f=this.target;if(!f)return;
    const block=this.entries.closest('.cm-embed-block');
    if(block){
     this.sourceRightInset=block.getBoundingClientRect().right-this.entries.getBoundingClientRect().right;
    }else if(this.pinned?.start!==f.start)this.sourceRightInset=undefined;
    if(this.pinned?.start!==f.start){this.side=side;this.open(f)}
    else if(this.layoutShown(f,side))this.returnToDiagram(f);
    else if(this.side===side)this.open(f); // Resume inline preview after native takeover.
    else this.switchLayout(side);
   };
   return button;
  }
  layoutShown(f:DiagramFence,side:boolean):boolean {
   if(this.pinned?.start!==f.start || this.side!==side)return false;
   // A remembered inline anchor can coexist with the native rendered block.
   // Use the decoration state, not DOM presence (long blocks may be virtualized).
   return side || this.view.state.field(inlinePreviewField).decorations.size>0;
  }
  returnToDiagram(f:DiagramFence) {
   const v=this.view,head=v.state.selection.main.head;
   const inFence=head>=f.start && head<=f.end;
   this.close(true);
   if(!inFence || !v.state.field(editorLivePreviewField,false))return;
   // Prefer the preceding line so closing a long diagram doesn't jump to its foot.
   const pos=f.start>0?f.start-1:f.end<v.state.doc.length?f.end+1:null;
   if(pos!==null)v.dispatch({selection:{anchor:pos},annotations:Transaction.addToHistory.of(false)});
  }
  switchLayout(side:boolean) {
   this.side=side;this.mount();this.view.focus();
  }
  schedule() {
   if(!this.frame)this.frame=this.view.dom.win.requestAnimationFrame(()=>{this.frame=0;this.place()});
  }
  place() {
   const v=this.view,info=v.state.field(editorInfoField,false);
   this.target=undefined;
   if(!(info instanceof MarkdownView)||info.file?.extension!=='md'||!plugin.settings.enabled){this.entries.hidden=true;return}
   let f:DiagramFence|undefined, rect: Pick<DOMRect,'top'|'right'|'bottom'> | null=null;
   const hit=this.hover?.closest('.cm-embed-block,.cm-line');
   if(hit && v.contentDOM.contains(hit)){
    const pos=v.posAtDOM(hit);
    f=this.index.fences.find(x=>x.start<=pos && pos<=x.end);
    if(f&&hit.matches('.cm-embed-block'))rect=hit.getBoundingClientRect();
   }
   f??=this.index.fences.find(x=>x.start<=v.state.selection.main.head&&v.state.selection.main.head<=x.end);
   if(!f){this.entries.hidden=true;return}
   const bounds=v.dom.getBoundingClientRect();
   const node=v.domAtPos(f.start).node;
   const line=(node.nodeType===1?node as Element:node.parentElement)?.closest('.cm-line');
   const rendered=hit?.matches('.cm-embed-block') && v.contentDOM.contains(hit) ? hit : null;
   const toolbar=rendered?.querySelector<HTMLElement>(':scope > .embed-actions');
   if(!rect){
    const top=v.coordsAtPos(f.start),bottom=v.coordsAtPos(f.end);
    if(!top||!bottom){this.entries.hidden=true;return}
    rect={top:top.top,bottom:bottom.bottom,right:line?.getBoundingClientRect().right ?? bounds.right};
   }
   if(rect.bottom<bounds.top||rect.top>bounds.bottom){this.entries.hidden=true;return}
   if(toolbar){
    // Share the native flex row: themes and extra actions can change its width.
    if(this.entries.parentElement!==toolbar)toolbar.prepend(this.entries);
    this.entries.style.removeProperty('top');this.entries.style.removeProperty('right');
   }else{
    // CodeMirror owns source lines. Keep our control outside editable content.
    if(this.entries.parentElement!==v.dom)v.dom.append(this.entries);
    const chip=line?.querySelector('.code-block-flair,.embed-actions')?.getBoundingClientRect();
    const edge=chip?.width?Math.min(chip.left,rect.right):rect.right;
    this.entries.style.top=Math.max(2,rect.top-bounds.top+2)+'px';
    const inset=this.pinned?.start===f.start?this.sourceRightInset:undefined;
    this.entries.style.right=Math.max(4,bounds.right-edge+4,bounds.right-rect.right+(inset??4))+'px';
   }
   for(const [button,side] of [[this.inlineButton,false],[this.sideButton,true]] as const){
    const pressed=this.layoutShown(f,side);
    button.setAttribute('aria-pressed',String(pressed));
    const label=button.getAttribute('aria-label')!;
    button.title=pressed?label+'（点击收起）':label;
   }
   this.target=f;this.entries.hidden=false;
  }
  update(u: ViewUpdate) {
   if(this.path && this.path!==u.state.field(editorInfoField,false)?.file?.path)this.close(false);
   if(u.docChanged){
    this.index=parseDiagramIndex(u.state.doc);
    if(this.pinned){
     const a=u.changes.mapPos(this.pinned.start,1,MapMode.TrackAfter);
     const z=u.changes.mapPos(this.pinned.close,1,MapMode.TrackAfter);
     this.pinned=this.index.fences.find(f=>f.start===a && f.close===z);
     if(!this.pinned)this.close(false);
     else {this.updateTitle();this.refresh()}
    }
   }
   if(u.docChanged||u.selectionSet||u.geometryChanged||u.viewportChanged)this.schedule();
  }
  open(f:DiagramFence) {
   const v=this.view,host=v.dom.parentElement, path=v.state.field(editorInfoField,false)?.file?.path;
   if(!host?.matches('.markdown-source-view')||!path)return;
   if(!this.pane){
    this.pane=v.dom.ownerDocument.createElement('section');this.pane.className='tp-compare-pane';
    const bar=this.pane.createDiv({cls:'tp-compare-bar'});
    const caption=bar.createDiv({cls:'tp-compare-caption'});
    this.title=caption.createEl('strong');
    this.format=caption.createSpan({cls:'tp-compare-format'});
    this.format.hidden=true;
    this.status=caption.createSpan({cls:'tp-compare-status',attr:{role:'status'}});
    this.layout=bar.createEl('button',{cls:'tp-compare-layout'});
    this.layout.onmousedown=e=>e.preventDefault();
    this.layout.onclick=()=>this.switchLayout(!this.side);
    const back=this.back=bar.createEl('button',{text:'回到源码'});
    back.onclick=()=>{if(this.pinned)this.go(this.pinned)};
    const x=bar.createEl('button',{text:'×',attr:{'aria-label':'收起对照编辑'}});
    x.onmousedown=e=>e.preventDefault();
    x.onclick=()=>{
     if(this.side && this.pinned)this.returnToDiagram(this.pinned);
     else this.close(true);
    };
    this.surface=this.pane.createDiv({cls:'tp-compare-surface'});
    v.requestMeasure();
   }
   if(this.pinned?.start!==f.start){this.last='';this.surface?.empty();this.pinned=f;this.path=path;this.refresh(true);this.mount()}
   const h=v.state.selection.main.head;
   if(h<f.start||h>f.end)this.go(f);else v.focus();
   this.hover=null;this.schedule();
  }
  showSlot(value: Parameters<typeof setInlinePreview.of>[0]) {
   this.view.dispatch({effects:setInlinePreview.of(value),annotations:Transaction.addToHistory.of(false)});
  }
  mount() {
   const host=this.view.dom.parentElement,f=this.pinned,p=this.pane;
   if(!host||!f||!p)return;
   if(this.side){
    this.showSlot(null);
    host.addClass('tp-compare-open');host.append(p);
   }else{
    host.removeClass('tp-compare-open');
    if(p.parentElement===host)p.remove();
    this.showSlot({start:f.start,end:f.end,pane:p});
   }
   this.updateTitle();
   this.layout?.setText(this.side?'移回块下':'固定到侧栏');
   if(this.back)this.back.hidden=!this.side;
   this.view.requestMeasure();this.schedule();
  }
  updateTitle() {
   const f=this.pinned;
   if(!f||!this.title||!this.format)return;
   const type=f.lang==='mermaid'?'Mermaid':'PlantUML';
   const name=this.side?this.index.titleFor(f,parseYaml):'';
   const title=name||type;
   if(this.title.textContent!==title)this.title.setText(title);
   if(this.side)this.title.title=title;else this.title.removeAttribute('title');
   this.format.hidden=!name;
   if(name && this.format.textContent!==type)this.format.setText(type);
  }
  go(f:DiagramFence) {
   this.view.dispatch({selection:{anchor:f.body},scrollIntoView:true});this.view.focus();
  }
  setStatus(message:string, detail=message) {
   if(!this.status)return;
   if(this.status.textContent!==message)this.status.setText(message);
   if(message)this.status.title=detail;
   else this.status.removeAttribute('title');
  }
  refresh(force=false) {
   const f=this.pinned,path=this.path;if(!f||!path)return;
   const src=this.view.state.doc.sliceString(f.body,Math.max(f.body,f.close-1));
   const key=f.lang+'\n'+src;
   if(!force&&key===this.last)return;
   this.last=key;const token=++this.version;
   // Invalidate a queued edit immediately, even during the new edit's debounce.
   this.serverQueue.clearPending();
   this.view.dom.win.clearTimeout(this.slowTimer);
   const hasImage=!!this.surface?.firstChild;
   if(!hasImage)this.setStatus('正在生成预览…');
   else if(this.status?.textContent==='正在更新预览…')this.setStatus('');
   // Keep a previous error visible until a successful result replaces its image.
   this.view.dom.win.clearTimeout(this.timer);
   this.timer=this.view.dom.win.setTimeout(()=>{void (async()=>{
    if(hasImage && !this.status?.textContent){
     this.slowTimer=this.view.dom.win.setTimeout(()=>{
      if(token===this.version)this.setStatus('正在更新预览…');
     },SLOW_RENDER_MS);
    }
    try {
     const img=await renderDiagram(plugin.app,f.lang,src,path,this.view.dom.ownerDocument,this.serverQueue);
     if(token!==this.version||!this.surface)return;
     const y=this.surface.scrollTop,x=this.surface.scrollLeft;
     this.surface.replaceChildren(img);this.view.requestMeasure();this.surface.scrollTop=y;this.surface.scrollLeft=x;
     this.setStatus('');
    }catch(e){
     if(token!==this.version)return;
     const message=this.surface?.firstChild?'预览未更新 · 显示上一次成功结果':'当前图块暂无可用预览';
     this.setStatus(message,e instanceof Error?message+'：'+e.message:message);
    }finally{
     if(token===this.version)this.view.dom.win.clearTimeout(this.slowTimer);
    }
   })()},force?0:400);
  }
  close(focus:boolean) {
   this.version++;this.serverQueue.clearPending();this.view.dom.win.clearTimeout(this.timer);this.view.dom.win.clearTimeout(this.slowTimer);
   const p=this.pane;
   this.view.dom.parentElement?.removeClass('tp-compare-open');
   if(p){
    if(focus)this.showSlot(null);
    else if(!this.side && this.view.state.field(inlinePreviewField,false)?.anchor?.pane===p){
     // A view-plugin update cannot dispatch synchronously.
     queueMicrotask(()=>{if(this.view.dom.isConnected && this.view.state.field(inlinePreviewField,false)?.anchor?.pane===p)this.showSlot(null)});
    }
    p.remove();
   }
   this.sourceRightInset=undefined;this.side=false;this.layout=this.back=undefined;this.pane=undefined;
   this.pinned=undefined;this.path=undefined;this.last='';
   this.title=this.format=this.status=this.surface=undefined;
   if(focus){this.view.requestMeasure();this.view.focus()}
  }
  destroy(){this.abort.abort();this.view.dom.win.cancelAnimationFrame(this.frame);this.close(false);this.entries.remove()}
 }));
}
