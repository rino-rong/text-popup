import { setIcon } from 'obsidian';
import { t } from './lang/helpers';

export type CompareLayout = 'inline' | 'side';

export function createLayoutButton(parent: HTMLElement, layout: CompareLayout, activate: () => void): HTMLButtonElement {
 const label = layout === 'inline' ? t('Preview below source') : t('Pin preview on the left');
 const button = parent.createEl('button', {cls:'tp-compare-entry', attr:{
  type:'button', 'aria-label':label, 'aria-pressed':'false', 'data-layout':layout, title:label,
 }});
 setIcon(button, layout === 'inline' ? 'panel-bottom' : 'panel-left');
 button.onmousedown = e => { e.preventDefault(); e.stopPropagation(); };
 button.onclick = e => { e.preventDefault(); e.stopPropagation(); activate(); };
 return button;
}

export function setLayoutPressed(button: HTMLButtonElement, pressed: boolean): void {
 button.setAttribute('aria-pressed',String(pressed));
 const label = button.getAttribute('aria-label') ?? '';
 button.title = pressed ? label + t(' (click to close)') : label;
}
