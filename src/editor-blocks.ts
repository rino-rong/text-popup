import type { ViewUpdate } from '@codemirror/view';
import type { Text } from '@codemirror/state';
import { scanBlockLines, type TextBlockRegion } from './blocks';

interface EditorBlocks {
	readonly lines: readonly string[];
	readonly regions: readonly Readonly<TextBlockRegion>[];
}

// CodeMirror Text is immutable. Both view plugins see the same document for a
// change, in either order. Weak keys let discarded revisions be collected.
const documents = new WeakMap<Text, EditorBlocks>();

export type BlockUpdate = Pick<ViewUpdate, 'startState' | 'changes'>;

// Restrict reuse to unindented prose. An initial letter rules out list markers,
// headings and block openers; tables and embeds can start mid-line.
function plainLine(text: string): boolean {
	return /^\p{L}/u.test(text) && !text.includes('|') && !text.includes('![');
}

function updateProse(doc: Text, { startState, changes }: BlockUpdate): EditorBlocks | undefined {
	const previous = startState.doc;
	const cached = documents.get(previous);
	if (!cached || changes.empty || previous.lines !== doc.lines) return;

	// Bound all edits, including multi-cursor changes, in the old document.
	let first = previous.length;
	let last = 0;
	changes.iterChangedRanges((from, to) => {
		first = Math.min(first, from);
		last = to;
	});
	const line = previous.lineAt(first);
	if (last > line.to || !plainLine(line.text)) return;
	const index = line.number - 1;
	const next = doc.line(line.number).text;
	if (!plainLine(next)) return;
	// Even prose inside a fence or HTML block contributes to its raw source.
	if (cached.regions.some(r => r.startLine <= index && index <= r.endLine)) return;

	// Keep the previous revision immutable. Setext titles need the new line,
	// and diagram offsets are still derived from the current CodeMirror Text.
	const lines = cached.lines.slice();
	lines[index] = next;
	return { lines, regions: cached.regions };
}

export function editorBlocks(doc: Text, update?: BlockUpdate): EditorBlocks {
	const cached = documents.get(doc);
	if (cached) return cached;

	const updated = update && updateProse(doc, update);
	if (updated) {
		documents.set(doc, updated);
		return updated;
	}

	const lines = doc.toString().split('\n');
	const blocks = { lines, regions: scanBlockLines(lines) };
	documents.set(doc, blocks);
	return blocks;
}
