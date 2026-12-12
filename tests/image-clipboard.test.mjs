import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
	alias: { obsidian: new URL('./stubs/obsidian.mjs', import.meta.url).pathname },
});
const { confirmImage, ClipboardUnconfirmed, writeImage } = await jiti.import('../src/image-clipboard.ts');
const { TextPopupModal } = await jiti.import('../src/modal.ts');

test('confirmation waits through old text, an older PNG and a clipboard lock', async t => {
	t.mock.method(window, 'setTimeout', callback => { callback(); return 1; });
	let count = 0;
	const reads = [];
	const native = {
		availableFormats() {
			count++;
			if (count === 3) throw Error('busy');
			return count === 1 ? ['text/plain'] : ['image/png'];
		},
		readBuffer(key) {
			reads.push(key);
			return Buffer.from(count === 2 ? 'previous' : 'expected');
		},
	};
	await confirmImage('expected', native, () => true);
	assert.equal(count, 4);
	assert.deepEqual(reads, ['web application/x-text-popup-copy', 'web application/x-text-popup-copy']);
});

test('a stale native receipt never counts as success, and navigation stops polling', async t => {
	let now = 0;
	t.mock.method(Date, 'now', () => now);
	t.mock.method(window, 'setTimeout', callback => { now += 1000; callback(); return 1; });
	const native = { availableFormats: () => ['image/png'], readBuffer: () => Buffer.from('old') };
	await assert.rejects(confirmImage('new', native, () => true), ClipboardUnconfirmed);
	const end = now;
	await confirmImage('new', native, () => false);
	assert.equal(now, end);
});

test('a write error propagates without clipboard verification', async t => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'ClipboardItem');
	t.after(() => {
		if (previous) Object.defineProperty(globalThis, 'ClipboardItem', previous);
		else delete globalThis.ClipboardItem;
	});
	globalThis.ClipboardItem = class { static supports() { return true; } };
	const prior = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
	t.after(() => {
		if (prior) Object.defineProperty(globalThis, 'navigator', prior);
		else delete globalThis.navigator;
	});
	Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
		clipboard: { write: async () => { throw new Error('denied'); } },
	} });
	await assert.rejects(writeImage(new Blob(), true, () => true), /denied/);
});

test('closing keeps the pending copy alive, but navigating to a new item invalidates it', async () => {
	for (const navigate of [false, true]) {
		const modal = Object.create(TextPopupModal.prototype);
		const node = { isConnected: true };
		modal.textEl = node;
		let encoded = 0;
		modal.captureByScope = async () => ({ canvas: { toBlob(done) {
			encoded++;
			modal.textEl = null;
			done(new Blob());
		} } });
		const pending = modal.exportCurrentPage('copy', 'content', 'annotated');
		node.isConnected = false;
		modal.closed = true;
		if (navigate) modal.textEl = { isConnected: false };
		await pending;
		assert.equal(encoded, navigate ? 0 : 1);
	}
});

test('a new popup copy supersedes the old popup even if its encoder finishes later', async () => {
	const source = Object.create(TextPopupModal.prototype);
	source.textEl = { isConnected: true };
	let resolveFirst;
	source.captureByScope = () => new Promise(resolve => { resolveFirst = resolve; });
	const old = source.exportCurrentPage('copy', 'content', 'clean');
	source.closed = true;
	source.textEl.isConnected = false;
	const next = Object.create(TextPopupModal.prototype);
	next.textEl = { isConnected: true };
	next.captureByScope = async () => { next.textEl = null; return { canvas: {} }; };
	await next.exportCurrentPage('copy', 'content', 'clean');
	let encoded = false;
	resolveFirst({ canvas: { toBlob(cb) { encoded = true; cb(new Blob()); } } });
	await old;
	assert.equal(encoded, false);
});
