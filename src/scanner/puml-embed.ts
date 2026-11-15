import { setIcon, TFile } from 'obsidian';
import { createLayoutButton, setLayoutPressed, type CompareLayout } from '../compare-layout-buttons';
import { t } from '../lang/helpers';
import { TextPopupModal } from '../modal';
import { isKindEnabled, type TextPopupHost } from './shared';

const toolbarSelector = '.plantuml-embed-actions';
const actionClass = 'text-popup-puml-zoom';
const ownerSelector = '[data-plantuml-source-path]';

// Capture the rendered image at click time. A redraw may have replaced it
// since the toolbar was mounted. Never copy controls, image maps or listeners.
function renderedGraphic(owner: HTMLElement): SVGSVGElement | HTMLImageElement | undefined {
 return owner.querySelector<SVGSVGElement | HTMLImageElement>(':scope > .plantuml-embed-diagram :is(svg:not(.svg-icon), img[src])') ?? undefined;
}

const layoutGroup = 'tp-puml-layouts';
type EmbedLayout = CompareLayout | 'none';
function isLayout(value: string | undefined): value is EmbedLayout {
 return value === 'none' || value === 'inline' || value === 'side';
}

function syncLayoutButtons(owner: HTMLElement, bar: HTMLElement): void {
 const current = owner.dataset.plantumlCompareLayout;
 let group = bar.querySelector<HTMLElement>(':scope > .'+layoutGroup);
 if (!isLayout(current)) { group?.remove(); return; }
 if (!group) {
  group = bar.createDiv({cls:'tp-compare-entries interactive-child '+layoutGroup,attr:{role:'group','aria-label':t('Diagram layout')}});
  bar.prepend(group);
  for (const layout of ['inline','side'] as const) {
   createLayoutButton(group,layout,()=>{
    const state = owner.dataset.plantumlCompareLayout;
    if (!isLayout(state)) return;
    owner.dispatchEvent(new CustomEvent('plantuml-embed-layout',{detail:{layout:state===layout?'none':layout}}));
   }, layout==='side' ? t('Side by side (edit source file in place)') : undefined);
  }
 }
 for (const button of Array.from(group.querySelectorAll<HTMLButtonElement>('[data-layout]'))) {
  setLayoutPressed(button,button.dataset.layout===current);
 }
}

export function clearPumlActions(): void {
 activeDocument.querySelectorAll('.' + actionClass + ', .' + layoutGroup).forEach(button => button.remove());
}

export function refreshPumlActions(host: TextPopupHost): void {
 if (!isKindEnabled(host.settings, 'code')) { clearPumlActions(); return; }
 for (const bar of Array.from(activeDocument.querySelectorAll<HTMLElement>(toolbarSelector))) {
  const owner = bar.closest<HTMLElement>(ownerSelector);
  if (!owner || !owner.closest('.markdown-reading-view, .markdown-source-view') || owner.closest('.mod-text-popup')) continue;
  syncLayoutButtons(owner, bar);
  const previous = bar.querySelector(':scope > .' + actionClass);
  if (!renderedGraphic(owner)) { previous?.remove(); continue; }
  if (previous) continue;
  const label = t('Magnify and annotate');
  const button = bar.createEl('button', {cls: 'clickable-icon ' + actionClass, attr: {type:'button', 'aria-label':label, title:label}});
  const sourceButton = bar.querySelector(':scope > .plantuml-open-source');
  if (sourceButton) bar.insertBefore(button, sourceButton);
  setIcon(button, 'maximize-2');
  button.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); });
  button.addEventListener('click', event => {
   event.preventDefault(); event.stopPropagation();
   const file = host.app.vault.getAbstractFileByPath(owner.dataset.plantumlSourcePath ?? '');
   const node = renderedGraphic(owner);
   if (!(file instanceof TFile) || !/^(?:puml|pu)$/i.test(file.extension) || !node) return;
   const src = node.instanceOf(HTMLImageElement) ? node.currentSrc || node.src :
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(node));
   new TextPopupModal(host.app, {
    size:1, sourceName:file.basename, sourcePath:file.path, entries:[{type:'image', text:file.name}],
    read:()=>({plain:file.name, rich:'', render:el=>{
     el.addClass('is-rich');
     el.createEl('img', {attr:{src, alt:file.basename}});
    }}),
   }, 0, host.settings).open();
  });
 }
}
