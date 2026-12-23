/**
 * Matches a branch or tag against the patterns GitHub's filters take, of
 * which only the wildcards `*` and `**` are read. Pure.
 *
 * @module
 */

/** A pattern with nothing special in it but `*` and `**`. */
export const plainPattern = /^(?!!)[^\s?[\]]+$/;

/**
 * Turn a pattern into a regular expression with a group per wildcard: `*`
 * matches within one path segment, and `**` across them.
 *
 * @param pattern - A {@link plainPattern}.
 * @returns The expression, for a whole branch or tag name.
 */
export const refPattern = (pattern: string): RegExp =>
  new RegExp(
    `^${pattern
      .replace(/[.+^${}()|\\]/g, String.raw`\$&`)
      .replace(/\*+/g, (w) => (w === '*' ? '([^/]*)' : '(.*)'))}$`,
  );
