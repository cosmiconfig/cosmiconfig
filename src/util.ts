import fs, { promises as fsp } from 'fs';
import { DirToSearch } from './types.js';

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
  if (result instanceof Promise) {
    // Async loads/searches cache their promise so concurrent callers share
    // one operation, but a rejection must not be cached: fixing a broken
    // config file and retrying should re-read it, matching the sync API
    // (where a throw is never cached). The identity check avoids evicting
    // a newer entry cached after this one was cleared.
    result.catch(() => {
      if (map.get(key) === result) {
        map.delete(key);
      }
    });
  }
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

/** @internal */
/* istanbul ignore next -- @preserve */
export async function isDirectory(path: string): Promise<boolean> {
  try {
    const stat = await fsp.stat(path);
    return stat.isDirectory();
  } catch (e) {
    if (e.code === 'ENOENT') {
      return false;
    }

    throw e;
  }
}

/** @internal */
/* istanbul ignore next -- @preserve */
export function isDirectorySync(path: string): boolean {
  try {
    const stat = fs.statSync(path);
    return stat.isDirectory();
  } catch (e) {
    if (e.code === 'ENOENT') {
      return false;
    }
    throw e;
  }
}
