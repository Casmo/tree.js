// The Tree Editor's state as these specs read it: they design Trees unless they say otherwise
// (the editor's state holds a Plant Definition of any Habit).
import type { EditorState } from '../editor/src/store';
import type { TreeDefinition } from '../src/index';

export type TreeEditorState = Omit<EditorState, 'definition'> & { definition: TreeDefinition };
