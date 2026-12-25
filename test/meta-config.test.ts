import {
  describe,
  beforeEach,
  afterAll,
  test,
  expect,
  afterEach,
  vi,
  SpyInstance,
} from 'vitest';
import fs from 'fs';
import fsPromises from 'fs/promises';
import { cosmiconfig, cosmiconfigSync, Options, OptionsSync } from '../src';
import { TempDir } from './util';

describe('cosmiconfig meta config', () => {
  const temp = new TempDir();

  beforeEach(() => {
    temp.clean();
  });

  afterAll(() => {
    // Remove temp.dir created for tests
    temp.deleteTempDir();
  });

  test('throws when trying to supply loaders', () => {
    temp.createFile('.config/config.yml', 'cosmiconfig:\n  loaders: []');

    const currentDir = process.cwd();
    process.chdir(temp.dir);

    expect(() => cosmiconfigSync('foo')).toThrow();

    process.chdir(currentDir);
  });

  test('throws when trying to supply searchStrategy', () => {
    temp.createFile(
      '.config/config.yml',
      'cosmiconfig:\n  searchStrategy: "global"',
    );

    const currentDir = process.cwd();
    process.chdir(temp.dir);

    expect(() => cosmiconfigSync('foo')).toThrow();

    process.chdir(currentDir);
  });

  describe('uses user-configured searchPlaces without placeholders', () => {
    const currentDir = process.cwd();

    beforeEach(() => {
      temp.createDir('sub');
      temp.createFile('.foorc', 'a: b');
      temp.createFile('.foo-config', 'a: c');

      process.chdir(temp.dir);
    });

    afterEach(() => {
      process.chdir(currentDir);
    });

    async function runTest() {
      const file = temp.absolutePath('.foo-config');
      const startDir = temp.absolutePath('sub');
      const explorerOptions = { stopDir: temp.absolutePath('.') };

      const readFileSyncSpy = vi.spyOn(fs, 'readFileSync');
      const explorer = cosmiconfig('foo', explorerOptions);
      expect(
        temp
          .getSpyPathCalls(readFileSyncSpy)
          .filter((path) => !path.includes('/node_modules/')),
      ).toEqual([
        'package.json',
        'package.yaml',
        '.config/config.json',
        '.config/config.yaml',
        '.config/config.yml',
      ]);
      readFileSyncSpy.mockClear();

      const readFileSpy = vi.spyOn(fsPromises, 'readFile');
      const result = await explorer.search(startDir);
      expect(temp.getSpyPathCalls(readFileSpy)).toEqual([
        '.config/config.yml',
        'sub/.foo-config',
        'sub/.foo.config.yml',
        '.foo-config',
      ]);

      expect(result).toEqual({
        config: { a: 'c' },
        filepath: file,
      });
    }

    test('without placeholder', async () => {
      temp.createFile(
        '.config/config.yml',
        'cosmiconfig:\n  searchPlaces: [".foo-config", ".foo.config.yml"]\n  mergeSearchPlaces: false',
      );
      await runTest();
    });

    test('with placeholder', async () => {
      temp.createFile(
        '.config/config.yml',
        'cosmiconfig:\n  searchPlaces: [".{name}-config", ".{name}.config.yml"]\n  mergeSearchPlaces: false',
      );
      await runTest();
    });
  });

  describe('checks config in meta file', () => {
    const currentDir = process.cwd();

    beforeEach(() => {
      temp.createDir('sub');
      temp.createFile('.foo-config', 'a: c');
      process.chdir(temp.dir);
    });

    afterEach(() => {
      process.chdir(currentDir);
    });

    describe('not existing', () => {
      beforeEach(() => {
        temp.createFile(
          '.config/config.yml',
          'cosmiconfig:\n  searchPlaces: [".foo-config"]',
        );
      });

      const file = temp.absolutePath('.foo-config');
      const explorerOptions: Partial<Options & OptionsSync> = {
        stopDir: temp.absolutePath('.'),
        ignoreEmptySearchPlaces: false,
      };

      function checkResult(
        constructFiles: Array<string>,
        readFileSpy: SpyInstance,
        result: any,
      ) {
        expect(
          constructFiles.filter((path) => !path.includes('/node_modules/')),
        ).toEqual([
          'package.json',
          'package.yaml',
          '.config/config.json',
          '.config/config.yaml',
          '.config/config.yml',
        ]);

        expect(
          temp
            .getSpyPathCalls(readFileSpy)
            .filter((path) => !path.includes('/node_modules/')),
        ).toEqual(['.config/config.yml', '.foo-config']);
        expect(result).toEqual({
          config: { a: 'c' },
          filepath: file,
        });
      }

      test('async', async () => {
        const readFileSyncSpy = vi.spyOn(fs, 'readFileSync');
        const explorer = cosmiconfig('foo', explorerOptions);
        const constructFiles = temp.getSpyPathCalls(readFileSyncSpy);
        readFileSyncSpy.mockClear();

        const readFileSpy = vi.spyOn(fsPromises, 'readFile');
        const result = await explorer.search(temp.dir);
        checkResult(constructFiles, readFileSpy, result);
      });

      test('sync', () => {
        const readFileSyncSpy = vi.spyOn(fs, 'readFileSync');
        const explorer = cosmiconfigSync('foo', explorerOptions);
        const constructFiles = temp.getSpyPathCalls(readFileSyncSpy);
        readFileSyncSpy.mockClear();

        const result = explorer.search(temp.dir);
        checkResult(constructFiles, readFileSyncSpy, result);
      });
    });

    describe('existing', () => {
      beforeEach(() => {
        temp.createFile('.config/config.yml', 'foo:\n  a: d');
      });

      function checkResult(readFileSpy: SpyInstance, result: any) {
        expect(temp.getSpyPathCalls(readFileSpy)).toEqual([
          '.config/config.yml',
        ]);
        expect(result).toEqual({
          config: { a: 'd' },
          filepath: temp.absolutePath('.config/config.yml'),
        });
      }

      const explorerOptions = { stopDir: temp.absolutePath('.') };

      test('async', async () => {
        const explorer = cosmiconfig('foo', explorerOptions);
        const readFileSpy = vi.spyOn(fsPromises, 'readFile');
        const result = await explorer.search(temp.dir);
        checkResult(readFileSpy, result);
      });

      test('sync', () => {
        const explorer = cosmiconfigSync('foo', explorerOptions);
        const readFileSpy = vi.spyOn(fs, 'readFileSync');
        const result = explorer.search(temp.dir);
        checkResult(readFileSpy, result);
      });
    });
  });

  describe('meta config in package files', () => {
    const currentDir = process.cwd();

    beforeEach(() => {
      temp.createFile('.foorc', 'a: b');
      temp.createFile('.foo-config', 'a: c');
      process.chdir(temp.dir);
    });

    afterEach(() => {
      process.chdir(currentDir);
    });

    describe('uses searchPlaces from package.json', () => {
      beforeEach(() => {
        temp.createFile(
          'package.json',
          JSON.stringify({
            cosmiconfig: {
              searchPlaces: ['.{name}-config'],
              mergeSearchPlaces: false,
            },
          }),
        );
      });

      const expected = {
        config: { a: 'c' },
        filepath: temp.absolutePath('.foo-config'),
      };

      test('async', async () => {
        const explorer = cosmiconfig('foo', {
          stopDir: temp.absolutePath('.'),
        });
        expect(await explorer.search(temp.dir)).toEqual(expected);
      });

      test('sync', () => {
        const explorer = cosmiconfigSync('foo', {
          stopDir: temp.absolutePath('.'),
        });
        expect(explorer.search(temp.dir)).toEqual(expected);
      });
    });

    describe('loads tool config from package.json meta config without double extraction', () => {
      beforeEach(() => {
        temp.createFile(
          'package.json',
          JSON.stringify({
            cosmiconfig: {
              searchPlaces: [],
              mergeSearchPlaces: false,
            },
            foo: {
              foo: 'nested',
              a: 'd',
            },
          }),
        );
      });

      const expected = {
        config: { foo: 'nested', a: 'd' },
        filepath: temp.absolutePath('package.json'),
      };

      test('async', async () => {
        const explorer = cosmiconfig('foo', {
          searchPlaces: ['.foorc'],
          stopDir: temp.absolutePath('.'),
        });
        expect(await explorer.search(temp.dir)).toEqual(expected);
      });

      test('sync', () => {
        const explorer = cosmiconfigSync('foo', {
          searchPlaces: ['.foorc'],
          stopDir: temp.absolutePath('.'),
        });
        expect(explorer.search(temp.dir)).toEqual(expected);
      });
    });

    test('throws when package.json meta config supplies loaders', () => {
      temp.createFile(
        'package.json',
        JSON.stringify({ cosmiconfig: { loaders: [] } }),
      );

      expect(() => cosmiconfigSync('foo')).toThrow(
        'Can not specify loaders in meta config file',
      );
    });

    test('throws when package.json meta config supplies searchStrategy', () => {
      temp.createFile(
        'package.json',
        JSON.stringify({ cosmiconfig: { searchStrategy: 'global' } }),
      );

      expect(() => cosmiconfigSync('foo')).toThrow(
        'Can not specify searchStrategy in meta config file',
      );
    });

    describe('ignores package.json without cosmiconfig key and uses .config/config.yml', () => {
      beforeEach(() => {
        temp.createFile('package.json', JSON.stringify({ name: 'app' }));
        temp.createFile(
          '.config/config.yml',
          'cosmiconfig:\n  searchPlaces: [".foo-config"]\n  mergeSearchPlaces: false',
        );
      });

      const expected = {
        config: { a: 'c' },
        filepath: temp.absolutePath('.foo-config'),
      };

      test('async', async () => {
        const explorer = cosmiconfig('foo', {
          stopDir: temp.absolutePath('.'),
        });
        expect(await explorer.search(temp.dir)).toEqual(expected);
      });

      test('sync', () => {
        const explorer = cosmiconfigSync('foo', {
          stopDir: temp.absolutePath('.'),
        });
        expect(explorer.search(temp.dir)).toEqual(expected);
      });
    });

    describe('uses searchPlaces from package.yaml', () => {
      beforeEach(() => {
        temp.createFile(
          'package.yaml',
          'cosmiconfig:\n  searchPlaces: [".foo-config"]\n  mergeSearchPlaces: false',
        );
      });

      const expected = {
        config: { a: 'c' },
        filepath: temp.absolutePath('.foo-config'),
      };

      test('async', async () => {
        const explorer = cosmiconfig('foo', {
          stopDir: temp.absolutePath('.'),
        });
        expect(await explorer.search(temp.dir)).toEqual(expected);
      });

      test('sync', () => {
        const explorer = cosmiconfigSync('foo', {
          stopDir: temp.absolutePath('.'),
        });
        expect(explorer.search(temp.dir)).toEqual(expected);
      });
    });

    describe('loads tool config from package.yaml meta config', () => {
      beforeEach(() => {
        temp.createFile(
          'package.yaml',
          'cosmiconfig:\n  searchPlaces: []\n  mergeSearchPlaces: false\nfoo:\n  a: d',
        );
      });

      const expected = {
        config: { a: 'd' },
        filepath: temp.absolutePath('package.yaml'),
      };

      test('async', async () => {
        const explorer = cosmiconfig('foo', {
          searchPlaces: ['.foorc'],
          stopDir: temp.absolutePath('.'),
        });
        expect(await explorer.search(temp.dir)).toEqual(expected);
      });

      test('sync', () => {
        const explorer = cosmiconfigSync('foo', {
          searchPlaces: ['.foorc'],
          stopDir: temp.absolutePath('.'),
        });
        expect(explorer.search(temp.dir)).toEqual(expected);
      });
    });
  });
});
