import fs from 'fs/promises';
import path from 'path';
import { globalConfigSearchPlaces } from './defaults';
import { ExplorerBase, getExtensionDescription } from './ExplorerBase.js';
import { hasOwn, mergeAll } from './merge';
import {
  AsyncDirCache,
  Config,
  CosmiconfigResult,
  DirEntries,
  DirToSearch,
  InternalOptions,
} from './types.js';
import {
  decodeFileContent,
  emplace,
  getPropertyByPath,
  getSearchCacheKey,
  getSubdirSegments,
  isDirectory,
  normalizeDirEntry,
  readDirectory,
} from './util.js';

/**
 * @internal
 */
export class Explorer extends ExplorerBase<InternalOptions> {
  public async load(filepath: string): Promise<CosmiconfigResult> {
    filepath = path.resolve(filepath);

    const load = async (): Promise<CosmiconfigResult> => {
      return await this.config.transform(
        await this.#readConfiguration(filepath),
      );
    };
    if (this.loadCache) {
      return await emplace(this.loadCache, filepath, load);
    }
    return await load();
  }

  public async search(from = ''): Promise<CosmiconfigResult> {
    if (this.config.metaConfigFilePath) {
      this.loadingMetaConfig = true;
      const config = await this.load(this.config.metaConfigFilePath);
      this.loadingMetaConfig = false;
      if (config && !config.isEmpty) {
        return config;
      }
    }

    from = path.resolve(from);
    const dirCache: AsyncDirCache = this.dirCache ?? new Map();
    const getDirEntries = async (dirPath: string): Promise<DirEntries> => {
      if (dirCache.has(dirPath)) {
        return await dirCache.get(dirPath)!;
      }
      const promise = readDirectory(dirPath).then((entries) => {
        if (entries === undefined && dirCache.get(dirPath) === promise) {
          dirCache.delete(dirPath);
        }
        return entries;
      });
      dirCache.set(dirPath, promise);
      return await promise;
    };
    const dirs = this.#getDirs(from, getDirEntries);
    const firstDirIter = await dirs.next();
    /* istanbul ignore if -- @preserve */
    if (firstDirIter.done) {
      // this should never happen
      throw new Error(
        `Could not find any folders to iterate through (start from ${from})`,
      );
    }
    let currentDir = firstDirIter.value;
    const search = async (): Promise<CosmiconfigResult> => {
      const currentEntries = await getDirEntries(currentDir.path);
      if (
        currentEntries !== null &&
        (currentEntries !== undefined || (await isDirectory(currentDir.path)))
      ) {
        for (const filepath of this.getSearchPlacesForDir(
          currentDir,
          globalConfigSearchPlaces,
        )) {
          if (
            currentEntries !== undefined &&
            !(await this.#hasCandidateFile(
              currentDir.path,
              currentEntries,
              filepath,
              getDirEntries,
            ))
          ) {
            continue;
          }
          try {
            const result = await this.#readConfiguration(filepath);
            if (
              result !== null &&
              !(result.isEmpty && this.config.ignoreEmptySearchPlaces)
            ) {
              return await this.config.transform(result);
            }
          } catch (error) {
            if (
              error.code === 'ENOENT' ||
              error.code === 'EISDIR' ||
              error.code === 'ENOTDIR' ||
              error.code === 'EACCES'
            ) {
              continue;
            }
            throw error;
          }
        }
      }
      const nextDirIter = await dirs.next();
      if (!nextDirIter.done) {
        currentDir = nextDirIter.value;
        if (this.searchCache) {
          return await emplace(
            this.searchCache,
            getSearchCacheKey(currentDir),
            search,
          );
        }
        return await search();
      }
      return await this.config.transform(null);
    };

