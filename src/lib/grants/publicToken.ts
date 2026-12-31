// Public page tokens. Server only: uses node:crypto.
//
// The raw token appears in the /p/[token] link and nowhere else. The database
// holds only its SHA-256 hex digest in project_publications.token_hash.

import { createHash, randomBytes } from 'crypto';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

/** 256 random bits, URL-safe. */
export function generatePublicToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashPublicToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Cheap shape check so malformed paths never reach the database. */
export function isWellFormedPublicToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export function publicPagePath(token: string): string {
  return `/p/${token}`;
}
