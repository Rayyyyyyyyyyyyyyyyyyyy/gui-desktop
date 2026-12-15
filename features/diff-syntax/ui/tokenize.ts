// Pure syntax tokenizer for the diff viewer: one rule table per grammar, sticky regexes, no DOM.
// A grammar is { rules, states }: rules run in the plain state; a rule with push enters states[push] until a rule with pop.
import type { TextRange } from '../../../public/diffmodel.ts';

interface Rule { re: RegExp; cls?: string; push?: string; pop?: boolean }
interface Grammar { rules: Rule[]; states: Record<string, Rule[]> }

const MAX_LINE = 2000; // shortcut: longer lines (minified files) get no colours; raise the cap if they matter.

const kw = (words: string): Rule => ({ re: new RegExp(`\\b(?:${words.trim().split(/\s+/).join('|')})\\b`, 'y'), cls: 'tk-keyword' });
const str = (q: string): Rule => ({ re: new RegExp(`${q}(?:[^${q}\\\\]|\\\\.)*${q}?`, 'y'), cls: 'tk-string' });
const line = (open: string): Rule => ({ re: new RegExp(`${open}.*`, 'y'), cls: 'tk-comment' });
// A multi-line state: the closing match pops, otherwise the rest of the line stays in the state.
const until = (close: string, cls: string): Rule[] => [{ re: new RegExp(`.*?${close}`, 'y'), cls, pop: true }, { re: /.+/y, cls }];

