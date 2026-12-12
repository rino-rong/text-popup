import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { inkTransform } = await createJiti(import.meta.url).import('../src/ink-export.ts');
const base = { a: 1, b: 0, c: 0, d: 1, e: 40, f: 50 };

test('pan, zoom and scrolling do not move ink in the exported image', () => {
	const original = { left: 20, top: 25, width: 300, height: 100 };
	const moved = { left: -260, top: -110, width: 600, height: 200 };
	const scaled = { ...base, a: 2, d: 2, e: -220, f: -60 };
	assert.deepEqual(inkTransform(original, base, 900, 300), [3, 0, 0, 3, 60, 75]);
	assert.deepEqual(inkTransform(moved, scaled, 900, 300), inkTransform(original, base, 900, 300));
});

test('an anchor inside a resized table maps independently along each axis', () => {
	const box = { left: 20, top: 25, width: 300, height: 100 };
	const matrix = { ...base, a: 0.5, d: 2, b: 0.25, c: 0.5 };
	assert.deepEqual(inkTransform(box, matrix, 600, 400), [1, 1, 1, 8, 40, 100]);
});

test('unavailable geometry cannot silently produce an empty export', () => {
	const box = { left: 0, top: 0, width: 300, height: 130 };
	assert.throws(() => inkTransform({ ...box, width: 0 }, base, 300, 130));
	assert.throws(() => inkTransform(box, base, 0, 0));
});
