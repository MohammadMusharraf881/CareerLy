/**
 * Safely translates SQLite-style parameterized SQL (? placeholders, INSERT OR IGNORE)
 * into PostgreSQL-compatible SQL ($1, $2, ... placeholders, ON CONFLICT DO NOTHING).
 * Leaves text inside single-quoted SQL string literals completely untouched.
 */
export function convertPlaceholdersToPg(sql: string): string {
  let out = '';
  let paramIndex = 1;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        // Escaped single quote inside string literal ('')
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === '?' && !inSingleQuote) {
      out += `$${paramIndex++}`;
      continue;
    }

    out += ch;
  }

  return out;
}

export function translateSqliteToPostgres(sql: string): string {
  let converted = sql.trim();

  // Translate INSERT OR IGNORE INTO ... -> INSERT INTO ... ON CONFLICT DO NOTHING
  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO\s+/i.test(converted)) {
    converted = converted.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO\s+/i, 'INSERT INTO ');
    converted = converted.replace(/;\s*$/, '');
    if (!/\bON\s+CONFLICT\b/i.test(converted)) {
      converted = `${converted} ON CONFLICT DO NOTHING`;
    }
  }

  return convertPlaceholdersToPg(converted);
}