    if (this.searchCache) {
      return await emplace(this.searchCache, getSearchCacheKey(from), search);
    }
    return await search();
  }

  async #readConfiguration(
    filepath: string,
    importStack: Array<string> = [],
  ): Promise<CosmiconfigResult> {
    const contents = decodeFileContent(await fs.readFile(filepath));
    return this.toCosmiconfigResult(
      filepath,
      await this.#loadConfigFileWithImports(filepath, contents, importStack),
    );
  }

  async #loadConfigFileWithImports(
    filepath: string,
    contents: string,
    importStack: Array<string>,
  ): Promise<Config | null | undefined> {
    const loadedContent = await this.#loadConfiguration(filepath, contents);

    if (!loadedContent || !hasOwn(loadedContent, '$import')) {
      return loadedContent;
    }

    const fileDirectory = path.dirname(filepath);
    const { $import: imports, ...ownContent } = loadedContent;
    const importPaths = Array.isArray(imports) ? imports : [imports];
    const newImportStack = [...importStack, filepath];
    this.validateImports(filepath, importPaths, newImportStack);

    const importedConfigs = await Promise.all(
      importPaths.map(async (importPath) => {
        const fullPath = path.resolve(fileDirectory, importPath);
        const result = await this.#readConfiguration(fullPath, newImportStack);

        return result?.config;
      }),
    );

    return mergeAll([...importedConfigs, ownContent], {
      mergeArrays: this.config.mergeImportArrays,
    });
  }

  async #loadConfiguration(
    filepath: string,
    contents: string,
  ): Promise<Config> {
    if (contents.trim() === '') {
      return;
    }

    const extension = path.extname(filepath);
    const loader =
      this.config.loaders[extension || 'noExt'] ??
      this.config.loaders['default'];

    if (!loader) {
      throw new Error(
        `No loader specified for ${getExtensionDescription(extension)}`,
      );
    }

    try {
      const loadedContents = await loader(filepath, contents);

      if (path.basename(filepath, extension) !== 'package') {
        return loadedContents;
      }

      return (
        getPropertyByPath(
          loadedContents,
          this.config.packageProp ?? this.config.moduleName,
        ) ?? null
      );
    } catch (error) {
      error.filepath = filepath;
      throw error;
    }
  }

  async #hasCandidateFile(
    currentDir: string,
    currentEntries: Set<string>,
    filepath: string,
    getDirEntries: (dirPath: string) => Promise<DirEntries>,
  ): Promise<boolean> {
    const placeDir = path.dirname(filepath);
    const placeName = normalizeDirEntry(path.basename(filepath));
    if (placeDir === currentDir) {
      return currentEntries.has(placeName);
    }
    const segments = getSubdirSegments(currentDir, placeDir);
    let entries: DirEntries;
    if (segments === null) {
      entries = await getDirEntries(placeDir);
    } else {
      let dir = currentDir;
      entries = currentEntries;
      for (const segment of segments) {
        if (!entries.has(normalizeDirEntry(segment))) {
          return false;
        }
        dir = path.join(dir, segment);
        entries = await getDirEntries(dir);
        if (entries === null) {
          return false;
        }
        if (entries === undefined) {
          return true;
        }
      }
    }
    return (
      entries === undefined || (entries !== null && entries.has(placeName))
    );
  }

  async #fileExists(path: string): Promise<boolean> {
    try {
      await fs.stat(path);
      return true;
    } catch (e) {
      return false;
    }
  }

  async *#getDirs(
    startDir: string,
    getDirEntries: (dirPath: string) => Promise<DirEntries>,
  ): AsyncIterableIterator<DirToSearch> {
    switch (this.config.searchStrategy) {
      case 'none': {
        // only check in the passed directory (defaults to working directory)
        yield { path: startDir, isGlobalConfig: false };
        return;
      }
      case 'project': {
        let currentDir = startDir;
        while (true) {
          yield { path: currentDir, isGlobalConfig: false };
          const entries = await getDirEntries(currentDir);
          let foundPackageFile = false;
          for (const name of ['package.json', 'package.yaml']) {
            if (
              (entries === undefined || entries?.has(name)) &&
              (await this.#fileExists(path.join(currentDir, name)))
            ) {
              foundPackageFile = true;
              break;
            }
          }
          if (foundPackageFile) {
            return;
          }
          const parentDir = path.dirname(currentDir);
          /* istanbul ignore if -- @preserve */
          if (parentDir === currentDir) {
            // we're probably at the root of the directory structure
            return;
          }
          currentDir = parentDir;
        }
      }
      case 'global': {
        yield* this.getGlobalDirs(startDir);
      }
    }
  }
}