const NUM = { re: /(?:0x[\da-f_]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?)[a-z%]*/iy, cls: 'tk-number' };
const OP = { re: /[{}()[\];,.:=+\-*%<>!&|^~?]+|\//y, cls: 'tk-op' };
const TYPE = { re: /[A-Z][\w$]*/y, cls: 'tk-type' };
const IDENT = { re: /[A-Za-z_$][\w$]*/y }; // plain words: skipped whole, so keywords only match at word starts
const WS = { re: /\s+/y };
const BLOCK = { re: /\/\*/y, cls: 'tk-comment', push: 'block-comment' };
const BLOCK_STATE = { 'block-comment': until('\\*/', 'tk-comment') };

const cLike = (words: string, extra: Rule[] = []): Grammar => ({
  rules: [BLOCK, line('//'), ...extra, str('"'), str("'"), NUM, kw(words), TYPE, IDENT, OP, WS],
  states: BLOCK_STATE,
});

const GRAMMARS: Record<string, Grammar> = {
  js: {
    rules: [BLOCK, line('//'), { re: /`/y, cls: 'tk-string', push: 'template' }, str("'"), str('"'), NUM,
      kw(`break case catch class const continue debugger default delete do else export extends finally for function if import in
        instanceof let new return super switch this throw try typeof var void while with yield async await of static true false null
        undefined interface type enum implements private protected public readonly declare namespace abstract as from keyof`),
      TYPE, IDENT, OP, WS],
    states: { ...BLOCK_STATE, template: until('(?<!\\\\)(?:\\\\\\\\)*`', 'tk-string') },
  },
  json: { rules: [str('"'), NUM, kw('true false null'), OP, WS], states: {} },
  css: {
    rules: [BLOCK, str('"'), str("'"), { re: /@[\w-]+|!important/y, cls: 'tk-keyword' },
      { re: /-?[A-Za-z][\w-]*(?=\s*:(?![^;{]*\{))/y, cls: 'tk-attr' }, NUM, { re: /[\w-]+/y }, OP, WS],
    states: BLOCK_STATE,
  },
  html: {
    rules: [{ re: /<!--/y, cls: 'tk-comment', push: 'html-comment' }, { re: /<\/?|\/?>/y, cls: 'tk-op' },
      { re: /(?<=<\/?)[A-Za-z][\w-]*/y, cls: 'tk-tag' }, { re: /[A-Za-z_:][\w:.-]*(?=\s*=)/y, cls: 'tk-attr' },
      { re: /(?<==\s*)(?:"[^"]*"?|'[^']*'?)/y, cls: 'tk-string' }, { re: /[\w-]+/y }, WS],
    states: { 'html-comment': until('-->', 'tk-comment') },
  },
  md: {
    rules: [{ re: /^#{1,6}(?:\s.*)?$/y, cls: 'tk-heading' }, { re: /^\s*(?:```|~~~).*/y, cls: 'tk-keyword' },
      { re: /`[^`]*`/y, cls: 'tk-string' }, { re: /[^`]+/y }],
    states: {},
  },
  py: {
    rules: [{ re: /[rbuf]{0,2}"""/iy, cls: 'tk-string', push: 'triple-dq' }, { re: /[rbuf]{0,2}'''/iy, cls: 'tk-string', push: 'triple-sq' },
      { re: /[rbuf]{0,2}"(?:[^"\\]|\\.)*"?/iy, cls: 'tk-string' }, { re: /[rbuf]{0,2}'(?:[^'\\]|\\.)*'?/iy, cls: 'tk-string' },
      line('#'), NUM,
      kw(`False None True and as assert async await break class continue def del elif else except finally for from global if import
        in is lambda nonlocal not or pass raise return try while with yield self`),
      IDENT, OP, WS],
    states: { 'triple-dq': until('"""', 'tk-string'), 'triple-sq': until("'''", 'tk-string') },
  },
  go: cLike(`break case chan const continue default defer else fallthrough for func go goto if import interface map package range
    return select struct switch type var true false nil iota`, [{ re: /`[^`]*`?/y, cls: 'tk-string' }]),
  java: cLike(`abstract assert boolean break byte case catch char class const continue default do double else enum extends final
    finally float for goto if implements import instanceof int interface long native new package private protected public return
    short static strictfp super switch synchronized this throw throws transient try void volatile while var record true false null`),
  kt: cLike(`as break class continue do else false for fun if in interface is null object package return super this throw true try
    typealias typeof val var when while by catch constructor init companion data enum override private protected public internal
    open sealed suspend lateinit import`),
  sh: {
    rules: [{ re: /(?<!\S)#.*/y, cls: 'tk-comment' }, str('"'), { re: /'[^']*'?/y, cls: 'tk-string' },
      { re: /\$(?:\{[^}]*\}?|\w+|[@#?$!*-])/y, cls: 'tk-attr' },
      kw('if then else elif fi for while until do done case esac function in select return local export'),
      { re: /[\w-]+/y }, WS],
    states: {},
  },
};

const EXT: Record<string, string> = {
  js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', tsx: 'js', mts: 'js', cts: 'js', json: 'json', css: 'css', html: 'html',
  htm: 'html', md: 'md', markdown: 'md', py: 'py', go: 'go', java: 'java', kt: 'kt', kts: 'kt', sh: 'sh', bash: 'sh', zsh: 'sh',
};

// Range[][] ({ start, end, cls }) for one block of consecutive lines of path, starting in the plain state.
export function tokenize(path: string, lines: string[]): TextRange[][] {
  const g = GRAMMARS[EXT[path.slice(path.lastIndexOf('.') + 1).toLowerCase()]];
  if (!g) return lines.map(() => []);
  let state: string | null = null;
  return lines.map((text) => {
    const out: TextRange[] = [];
    if (text.length > MAX_LINE) return out;
    for (let i = 0; i < text.length;) {
      const rule = (state ? g.states[state] : g.rules).find((r) => { r.re.lastIndex = i; return r.re.test(text) && r.re.lastIndex > i; });
      if (!rule) { i++; continue; }
      const end = rule.re.lastIndex, last = out.at(-1);
      if (rule.cls && last?.end === i && last.cls === rule.cls) last.end = end;
      else if (rule.cls) out.push({ start: i, end, cls: rule.cls });
      if (rule.push) state = rule.push;
      if (rule.pop) state = null;
      i = end;
    }
    return out;
  });
}
