import type { Text } from '@codemirror/state';
import { scanBlockLines, type TextBlockRegion } from './blocks';

interface EditorBlocks {
	readonly lines: readonly string[];
	readonly regions: readonly Readonly<TextBlockRegion>[];
}

// CodeMirror Text is immutable. Both view plugins see the same document for a
// change, in either order. Weak keys let discarded revisions be collected.
const documents = new WeakMap<Text, EditorBlocks>();

export function editorBlocks(doc: Text): EditorBlocks {
	const cached = documents.get(doc);
	if (cached) return cached;

	const lines = doc.toString().split('\n');
	const blocks = { lines, regions: scanBlockLines(lines) };
	documents.set(doc, blocks);
	return blocks;
}
