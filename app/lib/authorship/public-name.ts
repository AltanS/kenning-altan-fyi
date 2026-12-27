/**
 * The name that a reader may put on a course they share, and the one check on its shape.
 *
 * Pure, because the form and the server check the same thing.
 */
import { z } from 'zod';

import { APP_NAME } from '#app/lib/app-name';

/** The shortest and longest a public name may be, measured after trimming. */
export const PUBLIC_NAME_MIN_CHARS = 2;
export const PUBLIC_NAME_MAX_CHARS = 32;

/**
 * Letters, digits, spaces, and the small set of punctuation a display name
 * needs. No control characters.
 *
 * `\p{L}` and `\p{N}` are any script, so "Jörg" and "Müller" pass.
 */
const ALLOWED_CHARACTERS = /^[\p{L}\p{N} _.-]+$/u;

/**
 * Words nobody may take as their own display name, because each one reads as
 * an authority this product does not hand out. Folded once, below, alongside
 * the product's own name.
 */
const RESERVED_WORDS = [
  'admin',
  'administrator',
  'moderator',
  'operator',
  'support',
  'staff',
  'system',
  'official',
  'anonymous',
  'unknown',
  'null',
  'undefined',
  'root',
  'owner',
] as const;

/** The form a name is compared in, so that "ADMIN " is the reserved word too. */
function foldPublicName(raw: string): string {
  return raw.trim().toLowerCase();
}

/** The reserved list, folded once at module load so every check is a single lookup. */
const RESERVED_FOLDED = new Set<string>([...RESERVED_WORDS.map(foldPublicName), foldPublicName(APP_NAME)]);

/** The shape check: trimmed, within bounds, and drawn from the allowed character set. */
const publicNameSchema = z
  .string()
  .trim()
  .min(PUBLIC_NAME_MIN_CHARS)
  .max(PUBLIC_NAME_MAX_CHARS)
  .regex(ALLOWED_CHARACTERS);

/**
 * The trimmed, validated name, or `null` when it is not one.
 *
 * @param raw whatever the form field carried.
 * @returns the trimmed (never folded) form on success, or `null` when the
 *   shape is wrong or the folded form is reserved.
 */
export function parsePublicName(raw: string): string | null {
  const parsed = publicNameSchema.safeParse(raw);
  if (!parsed.success) return null;
  if (RESERVED_FOLDED.has(foldPublicName(parsed.data))) return null;
  return parsed.data;
}
