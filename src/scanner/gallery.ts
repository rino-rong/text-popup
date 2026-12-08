import { setIcon } from 'obsidian';
import { t } from '../lang/helpers';
import { TextPopupModal } from '../modal';
import { containingMarkdownView, isKindEnabled, type TextPopupHost } from './shared';

const action = 'text-popup-gallery-action';
const images = ':scope > .fs-column > figure.fs-image > img[src]';
const galleries = ':is(.markdown-source-view, .markdown-reading-view) .fs-gallery';

export function clearGalleryActions(): void {
 activeDocument.querySelectorAll('.' + action).forEach(button => button.remove());
}

export function refreshGalleryActions(host: TextPopupHost): void {
 if (!isKindEnabled(host.settings, 'image')) {
  clearGalleryActions();
  return;
 }
 activeDocument.querySelectorAll<HTMLElement>(galleries).forEach(gallery => {
  if (gallery.closest('.mod-text-popup, .markdown-embed')) return;
  gallery.querySelectorAll<HTMLImageElement>(images).forEach(image => {
   const figure = image.parentElement!;
   if (figure.querySelector(':scope > .' + action)) return;
   const label = t('Magnify and annotate');
   const button = figure.createEl('button', {cls:action + ' interactive-child', attr:{type:'button', title:label, 'aria-label':label}});
   setIcon(button, 'maximize-2');
   button.onmousedown = event => { event.preventDefault(); event.stopPropagation(); };
   button.onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    const file = containingMarkdownView(host.app, gallery)?.file;
    if (!file) return;
    const pictures = Array.from(gallery.querySelectorAll<HTMLImageElement>(images));
    const start = pictures.findIndex(pic => pic.parentElement === figure);
    if (start < 0) return;
    const items = pictures.map(pic => ({
     url:pic.currentSrc || pic.src,
     label:pic.alt || pic.parentElement?.querySelector('figcaption')?.textContent || file.basename,
    }));
    new TextPopupModal(host.app, {
     sourceName:file.basename, sourcePath:file.path, size:items.length,
     entries:items.map(item => ({type:'image', text:item.label})),
     read(index) {
      const item = items[index];
      if (!item) return null;
      return {plain:item.label, rich:'', render(el) {
       el.addClass('is-rich');
       el.createEl('img', {attr:{src:item.url, alt:item.label}});
      }};
     },
    }, start, host.settings).open();
   };
  });
 });
}
