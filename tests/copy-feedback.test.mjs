import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
	alias: { obsidian: new URL('./stubs/obsidian.mjs', import.meta.url).pathname },
});
const { copyCanvasToClipboard } = await jiti.import('../src/export.ts');
const { TextPopupModal } = await jiti.import('../src/modal.ts');
const { CopyFeedback } = await jiti.import('../src/copy-feedback.ts');

test('a stale PNG is rejected after encoding and before clipboard access', async () => {
	let finish;
	let current = true;
	const canvas = { toBlob(cb) { finish = cb; } };
	const copy = copyCanvasToClipboard(canvas, () => current);
	current = false;
	finish(new Blob(['PNG']));
	await copy; // Accessing the system clipboard would fail in this test environment.
});

test('a repeated click does not start a second encoder and the next item gets its turn', async () => {
	const modal = Object.create(TextPopupModal.prototype);
	const first = { isConnected: true }, second = { isConnected: true };
	const calls = [];
	let release;
	modal.captureByScope = (_, node, mode) => {
		calls.push([node, mode]);
		return new Promise(resolve => { release = () => resolve({ canvas: {} }); });
	};
	modal.textEl = first;
	const original = modal.exportCurrentPage('copy', 'content', 'annotated');
	await modal.exportCurrentPage('copy', 'content', 'annotated');
	modal.textEl = second;
	await modal.exportCurrentPage('copy', 'content', 'clean');
	await modal.exportCurrentPage('copy', 'content', 'clean');
	assert.equal(calls.length, 1);
	release();
	await original;
	assert.equal(calls.length, 2);
	assert.equal(calls[1][0], second);
	assert.equal(calls[1][1], 'clean');
	second.isConnected = false;
	release();
	await Promise.resolve();
	assert.equal(modal.exporting, null);
});

test('feedback resets on navigation and after the success indicator expires', () => {
	let timer;
	const button = {
		dataset: {}, setAttribute() {}, removeAttribute() {},
		win: { setTimeout(fn) { timer = fn; return 1; }, clearTimeout() { timer = null; } },
	};
	const feedback = new CopyFeedback(button);
	feedback.update(true);
	feedback.busy();
	assert.equal(button.disabled, true);
	assert.equal(button.dataset.icon, 'loader');
	feedback.success(true);
	assert.equal(button.disabled, false);
	assert.equal(button.dataset.icon, 'check');
	timer();
	assert.equal(button.dataset.icon, 'copy');
	feedback.success(false);
	feedback.reset();
	assert.equal(timer, null);
	assert.equal(button.dataset.icon, 'copy');
});
