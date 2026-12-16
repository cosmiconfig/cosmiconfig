import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { cosmiconfig, cosmiconfigSync } from '../src';
import { TempDir } from './util';

describe('imports', () => {
  const temp = new TempDir();
  beforeEach(() => {
    temp.clean();
  });

  afterAll(() => {
    // Remove temp.dir created for tests
    temp.deleteTempDir();
  });

  describe('imports one file', () => {
    beforeEach(() => {
      temp.createFile('foo.base.yml', 'bar: 3\nbaz: 4');
      temp.createFile('foo.yml', '$import: foo.base.yml\nfoo: 1\nbar: 2');
    });

    const file = temp.absolutePath('foo.yml');
    const checkResult = (result: any) => {
      expect(result.config).toEqual({ foo: 1, bar: 2, baz: 4 });
    };

    test('async', async () => {
      const result = await cosmiconfig('import-tests').load(file);
      checkResult(result);
    });

    test('sync', () => {
      const result = cosmiconfigSync('import-tests').load(file);
      checkResult(result);
    });
  });

  describe('imports multiple files', () => {
    beforeEach(() => {
      temp.createFile('foo.base.yml', 'bar: 3\nbaz: 4');
      temp.createFile('foo.base2.yml', 'baz: 5');
      temp.createFile(
        'foo.yml',
        '$import:\n  - foo.base.yml\n  - foo.base2.yml\nfoo: 1\nbar: 2',
      );
    });

    const file = temp.absolutePath('foo.yml');
    const checkResult = (result: any) => {
      expect(result.config).toEqual({ foo: 1, bar: 2, baz: 5 });
    };

    test('async', async () => {
      const result = await cosmiconfig('import-tests').load(file);
      checkResult(result);
    });

    test('sync', () => {
      const result = cosmiconfigSync('import-tests').load(file);
      checkResult(result);
    });
  });

  describe('imports without configuration', () => {
    const file = temp.absolutePath('foo.yml');
    const cases = [
      { description: 'blank', contents: '  \n  ' },
      { description: 'null', contents: 'null' },
    ];

    beforeEach(() => {
      temp.createFile('base.yml', 'fromBase: true\noverride: false');
      temp.createFile(
        'foo.yml',
        '$import: [base.yml, empty.yml]\nfromLocal: true\noverride: true',
      );
    });

    const expected = { fromBase: true, fromLocal: true, override: true };

    test.each(cases)(
      'ignores a $description base file (async)',
      async ({ contents }) => {
        temp.createFile('empty.yml', contents);
        const result = await cosmiconfig('import-tests').load(file);
        expect(result.config).toEqual(expected);
      },
    );

    test.each(cases)(
      'ignores a $description base file (sync)',
      ({ contents }) => {
        temp.createFile('empty.yml', contents);
        const result = cosmiconfigSync('import-tests').load(file);
        expect(result.config).toEqual(expected);
      },
    );
  });

  describe('merges arrays by default', () => {
    beforeEach(() => {
      temp.createFile('foo.base.yml', 'foo: [1, 2]');
      temp.createFile('foo.yml', '$import: foo.base.yml\nfoo: [3, 4]');
    });

    const file = temp.absolutePath('foo.yml');
    const checkResult = (result: any) => {
      expect(result.config).toEqual({ foo: [1, 2, 3, 4] });
    };

    test('async', async () => {
      const result = await cosmiconfig('import-tests').load(file);
      checkResult(result);
    });

    test('sync', () => {
      const result = cosmiconfigSync('import-tests').load(file);
      checkResult(result);
    });
  });

  describe('overwrites arrays if merge is disabled', () => {
    beforeEach(() => {
      temp.createFile('foo.base.yml', 'foo: [1, 2]');
      temp.createFile('foo.yml', '$import: foo.base.yml\nfoo: [3, 4]');
    });

    const file = temp.absolutePath('foo.yml');
    const checkResult = (result: any) => {
      expect(result.config).toEqual({ foo: [3, 4] });
    };

    test('async', async () => {
      const result = await cosmiconfig('import-tests', {
        mergeImportArrays: false,
      }).load(file);
      checkResult(result);
    });

    test('sync', () => {
      const result = cosmiconfigSync('import-tests', {
        mergeImportArrays: false,
      }).load(file);
      checkResult(result);
    });
  });

  describe('merges nested objects by default', () => {
    beforeEach(() => {
      temp.createFile('foo.base.yml', 'outer:\n  bar: 3\n  baz: 4');
      temp.createFile(
        'foo.yml',
        '$import: foo.base.yml\nouter:\n  foo: 1\n  bar: 2',
      );
    });

    const file = temp.absolutePath('foo.yml');
    const checkResult = (result: any) => {
      expect(result.config).toEqual({ outer: { foo: 1, bar: 2, baz: 4 } });
    };

    test('async', async () => {
      const result = await cosmiconfig('import-tests').load(file);
      checkResult(result);
    });

    test('sync', () => {
      const result = cosmiconfigSync('import-tests').load(file);
      checkResult(result);
    });
  });

  describe('merges different file formats', () => {
    beforeEach(() => {
      temp.createFile('foo.base.json', '{"bar": 3, "baz": 4}');
      temp.createFile('foo.yml', '$import: foo.base.json\nfoo: 1\nbar: 2');
    });

    const file = temp.absolutePath('foo.yml');
    const checkResult = (result: any) => {
      expect(result.config).toEqual({ foo: 1, bar: 2, baz: 4 });
    };

    test('async', async () => {
      const result = await cosmiconfig('import-tests').load(file);
      checkResult(result);
    });

    test('sync', () => {
      const result = cosmiconfigSync('import-tests').load(file);
      checkResult(result);
    });
  });

  describe('imports a file which in turn imports another file', () => {
    beforeEach(() => {
      temp.createFile('foo.base.base.yml', 'bar: 3\nbaz: 4');
      temp.createFile('foo.base.yml', '$import: foo.base.base.yml\nbaz: 5');
      temp.createFile('foo.yml', '$import: foo.base.yml\nfoo: 1');
    });

    const file = temp.absolutePath('foo.yml');
    const checkResult = (result: any) => {
      expect(result.config).toEqual({ foo: 1, bar: 3, baz: 5 });
    };

    test('async', async () => {
      const result = await cosmiconfig('import-tests').load(file);
      checkResult(result);
    });

    test('sync', () => {
      const result = cosmiconfigSync('import-tests').load(file);
      checkResult(result);
    });
  });

  describe("errors when importing something that's not a string", () => {
    beforeEach(() => {
      temp.createFile('foo.yml', '$import: 3\nfoo: 1\nbar: 2');
    });

    const file = temp.absolutePath('foo.yml');

    test('async', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').load(file),
      ).rejects.toThrow('a string or a list of strings');
    });

    test('sync', () => {
      expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(
        'a string or a list of strings',
      );
    });
  });

  describe('errors when importing a file that does not exist', () => {
    beforeEach(() => {
      temp.createFile('foo.yml', '$import: foo.base.yml\nfoo: 1\nbar: 2');
    });

    const file = temp.absolutePath('foo.yml');

    test('async', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').load(file),
      ).rejects.toThrow('no such file or directory');
    });

    test('sync', () => {
      expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(
        'no such file or directory',
      );
    });
  });

  describe('errors when trying to import itself', () => {
    beforeEach(() => {
      temp.createFile('foo.yml', '$import: foo.yml\nfoo: 1\nbar: 2');
    });

    const file = temp.absolutePath('foo.yml');

    test('async', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').load(file),
      ).rejects.toThrow('Self-import detected');
    });

    test('sync', () => {
      expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(
        'Self-import detected',
      );
    });
  });

  describe('errors when trying to import circularly', () => {
    beforeEach(() => {
      temp.createFile('foo.base.yml', '$import: foo.base2.yml');
      temp.createFile('foo.base2.yml', '$import: foo.base.yml');
      temp.createFile('foo.yml', '$import: foo.base.yml\nfoo: 1\nbar: 2');
    });

    const file = temp.absolutePath('foo.yml');

    test('async', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').load(file),
      ).rejects.toThrow('Circular import detected');
    });

    test('sync', () => {
      expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(
        'Circular import detected',
      );
    });
  });

  describe('does not mutate imported JS module when merging', () => {
    beforeEach(() => {
      temp.createFile(
        'base.js',
        'module.exports = { rules: { base: true }, arr: [1] };',
      );
      temp.createFile(
        'a.json',
        '{"$import": "./base.js", "rules": {"a": true}, "arr": [2]}',
      );
      temp.createFile(
        'b.json',
        '{"$import": "./base.js", "rules": {"b": true}, "arr": [3]}',
      );
    });

    const fileA = temp.absolutePath('a.json');
    const fileB = temp.absolutePath('b.json');

    test('async', async () => {
      const explorer = cosmiconfig('import-tests');
      const resA = await explorer.load(fileA);
      const resB = await explorer.load(fileB);

      expect(resA.config).toEqual({
        rules: { base: true, a: true },
        arr: [1, 2],
      });
      expect(resB.config).toEqual({
        rules: { base: true, b: true },
        arr: [1, 3],
      });
    });

    test('sync', () => {
      const explorer = cosmiconfigSync('import-tests');
      const resA = explorer.load(fileA);
      const resB = explorer.load(fileB);

      expect(resA.config).toEqual({
        rules: { base: true, a: true },
        arr: [1, 2],
      });
      expect(resB.config).toEqual({
        rules: { base: true, b: true },
        arr: [1, 3],
      });
    });
  });
});
