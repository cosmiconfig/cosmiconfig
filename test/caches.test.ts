import {
  beforeEach,
  afterEach,
  afterAll,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import fs from 'fs';
import fsPromises from 'fs/promises';
import { cosmiconfig, cosmiconfigSync } from '../src';
import { TempDir } from './util';

const temp = new TempDir();

beforeEach(() => {
  temp.clean();
  temp.createDir('a/b/c/d/e/f/');
  temp.createFile('a/b/c/d/package.json', '{ "false": "hope" }');
  temp.createFile('a/b/c/d/.foorc', '{ "foundInD": true }');
  temp.createFile('a/b/package.json', '{ "foo": { "foundInB": true } }');
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  // Remove temp.dir created for tests
  temp.deleteTempDir();
});

describe('cache is not used initially', () => {
  const searchPath = temp.absolutePath('a/b/c/d/e');

  const expectedFilesChecked = ['a/b/c/d/package.json', 'a/b/c/d/.foorc'];

  const checkResult = (
    readFileSpy: any,
    readdirSpy: any,
    result: any,
    files: any,
  ) => {
    const filesChecked = temp.getSpyPathCalls(readFileSpy);
    expect(filesChecked).toEqual(files);
    expect(temp.getSpyPathCalls(readdirSpy)).toEqual(['a/b/c/d/e', 'a/b/c/d']);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const explorer = cosmiconfig('foo', { searchStrategy: 'global' });
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const readdirSpy = vi.spyOn(fsPromises, 'readdir');
    const cachedSearch = explorer.search;
    const result = await cachedSearch(searchPath);
    checkResult(readFileSpy, readdirSpy, result, expectedFilesChecked);
  });

  test('sync', () => {
    const explorer = cosmiconfigSync('foo', { searchStrategy: 'global' });
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const readdirSpy = vi.spyOn(fs, 'readdirSync');
    const cachedSearchSync = explorer.search;
    const result = cachedSearchSync(searchPath);
    checkResult(readFileSpy, readdirSpy, result, expectedFilesChecked);
  });
});

describe('cache is used for already-visited directories', () => {
  const searchPath = temp.absolutePath('a/b/c/d/e');

  const checkResult = (readFileSpy: any, readdirSpy: any, result: any) => {
    expect(readFileSpy).toHaveBeenCalledTimes(0);
    expect(readdirSpy).toHaveBeenCalledTimes(0);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const readdirSpy = vi.spyOn(fsPromises, 'readdir');
    const cachedSearch = cosmiconfig('foo', {
      searchStrategy: 'global',
    }).search;
    // First pass, prime the cache ...
    await cachedSearch(searchPath);
    // Reset spies and search again.
    readFileSpy.mockClear();
    readdirSpy.mockClear();

    const result = await cachedSearch(searchPath);
    checkResult(readFileSpy, readdirSpy, result);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const readdirSpy = vi.spyOn(fs, 'readdirSync');
    const cachedSearchSync = cosmiconfigSync('foo', {
      searchStrategy: 'global',
    }).search;
    // First pass, prime the cache ...
    cachedSearchSync(searchPath);
    // Reset spies and search again.
    readFileSpy.mockClear();
    readdirSpy.mockClear();

    const result = cachedSearchSync(searchPath);
    checkResult(readFileSpy, readdirSpy, result);
  });
});

describe('cache is used for already-loaded file', () => {
  const loadPath = temp.absolutePath('a/b/c/d/.foorc');

  const checkResult = (readFileSpy: any, result: any) => {
    expect(readFileSpy).toHaveBeenCalledTimes(0);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const cachedLoad = cosmiconfig('foo').load;
    // First pass, prime the cache ...
    await cachedLoad(loadPath);

    // Mock and search again.
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const result = await cachedLoad(loadPath);
    checkResult(readFileSpy, result);
  });

  test('sync', () => {
    const cachedLoadSync = cosmiconfigSync('foo').load;
    // First pass, prime the cache ...
    cachedLoadSync(loadPath);

    // Mock and search again.
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const result = cachedLoadSync(loadPath);
    checkResult(readFileSpy, result);
  });
});

