import assert from 'node:assert/strict';
import test from 'node:test';
import { Text } from '@codemirror/state';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { editorBlocks } = await jiti.import('../src/editor-blocks.ts');
const { parseDiagramIndex } = await jiti.import('../src/compare-fences.ts');
const { scanTextBlocks } = await jiti.import('../src/blocks.ts');

const source = ['## Flow', '', '> Quote', '', '~~~mermaid', 'graph TD', '~~~', '', '~~~puml', 'A -> B', '~~~'];

for (const first of ['quotes', 'diagrams']) {
	test('one document read when ' + first + ' run first, including title lookup', () => {
		const doc = Text.of(source);
		let reads = 0;
		const original = doc.toString.bind(doc);
		doc.toString = () => { reads++; return original(); };
		const before = first === 'quotes' ? editorBlocks(doc) : null;
		const index = parseDiagramIndex(doc);
		const blocks = editorBlocks(doc);
		if (before) assert.equal(blocks, before);
		assert.deepEqual(blocks.regions, scanTextBlocks(source.join('\n')));
		assert.equal(index.titleFor(index.fences[1], () => null), 'Flow · 图 2');
		assert.equal(reads, 1);
	});
}

test('separate documents, edits, and undo keep independent regions and numbering', () => {
	const original = Text.of(source);
	const before = editorBlocks(original);
	const changed = original.replace(original.line(5).from, original.line(9).from, Text.of(['> New', '']));
	const other = Text.of(source.map(line => line.replace('Flow', 'Next')));
	assert.equal(other.length, original.length);
	assert.notEqual(editorBlocks(other), before);
	assert.deepEqual(editorBlocks(changed).regions.map(r => r.kind), ['quote', 'quote', 'code']);
	for (const [doc, title] of [[changed, 'Flow'], [other, 'Next · 图 2'], [original, 'Flow · 图 2']]) {
		const index = parseDiagramIndex(doc);
		assert.equal(index.titleFor(index.fences.at(-1), () => null), title);
	}
	assert.equal(editorBlocks(original), before);
	assert.deepEqual(before.regions.map(r => r.kind), ['quote', 'code', 'code']);
});
