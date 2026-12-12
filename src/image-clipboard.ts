// Chromium may report a successful write (and even return the new ClipboardItem)
// while the Windows clipboard still holds the previous item. Verify the native
// PNG format and this write's unique receipt, never the user's image or text.
const marker = 'application/x-text-popup-copy';
const webMarker = 'web ' + marker;
const png = 'image/png';

export class ClipboardUnconfirmed extends Error {}

interface NativeClipboard {
	availableFormats(): string[];
	readBuffer(format: string): { toString(encoding: 'utf8'): string };
}

export async function confirmImage(
	id: string,
	clipboard: NativeClipboard,
	current: () => boolean,
): Promise<void> {
	const deadline = Date.now() + 5000;
	let delay = 20;
	while (current()) {
		try {
			if (clipboard.availableFormats().includes(png) && clipboard.readBuffer(webMarker).toString('utf8') === id) {
				return;
			}
		} catch {
			// Windows can be briefly locked by another application during a write.
		}
		if (Date.now() >= deadline) throw new ClipboardUnconfirmed();
		await new Promise(resolve => window.setTimeout(resolve, delay));
		delay = Math.min(160, delay * 2);
	}
}

export async function writeImage(blob: Blob, verify: boolean, current: () => boolean): Promise<void> {
	const clipboard = navigator.clipboard;
	if (!verify || !ClipboardItem.supports?.(webMarker)) {
		await clipboard.write([new ClipboardItem({ [png]: blob })]);
		if (verify) throw new ClipboardUnconfirmed();
		return;
	}
	const id = crypto.randomUUID();
	const stamp = new Blob([id], { type: marker });
	await clipboard.write([new ClipboardItem({ [png]: blob, [webMarker]: stamp })]);
	if (!current()) return;
	try {
		const electron = (window as Window & { require(id: string): unknown }).require('electron') as {
			clipboard: NativeClipboard;
		};
		await confirmImage(id, electron.clipboard, current);
	} catch {
		throw new ClipboardUnconfirmed();
	}
}
