export interface CursorPayload {
  v: Array<string | number>;
}

export function encodeCursor(values: Array<string | number>): string {
  const payload: CursorPayload = { v: values };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined | null): Array<string | number> | null {
  if (!cursor || !cursor.trim()) return null;
  try {
    const raw = Buffer.from(cursor.trim(), 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<CursorPayload>;
    if (!Array.isArray(parsed.v) || parsed.v.length === 0) return null;
    return parsed.v;
  } catch {
    return null;
  }
}