describe('cache is used when some directories in search are already visted', () => {
  const firstSearchPath = temp.absolutePath('a/b/c/d/e');
  const secondSearchPath = temp.absolutePath('a/b/c/d/e/f');

  const checkResult = (readFileSpy: any, readdirSpy: any, result: any) => {
    expect(temp.getSpyPathCalls(readFileSpy)).toEqual([]);
    expect(temp.getSpyPathCalls(readdirSpy)).toEqual(['a/b/c/d/e/f']);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const readdirSpy = vi.spyOn(fsPromises, 'readdir');
    const cachedSearch = cosmiconfig('foo', {
      searchStrategy: 'global',
    }).search;
    // First pass, prime the cache ...
    await cachedSearch(firstSearchPath);
    // Reset spies and search again.
    readFileSpy.mockClear();
    readdirSpy.mockClear();

    const result = await cachedSearch(secondSearchPath);
    checkResult(readFileSpy, readdirSpy, result);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const readdirSpy = vi.spyOn(fs, 'readdirSync');
    const cachedSearchSync = cosmiconfigSync('foo', {
      searchStrategy: 'global',
    }).search;
    // First pass, prime the cache ...
    cachedSearchSync(firstSearchPath);
    // Reset spies and search again.
    readFileSpy.mockClear();
    readdirSpy.mockClear();

    const result = cachedSearchSync(secondSearchPath);
    checkResult(readFileSpy, readdirSpy, result);
  });
});

describe('cache is not used when directly loading an unvisited file', () => {
  const firstSearchPath = temp.absolutePath('a/b/c/d/e');
  const loadPath = temp.absolutePath('a/b/package.json');

  const checkResult = (readFileSpy: any, result: any) => {
    expect(readFileSpy).toHaveBeenCalledTimes(1);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/package.json'),
      config: { foundInB: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const explorer = cosmiconfig('foo');
    // First pass, prime the cache ...
    await explorer.search(firstSearchPath);
    // Reset readFile mocks and search again.
    readFileSpy.mockClear();

    const result = await explorer.load(loadPath);
    checkResult(readFileSpy, result);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const explorer = cosmiconfigSync('foo');
    // First pass, prime the cache ...
    explorer.search(firstSearchPath);
    // Reset readFile mocks and search again.
    readFileSpy.mockClear();

    const result = explorer.load(loadPath);
    checkResult(readFileSpy, result);
  });
});

describe('cache is not used in a new cosmiconfig instance', () => {
  const searchPath = temp.absolutePath('a/b/c/d/e');

  const expectedFilesChecked = ['a/b/c/d/package.json', 'a/b/c/d/.foorc'];

  const checkResult = (readFileSpy: any, result: any, files: any) => {
    const filesChecked = temp.getSpyPathCalls(readFileSpy);
    expect(filesChecked).toEqual(files);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    // First pass, prime the cache ...
    await cosmiconfig('foo', { searchStrategy: 'global' }).search(searchPath);
    // Search again.
    const explorer = cosmiconfig('foo', { searchStrategy: 'global' });
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const result = await explorer.search(searchPath);
    checkResult(readFileSpy, result, expectedFilesChecked);
  });

  test('sync', () => {
    // First pass, prime the cache ...
    cosmiconfigSync('foo', { searchStrategy: 'global' }).search(searchPath);
    // Search again.
    const explorer = cosmiconfigSync('foo', { searchStrategy: 'global' });
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const result = explorer.search(searchPath);
    checkResult(readFileSpy, result, expectedFilesChecked);
  });
});

describe('clears file cache on calling clearLoadCache', () => {
  const loadPath = temp.absolutePath('a/b/c/d/.foorc');

  const checkResult = (readFileSpy: any, result: any) => {
    const filesChecked = temp.getSpyPathCalls(readFileSpy);
    expect(filesChecked).toEqual(['a/b/c/d/.foorc']);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const explorer = cosmiconfig('foo');
    await explorer.load(loadPath);
    readFileSpy.mockClear();
    explorer.clearLoadCache();

    const result = await explorer.load(loadPath);
    checkResult(readFileSpy, result);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const explorer = cosmiconfigSync('foo');
    explorer.load(loadPath);
    // Reset readFile mocks and search again.
    readFileSpy.mockClear();
    explorer.clearLoadCache();

    const result = explorer.load(loadPath);
    checkResult(readFileSpy, result);
  });
});

