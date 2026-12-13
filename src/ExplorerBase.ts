import envPaths from 'env-paths';
import os from 'os';
import path from 'path';
import {
  AsyncCache,
  Cache,
  Config,
  CosmiconfigResult,
  InternalOptions,
  InternalOptionsSync,
  DirToSearch,
} from './types.js';
import { getPropertyByPath } from './util.js';

/**
 * @internal
 */
export interface ResolvedImport {
  fullPath: string;
  required: boolean;
}

function toImportOptions(entry: unknown): {
  file?: unknown;
  required?: unknown;
} {
  if (typeof entry === 'string') {
    return { file: entry };
  }
  return typeof entry === 'object' && entry !== null ? entry : {};
}

/**
 * A missing file only fails the import if the import is marked as required.
 *
 * @internal
 */
export function isSkippableImportError(
  error: NodeJS.ErrnoException,
  required: boolean,
): boolean {
  return !required && error.code === 'ENOENT';
}

/**
 * @internal
 */
export abstract class ExplorerBase<
  T extends InternalOptions | InternalOptionsSync,
> {
  #loadingMetaConfig = false;

  protected readonly config: T;
  protected readonly loadCache?: T extends InternalOptionsSync
    ? Cache
    : AsyncCache;
  protected readonly searchCache?: T extends InternalOptionsSync
    ? Cache
    : AsyncCache;

  public constructor(options: Readonly<T>) {
    this.config = options;
    if (options.cache) {
      this.loadCache = new Map();
      this.searchCache = new Map();
    }
    this.#validateConfig();
  }

  protected set loadingMetaConfig(value: boolean) {
    this.#loadingMetaConfig = value;
  }

  #validateConfig(): void {
    const config = this.config;

    for (const place of config.searchPlaces) {
      const extension = path.extname(place);
      const loader =
        this.config.loaders[extension || 'noExt'] ??
        this.config.loaders['default'];
      if (loader === undefined) {
        throw new Error(
          `Missing loader for ${getExtensionDescription(place)}.`,
        );
      }
      if (typeof loader !== 'function') {
        throw new Error(
          `Loader for ${getExtensionDescription(
            place,
          )} is not a function: Received ${typeof loader}.`,
        );
      }
    }
  }

  public clearLoadCache(): void {
    if (this.loadCache) {
      this.loadCache.clear();
    }
  }

  public clearSearchCache(): void {
    if (this.searchCache) {
      this.searchCache.clear();
    }
  }

  public clearCaches(): void {
    this.clearLoadCache();
    this.clearSearchCache();
  }

  protected toCosmiconfigResult(
    filepath: string,
    config: Config,
  ): CosmiconfigResult {
    if (config === null) {
      return null;
    }
    if (config === undefined) {
      return { filepath, config: undefined, isEmpty: true };
    }
    if (
      this.config.applyPackagePropertyPathToConfiguration ||
      this.#loadingMetaConfig
    ) {
      const packageProp = this.config.packageProp ?? this.config.moduleName;
      config = getPropertyByPath(config, packageProp);
    }
    if (config === undefined) {
      return { filepath, config: undefined, isEmpty: true };
    }
    return { config, filepath };
  }

  protected resolveImports(
    containingFilePath: string,
    imports: unknown,
    importStack: Array<string>,
  ): Array<ResolvedImport> {
    const fileDirectory = path.dirname(containingFilePath);
    const entries: Array<unknown> = Array.isArray(imports)
      ? imports
      : [imports];
    return entries.map((entry) => {
      const { file, required = false } = toImportOptions(entry);
      if (typeof file !== 'string') {
        throw new Error(
          `${containingFilePath}: Key $import must contain a string, an object with a "file" string, or a list of those`,
        );
      }
      if (typeof required !== 'boolean') {
        throw new Error(
          `${containingFilePath}: Key "required" of an $import entry must be a boolean`,
        );
      }
      const fullPath = path.resolve(fileDirectory, file);
      if (fullPath === containingFilePath) {
        throw new Error(`Self-import detected in ${containingFilePath}`);
      }
      const idx = importStack.indexOf(fullPath);
      if (idx !== -1) {
        throw new Error(
          `Circular import detected:
${[...importStack, fullPath]
  .map((path, i) => `${i + 1}. ${path}`)
  .join('\n')} (same as ${idx + 1}.)`,
        );
      }
      return { fullPath, required };
    });
  }

  protected getSearchPlacesForDir(
    dir: DirToSearch,
    globalConfigPlaces: Array<string>,
  ): Array<string> {
    return (
      dir.isGlobalConfig ? globalConfigPlaces : this.config.searchPlaces
    ).map((place) => path.join(dir.path, place));
  }

  protected getGlobalConfigDir(): string {
    return envPaths(this.config.moduleName, { suffix: '' }).config;
  }

  protected *getGlobalDirs(startDir: string): IterableIterator<DirToSearch> {
    const stopDir = path.resolve(this.config.stopDir ?? os.homedir());
    yield { path: startDir, isGlobalConfig: false };
    let currentDir = startDir;
    while (currentDir !== stopDir) {
      const parentDir = path.dirname(currentDir);
      /* istanbul ignore if -- @preserve */
      if (parentDir === currentDir) {
        // we're probably at the root of the directory structure
        break;
      }

      yield { path: parentDir, isGlobalConfig: false };
      currentDir = parentDir;
    }

    yield { path: this.getGlobalConfigDir(), isGlobalConfig: true };
  }
}

/**
 * @internal
 */
export function getExtensionDescription(extension?: string): string {
  /* istanbul ignore next -- @preserve */
  return extension ? `extension "${extension}"` : 'files without extensions';
}
