import fs from 'fs/promises';
import path from 'path';
import { globalConfigSearchPlaces } from './defaults';
import {
  ExplorerBase,
  getExtensionDescription,
  isSkippableImportError,
} from './ExplorerBase.js';
import { hasOwn, mergeAll } from './merge';
import {
  Config,
  CosmiconfigResult,
  InternalOptions,
  DirToSearch,
} from './types.js';
import {
  decodeFileContent,
  emplace,
  getPropertyByPath,
  getSearchCacheKey,
  isDirectory,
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
    const dirs = this.#getDirs(from);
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
      /* istanbul ignore if -- @preserve */
      if (await isDirectory(currentDir.path)) {
        for (const filepath of this.getSearchPlacesForDir(
          currentDir,
          globalConfigSearchPlaces,
        )) {
          // Only errors from reading the search place itself mean that there
          // is no config file there; errors from loading it (including
          // reading the files it imports) have to reach the caller
          let contents: string;
          try {
            contents = decodeFileContent(await fs.readFile(filepath));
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
          const result = this.toCosmiconfigResult(
            filepath,
            await this.#loadConfigFileWithImports(filepath, contents, []),
          );
          if (
            result !== null &&
            !(result.isEmpty && this.config.ignoreEmptySearchPlaces)
          ) {
            return await this.config.transform(result);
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

  async #readConfiguration(filepath: string): Promise<CosmiconfigResult> {
    const contents = decodeFileContent(await fs.readFile(filepath));
    return this.toCosmiconfigResult(
      filepath,
      await this.#loadConfigFileWithImports(filepath, contents, []),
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

    const { $import: imports, ...ownContent } = loadedContent;
    const newImportStack = [...importStack, filepath];
    const resolvedImports = this.resolveImports(
      filepath,
      imports,
      newImportStack,
    );

    const importedConfigs = await Promise.all(
      resolvedImports.map(async ({ fullPath, required }) => {
        // Only a failure to read the imported file itself can be skipped;
        // errors from loading it (including its own imports) are not
        let importedContents: string;
        try {
          importedContents = decodeFileContent(await fs.readFile(fullPath));
        } catch (error) {
          if (isSkippableImportError(error, required)) {
            return [];
          }
          throw error;
        }
        const result = this.toCosmiconfigResult(
          fullPath,
          await this.#loadConfigFileWithImports(
            fullPath,
            importedContents,
            newImportStack,
          ),
        );

        return [result?.config];
      }),
    );

    return mergeAll([...importedConfigs.flat(), ownContent], {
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

  async #fileExists(path: string): Promise<boolean> {
    try {
      await fs.stat(path);
      return true;
    } catch (e) {
      return false;
    }
  }

  async *#getDirs(startDir: string): AsyncIterableIterator<DirToSearch> {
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
          let foundPackageFile = false;
          for (const ext of ['json', 'yaml']) {
            const packageFile = path.join(currentDir, `package.${ext}`);
            if (await this.#fileExists(packageFile)) {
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