describe('clears file cache on calling clearCaches', () => {
  const loadPath = temp.absolutePath('a/b/c/d/.foorc');

  const checkResult = (readFileSpy: any, result: any) => {
    const filesChecked = temp.getSpyPathCalls(readFileSpy);
    expect(filesChecked).toEqual(['a/b/c/d/.foorc']);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const explorer = cosmiconfig('foo');
    await explorer.load(loadPath);
    readFileSpy.mockClear();
    explorer.clearCaches();

    const result = await explorer.load(loadPath);
    checkResult(readFileSpy, result);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const explorer = cosmiconfigSync('foo');
    explorer.load(loadPath);
    // Reset readFile mocks and search again.
    readFileSpy.mockClear();
    explorer.clearCaches();
    const result = explorer.load(loadPath);
    checkResult(readFileSpy, result);
  });
});

describe('clears directory cache on calling clearSearchCache', () => {
  const searchPath = temp.absolutePath('a/b/c/d/e');

  const expectedFilesChecked = ['a/b/c/d/package.json', 'a/b/c/d/.foorc'];

  const checkResult = (
    readFileSpy: any,
    readdirSpy: any,
    result: any,
    files: any,
  ) => {
    const filesChecked = temp.getSpyPathCalls(readFileSpy);
    expect(filesChecked).toEqual(files);
    expect(temp.getSpyPathCalls(readdirSpy)).toEqual(['a/b/c/d/e', 'a/b/c/d']);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const readdirSpy = vi.spyOn(fsPromises, 'readdir');
    const explorer = cosmiconfig('foo', { searchStrategy: 'global' });
    await explorer.search(searchPath);
    readFileSpy.mockClear();
    readdirSpy.mockClear();
    explorer.clearSearchCache();

    const result = await explorer.search(searchPath);
    checkResult(readFileSpy, readdirSpy, result, expectedFilesChecked);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const readdirSpy = vi.spyOn(fs, 'readdirSync');
    const explorer = cosmiconfigSync('foo', { searchStrategy: 'global' });
    explorer.search(searchPath);
    // Reset spies and search again.
    readFileSpy.mockClear();
    readdirSpy.mockClear();
    explorer.clearSearchCache();

    const result = explorer.search(searchPath);
    checkResult(readFileSpy, readdirSpy, result, expectedFilesChecked);
  });
});

describe('clears directory cache on calling clearCaches', () => {
  const searchPath = temp.absolutePath('a/b/c/d/e');

  const expectedFilesChecked = ['a/b/c/d/package.json', 'a/b/c/d/.foorc'];

  const checkResult = (
    readFileSpy: any,
    readdirSpy: any,
    result: any,
    files: any,
  ) => {
    const filesChecked = temp.getSpyPathCalls(readFileSpy);
    expect(filesChecked).toEqual(files);
    expect(temp.getSpyPathCalls(readdirSpy)).toEqual(['a/b/c/d/e', 'a/b/c/d']);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const readdirSpy = vi.spyOn(fsPromises, 'readdir');
    const explorer = cosmiconfig('foo', { searchStrategy: 'global' });
    await explorer.search(searchPath);
    readFileSpy.mockClear();
    readdirSpy.mockClear();
    explorer.clearCaches();

    const result = await explorer.search(searchPath);
    checkResult(readFileSpy, readdirSpy, result, expectedFilesChecked);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const readdirSpy = vi.spyOn(fs, 'readdirSync');
    const explorer = cosmiconfigSync('foo', { searchStrategy: 'global' });
    explorer.search(searchPath);
    // Reset spies and search again.
    readFileSpy.mockClear();
    readdirSpy.mockClear();
    explorer.clearCaches();

    const result = explorer.search(searchPath);
    checkResult(readFileSpy, readdirSpy, result, expectedFilesChecked);
  });
});

describe('with cache disabled', () => {
  const explorer = cosmiconfig('foo', { cache: false });

  test('does not throw an error when clearFileCache is called', () => {
    expect(() => explorer.clearLoadCache()).not.toThrow();
  });

  test('does not throw an error when clearDirectoryCache is called', () => {
    expect(() => explorer.clearSearchCache()).not.toThrow();
  });

  test('does not throw an error when clearCaches is called', () => {
    expect(() => explorer.clearCaches()).not.toThrow();
  });
});

