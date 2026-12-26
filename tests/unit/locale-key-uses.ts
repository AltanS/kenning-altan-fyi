/**
 * Which keys of the copy a source file names, read from its syntax. No module is evaluated.
 *
 * A key belongs to the namespace of its own "useTranslation" or "TFunction", so the same
 * name in two parts of one file is not mixed up. Everything else is "common", as in i18next.
 */
import { parseSync, Visitor, type ESTree } from 'vite';

/** The namespaces a translator looks in, by the name it has in the file. */
type Translators = Map<string, readonly string[]>;

export interface KeyUses {
  /** What a translator is asked for, each with the namespaces it may be in. */
  asked: { key: string; namespaces: readonly string[] }[];
  /** The fixed start of each key that is built, such as "word:pos.". One per namespace. */
  built: string[];
  /** Every text of the file. A key that waits in a table is among them. */
  texts: Set<string>;
  /** The start of every template of the file, for a key that is built far from its translator. */
  templates: Set<string>;
  /** The namespaces of the translators in the file. Empty in a file that only holds a table of keys. */
  namespaces: Set<string>;
}

/** These take the language first, and a key that may name its namespace. */
const STATIC_TRANSLATORS: ReadonlySet<string> = new Set(['documentTitle', 'metaTitle', 'translateStatic']);

const namesIn = (source: string): string[] => [...source.matchAll(/'(\w+)'/g)].map((match) => match[1] ?? '');
const orCommon = (names: string[]): string[] => (names.length === 0 ? ['common'] : names);

/** "t: TFunction<'word'>" or "t: ReturnType<typeof useTranslation<'word'>>['t']", in a parameter or a type. */
function annotatedTranslators(source: string): Translators {
  const found = source.matchAll(/(\w+): (?:TFunction|ReturnType<typeof useTranslation)(?:<([^>]*)>)?/g);
  return new Map([...found].map(([, name = '', names = '']) => [name, orCommon(namesIn(names))]));
}

/** "const { t: tCommon } = useTranslation(['states', 'common'])", as the names it makes. */
function madeTranslators(node: ESTree.VariableDeclarator, source: string): Translators {
  const isTranslation = node.init?.type === 'CallExpression' && source.startsWith('useTranslation(', node.init.start);
  if (!isTranslation || node.id.type !== 'ObjectPattern') return new Map();
  const namespaces = orCommon(namesIn(source.slice(node.init?.start, node.init?.end)));
  const names = /\bt(?:: (\w+))?/.exec(source.slice(node.id.start, node.id.end));
  return names === null ? new Map() : new Map([[names[1] ?? 't', namespaces]]);
}

/** The keys an argument can be: both sides of a condition count. */
function endsOf(node: ESTree.Argument): ESTree.Argument[] {
  if (node.type === 'ConditionalExpression') return [...endsOf(node.consequent), ...endsOf(node.alternate)];
  return [node];
}

const startOf = (node: ESTree.TemplateLiteral): string => node.quasis[0]?.value.cooked ?? '';

export function keyUses(file: string, source: string): KeyUses {
  const { program } = parseSync(file, source);
  const annotated = annotatedTranslators(source);
  const scopes: Translators[] = [annotated];
  const uses: KeyUses = {
    asked: [],
    built: [],
    texts: new Set(),
    templates: new Set(),
    namespaces: new Set([...annotated.values()].flat()),
  };
  const open = (): void => void scopes.push(new Map());
  const close = (): void => void scopes.pop();

  const namespacesOf = (callee: ESTree.Expression): readonly string[] | null => {
    const name = source.slice(callee.start, callee.end).split('.').at(-1) ?? '';
    if (STATIC_TRANSLATORS.has(name) || name.startsWith('requestT(')) return ['common'];
    const known = scopes.findLast((scope) => scope.has(name))?.get(name);
    return known ?? (name === 't' ? ['common'] : null);
  };

  new Visitor({
    FunctionDeclaration: open,
    'FunctionDeclaration:exit': close,
    FunctionExpression: open,
    'FunctionExpression:exit': close,
    ArrowFunctionExpression: open,
    'ArrowFunctionExpression:exit': close,
    VariableDeclarator(node) {
      for (const [name, namespaces] of madeTranslators(node, source)) {
        scopes.at(-1)?.set(name, namespaces);
        for (const namespace of namespaces) uses.namespaces.add(namespace);
      }
    },
    CallExpression(node) {
      const namespaces = namespacesOf(node.callee);
      if (namespaces === null) return;
      const isStatic = STATIC_TRANSLATORS.has(source.slice(node.callee.start, node.callee.end));
      const argument = node.arguments[isStatic ? 1 : 0];
      for (const end of argument === undefined ? [] : endsOf(argument)) {
        if (end.type === 'Literal') uses.asked.push({ key: String(end.value), namespaces });
        if (end.type !== 'TemplateLiteral') continue;
        const start = startOf(end);
        uses.built.push(start.includes(':') ? start : `${namespaces[0]}:${start}`);
      }
    },
    Literal(node) {
      uses.texts.add(String(node.value));
    },
    TemplateLiteral(node) {
      uses.templates.add(startOf(node));
    },
  }).visit(program);
  return uses;
}
