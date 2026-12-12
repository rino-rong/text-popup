import { setIcon } from 'obsidian';
import { t } from './lang/helpers';

export class CopyFeedback {
	private timer?: number;
	private hasInk = false;

	constructor(private readonly button: HTMLButtonElement) {}

	update(hasInk: boolean): void {
		this.hasInk = hasInk;
		if (!this.button.disabled) this.reset();
	}

	busy(): void {
		this.reset();
		this.button.disabled = true;
		this.button.setAttribute('aria-busy', 'true');
		this.show('loader', t('Copying image…'));
	}

	success(annotated: boolean): void {
		this.reset();
		this.show('check', annotated ? t('Annotated image copied') : t('Image copied to the clipboard'));
		this.timer = this.button.win.setTimeout(() => this.reset(), 1400);
	}

	reset(): void {
		if (this.timer !== undefined) this.button.win.clearTimeout(this.timer);
		this.timer = undefined;
		this.button.disabled = false;
		this.button.removeAttribute('aria-busy');
		this.show('copy', this.hasInk ? t('Copy image with annotations') : t('Copy image'));
	}

	private show(icon: string, label: string): void {
		if (this.button.dataset.icon !== icon) {
			this.button.dataset.icon = icon;
			setIcon(this.button, icon);
		}
		this.button.title = label;
		this.button.setAttribute('aria-label', label);
	}
}
