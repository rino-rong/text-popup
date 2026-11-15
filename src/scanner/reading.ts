import { setIcon, type MarkdownPostProcessorContext, type Plugin } from 'obsidian';
import { t } from '../lang/helpers';
import { containingMarkdownView, isKindEnabled, type TextPopupHost } from './shared';
import { openReadingDiagram } from './session';

const contexts = new WeakMap<HTMLElement, MarkdownPostProcessorContext>();
const selector = '.markdown-reading-view .el-pre > :is(.mermaid,.block-language-plantuml,.block-language-puml)';
const action = 'text-popup-reading-zoom';

export function registerReadingContexts(plugin: Plugin): void {
 plugin.registerMarkdownPostProcessor((el, ctx) => { contexts.set(el, ctx); });
}

export function clearReadingActions(): void {
 activeDocument.querySelectorAll('.'+action).forEach(b=>b.remove());
}

export function refreshReadingActions(host: TextPopupHost): void {
 if(!isKindEnabled(host.settings,'code')){clearReadingActions();return;}
 for(const diagram of Array.from(activeDocument.querySelectorAll<HTMLElement>(selector))){
  const block=diagram.parentElement!;
  if(block.closest('.internal-embed,.mod-text-popup') || block.querySelector(':scope > .'+action))continue;
  const ctx=contexts.get(block);
  if(!ctx)continue;
  const button=block.createEl('button',{cls:action,attr:{type:'button','aria-label':t('Magnify')}});
  setIcon(button,'maximize-2');
  button.addEventListener('click',e=>{
   e.preventDefault();e.stopPropagation();
   const view=containingMarkdownView(host.app,button);
   const section=ctx.getSectionInfo(block);
   if(!section||view?.getMode()!=='preview'||!view.file||view.file.path!==ctx.sourcePath)return;
   openReadingDiagram(host,block.ownerDocument,section.text,view.file,section.lineStart);
  });
 }
}
