import fs, { promises as fsp } from 'fs';
import path from 'path';
import { DirEntries, DirToSearch } from './types.js';

/**
 * @internal
 */
export function emplace<K, V>(map: Map<K, V>, key: K, fn: () => V): V {
  const cached = map.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const result = fn();
  map.set(key, result);
  return result;
}

// Computes the key under which a directory's search result is cached. The
// global config dir can coincide with a plain directory visited earlier in
// the same search (e.g. when the search starts inside it), so add a prefix
// to the key to prevent collisions.
/**
 * @internal
 */
export function getSearchCacheKey(dir: string | DirToSearch): string {
  const { path, isGlobalConfig } =
    typeof dir === 'string' ? { path: dir, isGlobalConfig: false } : dir;
  return `${isGlobalConfig ? 'global' : 'nonglobal'}:${path}`;
}

// Resolves property names or property paths defined with period-delimited
// strings or arrays of strings. Property names that are found on the source
// object are used directly (even if they include a period).
// Nested property names that include periods, within a path, are only
// understood in array paths.
/**
 * @internal
 */
export function getPropertyByPath(
  source: { [key: string]: unknown },
  path: string | Array<string>,
): unknown {
  if (
    typeof path === 'string' &&
    Object.prototype.hasOwnProperty.call(source, path)
  ) {
    return source[path];
  }

  const parsedPath = typeof path === 'string' ? path.split('.') : path;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return parsedPath.reduce((previous: any, key): unknown => {
    if (previous === undefined) {
      return previous;
    }
    return previous[key];
  }, source);
}

// UTF-16LE and UTF-16BE byte-order marks. A config file saved with one of
// these encodings (e.g. via PowerShell's default `Out-File` redirection on
// Windows) is not valid UTF-8, so it must be decoded accordingly instead of
// being passed through the UTF-8 path, which would otherwise produce garbage.
/** @internal */
export function decodeFileContent(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer);
  }
  if (buffer[0] === 0xfe && buffer[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buffer);
  }
  return buffer.toString('utf-8');
}

/** @internal */
export function removeUndefinedValuesFromObject(
  options: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== undefined),
  );
}

export function normalizeDirEntry(entry: string): string {
  return entry.normalize('NFC').toLowerCase();
}

export async function isDirectory(dirPath: string): Promise<boolean> {
  try {
    return (await fsp.stat(dirPath)).isDirectory();
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

export function isDirectorySync(dirPath: string): boolean {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

/** @internal */
/* istanbul ignore next -- @preserve */
export async function readDirectory(dirPath: string): Promise<DirEntries> {
  try {
    return new Set((await fsp.readdir(dirPath)).map(normalizeDirEntry));
  } catch (e) {
    if (e.code === 'ENOENT') {
      return null;
    }
    return undefined;
  }
}

/** @internal */
/* istanbul ignore next -- @preserve */
export function readDirectorySync(dirPath: string): DirEntries {
  try {
    return new Set(fs.readdirSync(dirPath).map(normalizeDirEntry));
  } catch (e) {
    if (e.code === 'ENOENT') {
      return null;
    }
    return undefined;
  }
}

/**
 * Returns the directory segments relative to `baseDir` when `targetDir` is
 * strictly inside `baseDir`, or `null` when it equals or lies outside it.
 * @internal
 */
export function getSubdirSegments(
  baseDir: string,
  targetDir: string,
): Array<string> | null {
  const relative = path.relative(baseDir, targetDir);
  if (
    relative === '' ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    return null;
  }
  return relative.split(path.sep);
}
