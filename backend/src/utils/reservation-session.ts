import { createHash, randomBytes } from 'node:crypto';

export function hashSessionToken(token: string): Buffer {
  return createHash('sha256').update(token, 'ascii').digest();
}

export function issueSessionToken(): string {
  return randomBytes(32).toString('base64url');
}