describe('with cache disabled, does not cache directory results', () => {
  const searchPath = temp.absolutePath('a/b/c/d/e');

  const expectedFilesChecked = ['a/b/c/d/package.json', 'a/b/c/d/.foorc'];

  const checkResult = (
    readFileSpy: any,
    readdirSpy: any,
    result: any,
    files: any,
  ) => {
    const filesChecked = temp.getSpyPathCalls(readFileSpy);
    expect(filesChecked).toEqual(files);
    expect(temp.getSpyPathCalls(readdirSpy)).toEqual(['a/b/c/d/e', 'a/b/c/d']);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const readdirSpy = vi.spyOn(fsPromises, 'readdir');
    const explorer = cosmiconfig('foo', {
      searchStrategy: 'global',
      cache: false,
    });
    await explorer.search(searchPath);
    readFileSpy.mockClear();
    readdirSpy.mockClear();

    const result = await explorer.search(searchPath);
    checkResult(readFileSpy, readdirSpy, result, expectedFilesChecked);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const readdirSpy = vi.spyOn(fs, 'readdirSync');
    const explorer = cosmiconfigSync('foo', {
      searchStrategy: 'global',
      cache: false,
    });
    explorer.search(searchPath);
    readFileSpy.mockClear();
    readdirSpy.mockClear();

    const result = explorer.search(searchPath);
    checkResult(readFileSpy, readdirSpy, result, expectedFilesChecked);
  });
});

describe('with cache disabled, does not cache file results', () => {
  const loadPath = temp.absolutePath('a/b/c/d/.foorc');

  const checkResult = (readFileSpy: any, result: any) => {
    const filesChecked = temp.getSpyPathCalls(readFileSpy);
    expect(filesChecked).toEqual(['a/b/c/d/.foorc']);

    expect(result).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
  };

  test('async', async () => {
    const readFileSpy = vi.spyOn(fsPromises, 'readFile');
    const explorer = cosmiconfig('foo', { cache: false });
    await explorer.load(loadPath);
    readFileSpy.mockClear();

    const result = await explorer.load(loadPath);
    checkResult(readFileSpy, result);
  });

  test('sync', () => {
    const readFileSpy = vi.spyOn(fs, 'readFileSync');
    const explorer = cosmiconfigSync('foo', { cache: false });
    explorer.load(loadPath);
    readFileSpy.mockClear();

    const result = explorer.load(loadPath);
    checkResult(readFileSpy, result);
  });
});

