import { MapMode, StateEffect, StateField, type EditorState } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';

// The widget owns only its wrapper. The preview panel (and its image) can move
// between this wrapper and the sidebar without replacing the editor or image.
class PreviewSlot extends WidgetType {
 constructor(readonly pane: HTMLElement) { super(); }
 eq(other: PreviewSlot) { return other.pane === this.pane; }
 toDOM(view: EditorView) {
  const slot = view.dom.ownerDocument.createElement('div');
  slot.className = 'tp-compare-slot';
  slot.contentEditable = 'false';
  slot.append(this.pane);
  return slot;
 }
}
interface Anchor { start: number; end: number; pane: HTMLElement }
interface InlinePreview { anchor: Anchor | null; decorations: DecorationSet }
export const setInlinePreview = StateEffect.define<Anchor | null>();
function decorate(state: EditorState, anchor: Anchor | null): InlinePreview {
 const head = state.selection.main.head;
 // In Live Preview the native diagram takes over when the caret leaves its
 // fence. Source mode has no native diagram, so retain the inline preview.
 const show = anchor && (!state.field(editorLivePreviewField, false) ||
  (head >= anchor.start && head <= anchor.end));
 return { anchor, decorations: show && anchor
  ? Decoration.set([Decoration.widget({widget: new PreviewSlot(anchor.pane), block: true, side: 1}).range(anchor.end)])
  : Decoration.none };
}
export const inlinePreviewField = StateField.define<InlinePreview>({
 create: () => ({anchor: null, decorations: Decoration.none}),
 update(prev,tr) {
  let a=prev.anchor;
  if(a && tr.docChanged) {
   const start=tr.changes.mapPos(a.start,1,MapMode.TrackAfter);
   const end=tr.changes.mapPos(a.end,-1,MapMode.TrackBefore);
   a=start===null||end===null||end<start?null:{...a,start,end};
  }
  for(const e of tr.effects) if(e.is(setInlinePreview)) a=e.value;
  if(!a&&!prev.anchor)return prev;
  return decorate(tr.state,a);
 },
 provide: field=>EditorView.decorations.from(field,value=>value.decorations),
});
