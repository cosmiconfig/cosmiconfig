import fs from 'fs';
import path from 'path';
import { globalConfigSearchPlacesSync } from './defaults';
import {
  ExplorerBase,
  getExtensionDescription,
  isSkippableImportError,
} from './ExplorerBase.js';
import { hasOwn, mergeAll } from './merge';
import {
  Config,
  CosmiconfigResult,
  InternalOptionsSync,
  DirToSearch,
} from './types.js';
import {
  decodeFileContent,
  emplace,
  getPropertyByPath,
  getSearchCacheKey,
  isDirectorySync,
} from './util.js';

/**
 * @internal
 */
export class ExplorerSync extends ExplorerBase<InternalOptionsSync> {
  public load(filepath: string): CosmiconfigResult {
    filepath = path.resolve(filepath);

    const load = (): CosmiconfigResult => {
      return this.config.transform(this.#readConfiguration(filepath));
    };
    if (this.loadCache) {
      return emplace(this.loadCache, filepath, load);
    }
    return load();
  }

  public search(from = ''): CosmiconfigResult {
    if (this.config.metaConfigFilePath) {
      this.loadingMetaConfig = true;
      const config = this.load(this.config.metaConfigFilePath);
      this.loadingMetaConfig = false;
      if (config && !config.isEmpty) {
        return config;
      }
    }

    from = path.resolve(from);
    const dirs = this.#getDirs(from);
    const firstDirIter = dirs.next();
    /* istanbul ignore if -- @preserve */
    if (firstDirIter.done) {
      // this should never happen
      throw new Error(
        `Could not find any folders to iterate through (start from ${from})`,
      );
    }
    let currentDir = firstDirIter.value;
    const search = (): CosmiconfigResult => {
      /* istanbul ignore if -- @preserve */
      if (isDirectorySync(currentDir.path)) {
        for (const filepath of this.getSearchPlacesForDir(
          currentDir,
          globalConfigSearchPlacesSync,
        )) {
          // Only errors from reading the search place itself mean that there
          // is no config file there; errors from loading it (including
          // reading the files it imports) have to reach the caller
          let contents: string;
          try {
            contents = decodeFileContent(fs.readFileSync(filepath));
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
            this.#loadConfigFileWithImports(filepath, contents, []),
          );
          if (
            result !== null &&
            !(result.isEmpty && this.config.ignoreEmptySearchPlaces)
          ) {
            return this.config.transform(result);
          }
        }
      }
      const nextDirIter = dirs.next();
      if (!nextDirIter.done) {
        currentDir = nextDirIter.value;
        if (this.searchCache) {
          return emplace(
            this.searchCache,
            getSearchCacheKey(currentDir),
            search,
          );
        }
        return search();
      }
      return this.config.transform(null);
    };

    if (this.searchCache) {
      return emplace(this.searchCache, getSearchCacheKey(from), search);
    }
    return search();
  }

  #readConfiguration(filepath: string): CosmiconfigResult {
    const contents = decodeFileContent(fs.readFileSync(filepath));
    return this.toCosmiconfigResult(
      filepath,
      this.#loadConfigFileWithImports(filepath, contents, []),
    );
  }

  #loadConfigFileWithImports(
    filepath: string,
    contents: string,
    importStack: Array<string>,
  ): Config | null | undefined {
    const loadedContent = this.#loadConfiguration(filepath, contents);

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

    const importedConfigs = resolvedImports.flatMap(
      ({ fullPath, required }) => {
        // Only a failure to read the imported file itself can be skipped;
        // errors from loading it (including its own imports) are not
        let importedContents: string;
        try {
          importedContents = decodeFileContent(fs.readFileSync(fullPath));
        } catch (error) {
          if (isSkippableImportError(error, required)) {
            return [];
          }
          throw error;
        }
        const result = this.toCosmiconfigResult(
          fullPath,
          this.#loadConfigFileWithImports(
            fullPath,
            importedContents,
            newImportStack,
          ),
        );

        return [result?.config];
      },
    );
    return mergeAll([...importedConfigs, ownContent], {
      mergeArrays: this.config.mergeImportArrays,
    });
  }

  #loadConfiguration(filepath: string, contents: string): Config {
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
      const loadedContents = loader(filepath, contents);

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

  #fileExists(path: string): boolean {
    try {
      fs.statSync(path);
      return true;
    } catch (e) {
      return false;
    }
  }

  *#getDirs(startDir: string): Iterator<DirToSearch> {
    switch (this.config.searchStrategy) {
      case 'none': {
        // there is no next dir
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
            if (this.#fileExists(packageFile)) {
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

  /**
   * @deprecated Use {@link ExplorerSync.prototype.load}.
   */
  /* istanbul ignore next */
  public loadSync(filepath: string): CosmiconfigResult {
    return this.load(filepath);
  }

  /**
   * @deprecated Use {@link ExplorerSync.prototype.search}.
   */
  /* istanbul ignore next */
  public searchSync(from = ''): CosmiconfigResult {
    return this.search(from);
  }
}
