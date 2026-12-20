/**
 * @jest-environment node
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { compileCss, compileCssFile } from '../../helpers/compile-css.js';

describe('compile-css helper', () => {
    let dir;

    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compile-css-'));
        fs.writeFileSync(path.join(dir, 'vars.css'), '$gap: 8px;\n');
        fs.writeFileSync(path.join(dir, 'part.css'), "@import './vars.css';\n.a { margin: $gap; }\n");
    });

    afterAll(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    test('compileCssFile resolves the imports from the file and replaces the variables', async () => {
        const { css } = await compileCssFile(path.join(dir, 'part.css'));
        expect(css).toContain('margin: 8px');
        expect(css).not.toMatch(/\$gap/);
    });

    test('compileCss resolves the imports from the given place', async () => {
        const { root } = await compileCss("@import './vars.css';\n.b { padding: $gap; }", path.join(dir, 'x.css'));
        let value;
        root.walkDecls('padding', (decl) => {
            value = decl.value;
        });
        expect(value).toBe('8px');
    });

    test('the options are passed to postcss-simple-vars', async () => {
        let variables;
        await compileCssFile(path.join(dir, 'part.css'), {
            onVariables: (vars) => {
                variables = vars;
            },
        });
        expect(variables).toEqual({ gap: '8px' });
    });

    test('an unknown variable throws, as in the build', async () => {
        await expect(compileCss('.c { color: $nothing; }', path.join(dir, 'y.css'))).rejects.toThrow(/nothing/);
    });
});
