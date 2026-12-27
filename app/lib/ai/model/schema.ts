/**
 * JSON in and out of a question: the portable form of a schema, the words that ask for it where no field does, and
 * the reading of what comes back.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonObject, type JsonValue } from '#app/lib/json';
import { FORBIDDEN_KEYWORDS, type JsonAsk, type PortableSchema } from './port';

const FORBIDDEN: ReadonlySet<string> = new Set(FORBIDDEN_KEYWORDS);
const objectSchema = z.record(z.string(), jsonValueSchema);

export function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return value instanceof Object && !Array.isArray(value);
}

/** The first thing in a schema that some provider refuses, or null. 'path' says where it stands. */
function faultIn(node: JsonObject, path: string): string | null {
  const forbidden = Object.keys(node).find((key) => FORBIDDEN.has(key));
  if (forbidden !== undefined) return `"${forbidden}" at ${path}`;
  if (isJsonObject(node['properties'])) return faultInObject({ node, properties: node['properties'], path });
  if (node['type'] === 'object') return `an object without properties at ${path}`;
  if (isJsonObject(node['items'])) return faultIn(node['items'], path + '[]');
  if (Array.isArray(node['anyOf'])) return firstFault(node['anyOf'].filter(isJsonObject).map((option, index) => ({ node: option, path: `${path}|${index}` })));
  return null;
}

function faultInObject({ node, properties, path }: { node: JsonObject; properties: JsonObject; path: string }): string | null {
  if (node['additionalProperties'] !== false) return `an open object at ${path}`;
  const required = new Set(Array.isArray(node['required']) ? node['required'] : []);
  const optional = Object.keys(properties).find((name) => !required.has(name));
  if (optional !== undefined) return `the optional field "${optional}" at ${path}`;
  return firstFault(Object.entries(properties).flatMap(([name, child]) => (isJsonObject(child) ? [{ node: child, path: `${path}.${name}` }] : [])));
}

function firstFault(children: readonly { node: JsonObject; path: string }[]): string | null {
  for (const child of children) {
    const fault = faultIn(child.node, child.path);
    if (fault !== null) return fault;
  }
  return null;
}

/**
 * The schema as every provider takes it. It throws on one that some provider would refuse, because the learner
 * would otherwise be the first to find out.
 */
export function portableSchema(schema: z.ZodType): PortableSchema {
  const { $schema: _dialect, ...written } = objectSchema.parse(JSON.parse(JSON.stringify(z.toJSONSchema(schema))));
  if (written['type'] !== 'object') throw new Error('A schema for a model needs an object at its root.');
  const fault = faultIn(written, '$');
  if (fault !== null) throw new Error('Not every provider takes this schema: ' + fault + '.');
  return { ...written, type: 'object' };
}

/** The name of a step as a name of a schema: letters, digits and "_" only. */
export function schemaName(purpose: string): string {
  return purpose.replaceAll(/\W/gu, '_');
}

/** The system text of a question whose schema no field carries, or whose server does not show it to the model. */
export function systemWithSchema(system: string, { schema }: JsonAsk): string {
  return `${system}\n\nAnswer with one JSON object and nothing else. It has to fit this JSON schema:\n${JSON.stringify(schema)}`;
}

/** Without the code fence that some models put around their JSON. */
export function withoutFence(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*|\s*```$/giu, '');
}

/** null: no JSON, or not this JSON. The caller says what that means. */
export function readJson<Value>(schema: z.ZodType<Value>, text: string): Value | null {
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}
