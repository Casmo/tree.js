// Type-checks the ```ts / ```tsx blocks of a Markdown file (the README, the migration guide) against the
// package entry points (`@casmo/tree.js`, `/react`, `/effects`, `/styles/<name>`, resolved to src/ via
// tsconfig `paths`), each as if it were a module in a user's app.
import { resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');

export interface Snippet {
  line: number;
  lang: 'ts' | 'tsx';
  code: string;
}

/** The ```ts / ```tsx blocks of a Markdown text, with the line of their opening fence. */
export function snippets(markdown: string): Snippet[] {
  const found: Snippet[] = [];
  const fence = /^```(tsx?)\n([\s\S]*?)^```$/gm;
  for (const match of markdown.matchAll(fence)) {
    const line = markdown.slice(0, match.index).split('\n').length;
    found.push({ line, lang: match[1] as 'ts' | 'tsx', code: match[2]! });
  }
  return found;
}

/**
 * What a snippet may use without declaring it: the objects every three.js app already has.
 * Snippets that create their own `renderer`/`scene`/`camera` shadow these (they are modules).
 */
const AMBIENT = `
import type * as THREE from 'three/webgpu';
declare global {
  const renderer: THREE.WebGPURenderer;
  const scene: THREE.Scene;
  const camera: THREE.PerspectiveCamera;
}
export {};
`;

/** The type errors of the snippets, as `<file>:<line>: <message>` (`file` names the Markdown file). */
export function typeCheck(list: Snippet[], file: string): string[] {
  const configFile = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root);
  options.noEmit = true;
  options.moduleDetection = ts.ModuleDetectionKind.Force;
  options.noUnusedLocals = false;

  const files = new Map<string, string>();
  files.set(resolve(root, 'snippets/ambient.d.ts'), AMBIENT);
  const names = list.map((s) => {
    const name = resolve(root, `snippets/line-${s.line}.${s.lang}`);
    files.set(name, s.code);
    return name;
  });

  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, ...rest) => {
    const text = files.get(resolve(name));
    return text === undefined ? getSourceFile(name, version, ...rest) : ts.createSourceFile(name, text, version);
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => files.has(resolve(name)) || fileExists(name);
  const readFile = host.readFile.bind(host);
  host.readFile = (name) => files.get(resolve(name)) ?? readFile(name);

  const program = ts.createProgram([...files.keys()], options, host);
  return ts
    .getPreEmitDiagnostics(program)
    .filter((d) => d.file && files.has(resolve(d.file.fileName)))
    .map((d) => {
      const { line } = d.file!.getLineAndCharacterOfPosition(d.start ?? 0);
      const snippetLine = Number(/line-(\d+)/.exec(d.file!.fileName)![1]);
      return `${file}:${snippetLine + 1 + line}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`;
    })
    .concat(names.length === 0 ? [`${file} has no ts/tsx snippets`] : []);
}
