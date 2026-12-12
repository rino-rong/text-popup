import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState, Text } from '@codemirror/state';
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

test('a prose edit reuses regions, moves later diagrams and refreshes a Setext title', () => {
	const state = EditorState.create({ doc: ['旧名', '===', '', ...source.slice(2)].join('\n') });
	const before = editorBlocks(state.doc);
	const oldIndex = parseDiagramIndex(state.doc);
	const tr = state.update({ changes: { from: 0, to: 2, insert: '新标题' } });
	const doc = tr.newDoc;
	const original = doc.toString.bind(doc);
	doc.toString = () => assert.fail('plain edits must not read the full document');
	const index = parseDiagramIndex(doc, tr);
	const after = editorBlocks(doc);
	assert.equal(after.regions, before.regions);
	assert.equal(before.lines[0], '旧名');
	assert.deepEqual(after.lines, original().split('\n'));
	assert.equal(index.fences[1].start, oldIndex.fences[1].start + 1);
	assert.equal(index.titleFor(index.fences[1], () => null), '新标题 · 图 2');
	assert.equal(oldIndex.titleFor(oldIndex.fences[1], () => null), '旧名 · 图 2');
});

test('typing, replacing and deleting on one prose line keeps both consumers in sync', () => {
	let state = EditorState.create({ doc: ['正文', ...source].join('\n') });
	const initial = editorBlocks(state.doc);
	for (const text of ['输入正文', 'Text', 'Te', '编辑中的正文']) {
		const tr = state.update({ changes: { from: 0, to: state.doc.line(1).to, insert: text } });
		const next = editorBlocks(tr.newDoc, tr);
		assert.equal(next.regions, initial.regions);
		assert.equal(next.lines[0], text);
		assert.deepEqual(parseDiagramIndex(tr.newDoc).fences, parseDiagramIndex(Text.of(next.lines)).fences);
		state = tr.state;
	}
});

test('structural changes and prose inside blocks match a fresh scan', () => {
	for (const [lines, at, text] of [
		[['Hello', 'World'], 1, '> quote'],
		[['Hello', 'World'], 1, 'Hello ![[p.png]]'],
		[['Hello', 'World'], 1, 'A ![alt](img.png)'],
		[['A', '|---|---|', 'X | Y'], 1, 'A | B'],
		[['Hello', '    ~~~puml', '    ~~~'], 1, '- List'],
		[['Body', '~~~', 'trailing'], 1, '~~~mermaid'],
		[['A', '> quote'], 1, 'A\nMore'],
		[['Heading', 'A|B', '-|-'], 1, '# Heading'],
		[['~~~puml', 'A -> B', '~~~'], 2, 'C -> D'],
		[['<div>', 'Body', '</div>'], 2, 'New body'],
		[['$$', 'x', 'y', '$$'], 2, 'x$$'],
		[['Text ![[x.png]]'], 1, 'Text'],
	]) {
		const state = EditorState.create({ doc: lines.join('\n') });
		const before = editorBlocks(state.doc);
		const { from, to } = state.doc.line(at);
		const tr = state.update({ changes: { from, to, insert: text } });
		const after = editorBlocks(tr.newDoc, tr);
		assert.notEqual(after.regions, before.regions);
		assert.deepEqual(after.regions, scanTextBlocks(tr.newDoc.toString()));
		assert.deepEqual(after.lines, tr.newDoc.toString().split('\n'));
	}
});

test('multiple changed lines cannot reuse stale blocks even with the same line count', () => {
	const state = EditorState.create({ doc: 'Alpha\nBeta\nGamma' });
	editorBlocks(state.doc);
	const tr = state.update({ changes: [{ from: 1, insert: 'a' }, { from: 6, insert: '> ' }] });
	const result = editorBlocks(tr.newDoc, tr);
	assert.deepEqual(result.regions, scanTextBlocks(tr.newDoc.toString()));
	assert.deepEqual(result.lines, ['Aalpha', '> Beta', 'Gamma']);
});
