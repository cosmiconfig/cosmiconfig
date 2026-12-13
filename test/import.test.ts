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

  describe('imports files given as objects', () => {
    beforeEach(() => {
      temp.createFile('foo.base.yml', 'bar: 3\nbaz: 4');
      temp.createFile('foo.base2.yml', 'baz: 5\nqux: 6');
      temp.createFile('foo.base3.yml', 'qux: 7');
      temp.createFile(
        'foo.yml',
        '$import:\n  - file: foo.base.yml\n    required: true\n  - foo.base2.yml\n  - file: foo.base3.yml\nfoo: 1\nbar: 2',
      );
      temp.createFile(
        'single.yml',
        '$import:\n  file: foo.base.yml\n  required: true\nfoo: 1',
      );
    });

    const file = temp.absolutePath('foo.yml');
    const singleFile = temp.absolutePath('single.yml');
    const checkResult = (result: any) => {
      expect(result.config).toEqual({ foo: 1, bar: 2, baz: 5, qux: 7 });
    };
    const checkSingleResult = (result: any) => {
      expect(result.config).toEqual({ foo: 1, bar: 3, baz: 4 });
    };

    test('async', async () => {
      const explorer = cosmiconfig('import-tests');
      checkResult(await explorer.load(file));
      checkSingleResult(await explorer.load(singleFile));
    });

    test('sync', () => {
      const explorer = cosmiconfigSync('import-tests');
      checkResult(explorer.load(file));
      checkSingleResult(explorer.load(singleFile));
    });
  });

  describe('errors when importing something that is not a file reference', () => {
    const message = 'a string, an object with a "file" string, or a list of';

    describe.each([
      ['a number', '$import: 3'],
      ['a number in a list', '$import: [foo.base.yml, 3]'],
      ['a nested list', '$import: [[foo.base.yml]]'],
      ['null', '$import: null'],
      ['an object without a file', '$import:\n  required: true'],
      ['an object with a non-string file', '$import:\n  file: 3'],
    ])('%s', (_, importKey) => {
      beforeEach(() => {
        temp.createFile('foo.base.yml', 'bar: 3');
        temp.createFile('foo.yml', `${importKey}\nfoo: 1\nbar: 2`);
      });

      const file = temp.absolutePath('foo.yml');

      test('async', async () => {
        await expect(
          async () => await cosmiconfig('import-tests').load(file),
        ).rejects.toThrow(message);
      });

      test('sync', () => {
        expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(
          message,
        );
      });
    });
  });

  describe('errors when required is not a boolean', () => {
    beforeEach(() => {
      temp.createFile('foo.base.yml', 'bar: 3');
      temp.createFile(
        'foo.yml',
        '$import:\n  file: foo.base.yml\n  required: "yes"\nfoo: 1',
      );
    });

    const file = temp.absolutePath('foo.yml');
    const message = 'Key "required" of an $import entry must be a boolean';

    test('async', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').load(file),
      ).rejects.toThrow(message);
    });

    test('sync', () => {
      expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(message);
    });
  });

  describe('ignores an import that does not exist', () => {
    describe.each([
      ['as a string', '$import: foo.base.yml'],
      ['as an object', '$import:\n  file: foo.base.yml'],
      [
        'as an object that is not required',
        '$import:\n  file: foo.base.yml\n  required: false',
      ],
      ['next to one that exists', '$import: [foo.base.yml, foo.base2.yml]'],
    ])('%s', (_, importKey) => {
      beforeEach(() => {
        temp.createFile('package.json', '{}');
        temp.createFile('foo.base2.yml', 'foo: 3\nbar: 2');
        temp.createFile('.import-testsrc.yml', `${importKey}\nfoo: 1\nbar: 2`);
      });

      const file = temp.absolutePath('.import-testsrc.yml');
      const checkResult = (result: any) => {
        expect(result).toEqual({ config: { foo: 1, bar: 2 }, filepath: file });
      };

      test('async load', async () => {
        checkResult(await cosmiconfig('import-tests').load(file));
      });

      test('sync load', () => {
        checkResult(cosmiconfigSync('import-tests').load(file));
      });

      test('async search', async () => {
        checkResult(await cosmiconfig('import-tests').search(temp.dir));
      });

      test('sync search', () => {
        checkResult(cosmiconfigSync('import-tests').search(temp.dir));
      });
    });
  });

  describe('errors when a required import does not exist', () => {
    describe.each([
      ['directly', '$import:\n  file: foo.base.yml\n  required: true'],
      [
        'after an import that is not required',
        '$import:\n  - foo.base2.yml\n  - file: foo.base.yml\n    required: true',
      ],
      ['inside an import that is not required', '$import: foo.nested.yml'],
    ])('%s', (_, importKey) => {
      beforeEach(() => {
        temp.createFile('package.json', '{}');
        temp.createFile(
          'foo.nested.yml',
          '$import:\n  file: foo.base.yml\n  required: true',
        );
        temp.createFile('.import-testsrc.yml', `${importKey}\nfoo: 1`);
      });

      const file = temp.absolutePath('.import-testsrc.yml');
      const error = {
        code: 'ENOENT',
        path: temp.absolutePath('foo.base.yml'),
      };

      test('async load', async () => {
        await expect(
          async () => await cosmiconfig('import-tests').load(file),
        ).rejects.toMatchObject(error);
      });

      test('sync load', () => {
        expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(
          expect.objectContaining(error),
        );
      });

      test('async search', async () => {
        await expect(
          async () => await cosmiconfig('import-tests').search(temp.dir),
        ).rejects.toMatchObject(error);
      });

      test('sync search', () => {
        expect(() => cosmiconfigSync('import-tests').search(temp.dir)).toThrow(
          expect.objectContaining(error),
        );
      });
    });
  });

  describe('errors when an import that is not required cannot be read', () => {
    beforeEach(() => {
      temp.createFile('package.json', '{}');
      temp.createDir('foo.base.yml');
      temp.createFile('.import-testsrc.yml', '$import: foo.base.yml\nfoo: 1');
    });

    const file = temp.absolutePath('.import-testsrc.yml');
    const error = { code: 'EISDIR' };

    test('async load', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').load(file),
      ).rejects.toMatchObject(error);
    });

    test('sync load', () => {
      expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(
        expect.objectContaining(error),
      );
    });

    test('async search', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').search(temp.dir),
      ).rejects.toMatchObject(error);
    });

    test('sync search', () => {
      expect(() => cosmiconfigSync('import-tests').search(temp.dir)).toThrow(
        expect.objectContaining(error),
      );
    });
  });

  describe('errors when an import that is not required is malformed', () => {
    beforeEach(() => {
      temp.createFile('package.json', '{}');
      temp.createFile('foo.base.json', '{"bar": ');
      temp.createFile('.import-testsrc.yml', '$import: foo.base.json\nfoo: 1');
    });

    const file = temp.absolutePath('.import-testsrc.yml');
    const error = { filepath: temp.absolutePath('foo.base.json') };

    test('async load', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').load(file),
      ).rejects.toMatchObject(error);
    });

    test('sync load', () => {
      expect(() => cosmiconfigSync('import-tests').load(file)).toThrow(
        expect.objectContaining(error),
      );
    });

    test('async search', async () => {
      await expect(
        async () => await cosmiconfig('import-tests').search(temp.dir),
      ).rejects.toMatchObject(error);
    });

    test('sync search', () => {
      expect(() => cosmiconfigSync('import-tests').search(temp.dir)).toThrow(
        expect.objectContaining(error),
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

  describe('errors when trying to import itself through an object', () => {
    beforeEach(() => {
      temp.createFile('foo.yml', '$import:\n  file: foo.yml\nfoo: 1');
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
      temp.createFile('foo.base2.yml', '$import:\n  file: foo.base.yml');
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