describe('directory listing cache behavior', () => {
  test('async detects newly added config after clearSearchCache', async () => {
    const searchPath = temp.absolutePath('a/b/c/d/e');
    const explorer = cosmiconfig('foo', { searchStrategy: 'global' });

    expect(await explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });

    temp.createFile('a/b/c/d/e/.foorc', '{ "foundInE": true }');
    expect(await explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });

    explorer.clearSearchCache();
    expect(await explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/e/.foorc'),
      config: { foundInE: true },
    });
  });

  test('sync detects newly added config after clearSearchCache', () => {
    const searchPath = temp.absolutePath('a/b/c/d/e');
    const explorer = cosmiconfigSync('foo', { searchStrategy: 'global' });

    expect(explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });

    temp.createFile('a/b/c/d/e/.foorc', '{ "foundInE": true }');
    explorer.clearSearchCache();
    expect(explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/e/.foorc'),
      config: { foundInE: true },
    });
  });

  test('async detects newly added config when cache is disabled', async () => {
    const searchPath = temp.absolutePath('a/b/c/d/e');
    const explorer = cosmiconfig('foo', {
      searchStrategy: 'global',
      cache: false,
    });

    expect(await explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });

    temp.createFile('a/b/c/d/e/.foorc', '{ "foundInE": true }');
    expect(await explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/e/.foorc'),
      config: { foundInE: true },
    });
  });

  test('sync detects newly added config when cache is disabled', () => {
    const searchPath = temp.absolutePath('a/b/c/d/e');
    const explorer = cosmiconfigSync('foo', {
      searchStrategy: 'global',
      cache: false,
    });

    expect(explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });

    temp.createFile('a/b/c/d/e/.foorc', '{ "foundInE": true }');
    expect(explorer.search(searchPath)).toEqual({
      filepath: temp.absolutePath('a/b/c/d/e/.foorc'),
      config: { foundInE: true },
    });
  });

  test.each(['EACCES', 'EPERM', 'EMFILE'])(
    'async falls back to reading files when readdir throws %s',
    async (code) => {
      const searchPath = temp.absolutePath('a/b/c/d/e');
      const eacces = Object.assign(new Error('permission denied'), {
        code,
      });
      const origReaddir = fsPromises.readdir.bind(fsPromises);
      vi.spyOn(fsPromises, 'readdir').mockImplementation(async (p) => {
        if (p === searchPath) {
          throw eacces;
        }
        return await origReaddir(p);
      });

      const explorer = cosmiconfig('foo', { searchStrategy: 'project' });
      expect(await explorer.search(searchPath)).toEqual({
        filepath: temp.absolutePath('a/b/c/d/.foorc'),
        config: { foundInD: true },
      });
    },
  );

  test.each(['EACCES', 'EPERM', 'EMFILE'])(
    'sync falls back to reading files when readdirSync throws %s',
    (code) => {
      const searchPath = temp.absolutePath('a/b/c/d/e');
      const eacces = Object.assign(new Error('permission denied'), {
        code,
      });
      const origReaddirSync = fs.readdirSync.bind(fs);
      vi.spyOn(fs, 'readdirSync').mockImplementation((p, options) => {
        if (p === searchPath) {
          throw eacces;
        }
        return origReaddirSync(p, options as never);
      });

      const explorer = cosmiconfigSync('foo', { searchStrategy: 'project' });
      expect(explorer.search(searchPath)).toEqual({
        filepath: temp.absolutePath('a/b/c/d/.foorc'),
        config: { foundInD: true },
      });
    },
  );

  test('handles EACCES and ENOTDIR on subdirectory search places and parent-relative paths', async () => {
    temp.createDir('a/b/c/d/e/f/sub');
    temp.createFile('a/b/c/d/e/file-not-dir', '');
    temp.createFile('a/b/c/d/e/shared.json', '{ "shared": true }');
    const blockedSub = temp.absolutePath('a/b/c/d/e/f/blocked');
    temp.createFile('a/b/c/d/e/f/blocked/config.json', '{ "blocked": true }');

    const eacces = Object.assign(new Error('permission denied'), {
      code: 'EACCES',
    });
    const origReaddir = fsPromises.readdir.bind(fsPromises);
    vi.spyOn(fsPromises, 'readdir').mockImplementation(async (p) => {
      if (p === blockedSub) {
        throw eacces;
      }
      return await origReaddir(p);
    });

    const origReaddirSync = fs.readdirSync.bind(fs);
    vi.spyOn(fs, 'readdirSync').mockImplementation((p, options) => {
      if (p === blockedSub) {
        throw eacces;
      }
      return origReaddirSync(p, options as never);
    });

    const options = {
      searchStrategy: 'none' as const,
      searchPlaces: ['file-not-dir/config.json', 'blocked/config.json'],
    };

    expect(
      await cosmiconfig('foo', options).search(
        temp.absolutePath('a/b/c/d/e/f'),
      ),
    ).toEqual({
      filepath: temp.absolutePath('a/b/c/d/e/f/blocked/config.json'),
      config: { blocked: true },
    });
    expect(
      cosmiconfigSync('foo', options).search(temp.absolutePath('a/b/c/d/e/f')),
    ).toEqual({
      filepath: temp.absolutePath('a/b/c/d/e/f/blocked/config.json'),
      config: { blocked: true },
    });

    const relOptions = {
      searchStrategy: 'none' as const,
      searchPlaces: ['../shared.json'],
    };
    expect(
      await cosmiconfig('foo', relOptions).search(
        temp.absolutePath('a/b/c/d/e/f'),
      ),
    ).toEqual({
      filepath: temp.absolutePath('a/b/c/d/e/shared.json'),
      config: { shared: true },
    });
    expect(
      cosmiconfigSync('foo', relOptions).search(
        temp.absolutePath('a/b/c/d/e/f'),
      ),
    ).toEqual({
      filepath: temp.absolutePath('a/b/c/d/e/shared.json'),
      config: { shared: true },
    });

    const notDirOptions = {
      searchStrategy: 'none' as const,
      searchPlaces: ['file-not-dir/config.json'],
    };
    expect(
      await cosmiconfig('foo', notDirOptions).search(
        temp.absolutePath('a/b/c/d/e'),
      ),
    ).toBeNull();
    expect(
      cosmiconfigSync('foo', notDirOptions).search(
        temp.absolutePath('a/b/c/d/e'),
      ),
    ).toBeNull();
  });

  test('verifies a possible package boundary against the filesystem', async () => {
    const searchPath = temp.absolutePath('a/b/c/d/e');
    const readdir = fsPromises.readdir.bind(fsPromises);
    const readdirSync = fs.readdirSync.bind(fs);
    vi.spyOn(fsPromises, 'readdir').mockImplementation(async (p) =>
      p === searchPath ? ['package.json', 'PACKAGE.YAML'] : await readdir(p),
    );
    vi.spyOn(fs, 'readdirSync').mockImplementation((p, options) =>
      p === searchPath
        ? ['package.json', 'PACKAGE.YAML']
        : readdirSync(p, options as never),
    );

    const options = { searchStrategy: 'project' as const };
    const result = {
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    };
    expect(await cosmiconfig('foo', options).search(searchPath)).toEqual(
      result,
    );
    expect(cosmiconfigSync('foo', options).search(searchPath)).toEqual(result);
  });

  test('finds a search place when a directory listing uses another Unicode form', async () => {
    const searchPath = temp.absolutePath('a/b/c/d/e');
    const filepath = temp.absolutePath('a/b/c/d/e/caf\u00e9.json');
    fs.writeFileSync(filepath, '{"found": true}');
    const readdir = fsPromises.readdir.bind(fsPromises);
    const readdirSync = fs.readdirSync.bind(fs);
    vi.spyOn(fsPromises, 'readdir').mockImplementation(async (p) =>
      p === searchPath ? ['cafe\u0301.json'] : await readdir(p),
    );
    vi.spyOn(fs, 'readdirSync').mockImplementation((p, options) =>
      p === searchPath ? ['cafe\u0301.json'] : readdirSync(p, options as never),
    );

    const options = {
      searchStrategy: 'none' as const,
      searchPlaces: ['caf\u00e9.json'],
    };
    const result = { filepath, config: { found: true } };
    expect(await cosmiconfig('foo', options).search(searchPath)).toEqual(
      result,
    );
    expect(cosmiconfigSync('foo', options).search(searchPath)).toEqual(result);
  });

  test('skips a subdirectory that disappeared after its parent was listed', async () => {
    const searchPath = temp.absolutePath('a/b/c/d/e');
    const filepath = temp.absolutePath('a/b/c/d/e/config.json');
    fs.writeFileSync(filepath, '{"found": true}');
    const readdir = fsPromises.readdir.bind(fsPromises);
    const readdirSync = fs.readdirSync.bind(fs);
    vi.spyOn(fsPromises, 'readdir').mockImplementation(async (p) =>
      p === searchPath ? ['removed', 'config.json'] : await readdir(p),
    );
    vi.spyOn(fs, 'readdirSync').mockImplementation((p, options) =>
      p === searchPath
        ? ['removed', 'config.json']
        : readdirSync(p, options as never),
    );

    const options = {
      searchStrategy: 'none' as const,
      searchPlaces: ['removed/config.json', 'config.json'],
    };
    const result = { filepath, config: { found: true } };
    expect(await cosmiconfig('foo', options).search(searchPath)).toEqual(
      result,
    );
    expect(cosmiconfigSync('foo', options).search(searchPath)).toEqual(result);
  });

  test.each(['ENOENT', 'ENOTDIR'])(
    'preserves the stat outcome after a directory listing fails (%s)',
    async (code) => {
      const searchPath = temp.absolutePath('a/b/c/d/e');
      const listingError = Object.assign(new Error('cannot list directory'), {
        code: 'EPERM',
      });
      const statError = Object.assign(new Error('cannot stat directory'), {
        code,
      });
      const readdir = fsPromises.readdir.bind(fsPromises);
      const readdirSync = fs.readdirSync.bind(fs);
      const stat = fsPromises.stat.bind(fsPromises);
      const statSync = fs.statSync.bind(fs);
      vi.spyOn(fsPromises, 'readdir').mockImplementation(async (p) => {
        if (p === searchPath) throw listingError;
        return await readdir(p);
      });
      vi.spyOn(fs, 'readdirSync').mockImplementation((p, options) => {
        if (p === searchPath) throw listingError;
        return readdirSync(p, options as never);
      });
      vi.spyOn(fsPromises, 'stat').mockImplementation(async (p) => {
        if (p === searchPath) throw statError;
        return await stat(p);
      });
      vi.spyOn(fs, 'statSync').mockImplementation((p, options) => {
        if (p === searchPath) throw statError;
        return statSync(p, options as never);
      });

      const options = { searchStrategy: 'none' as const };
      const result = cosmiconfig('foo', options).search(searchPath);
      if (code === 'ENOENT') {
        expect(await result).toBeNull();
        expect(cosmiconfigSync('foo', options).search(searchPath)).toBeNull();
      } else {
        await expect(result).rejects.toBe(statError);
        expect(() =>
          cosmiconfigSync('foo', options).search(searchPath),
        ).toThrow(statError);
      }
    },
  );

  test('async and sync skip stat calls when checking project boundary', async () => {
    const searchPath = temp.absolutePath('a/b/c/d/e');
    const statSpy = vi.spyOn(fsPromises, 'stat');
    const statSyncSpy = vi.spyOn(fs, 'statSync');

    const asyncResult = await cosmiconfig('foo', {
      searchStrategy: 'project',
    }).search(searchPath);
    expect(asyncResult).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
    expect(statSpy).toHaveBeenCalledTimes(0);

    const syncResult = cosmiconfigSync('foo', {
      searchStrategy: 'project',
    }).search(searchPath);
    expect(syncResult).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
    expect(statSyncSpy).toHaveBeenCalledTimes(0);
  });

  test('async and sync deduplicate concurrent readdir calls and detect EACCES on project boundary', async () => {
    temp.createDir('a/b/c/d/e/s1');
    temp.createDir('a/b/c/d/e/s2');
    const readdirSpy = vi.spyOn(fsPromises, 'readdir');
    const explorer = cosmiconfig('foo', { searchStrategy: 'project' });

    const [r1, r2] = await Promise.all([
      explorer.search(temp.absolutePath('a/b/c/d/e/s1')),
      explorer.search(temp.absolutePath('a/b/c/d/e/s2')),
    ]);
    expect(r1).toEqual({
      filepath: temp.absolutePath('a/b/c/d/.foorc'),
      config: { foundInD: true },
    });
    expect(r2).toEqual(r1);
    const parentCalls = temp
      .getSpyPathCalls(readdirSpy)
      .filter((p) => p === 'a/b/c/d/e');
    expect(parentCalls).toHaveLength(1);
  });

  test('sync handles EACCES on project boundary with existing package.json', () => {
    const searchPath = temp.absolutePath('a/b/c/d');
    const eacces = Object.assign(new Error('permission denied'), {
      code: 'EACCES',
    });
    const origReaddirSync = fs.readdirSync.bind(fs);
    vi.spyOn(fs, 'readdirSync').mockImplementation((p, options) => {
      if (p === searchPath) {
        throw eacces;
      }
      return origReaddirSync(p, options as never);
    });
    const explorer = cosmiconfigSync('bar', { searchStrategy: 'project' });
    expect(explorer.search(searchPath)).toBeNull();
  });

  test('async handles EACCES on project boundary with existing package.json', async () => {
    const searchPath = temp.absolutePath('a/b/c/d');
    const eacces = Object.assign(new Error('permission denied'), {
      code: 'EACCES',
    });
    const origReaddir = fsPromises.readdir.bind(fsPromises);
    vi.spyOn(fsPromises, 'readdir').mockImplementation(async (p) => {
      if (p === searchPath) {
        throw eacces;
      }
      return await origReaddir(p);
    });
    const explorer = cosmiconfig('bar', { searchStrategy: 'project' });
    expect(await explorer.search(searchPath)).toBeNull();
  });
});
