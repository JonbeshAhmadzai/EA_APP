import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript';
import tseslint from 'typescript-eslint';

/**
 * Trade figures are calculated in sql/ only, where the same queries are tested in Python. This rule refuses
 * arithmetic with numbers in the app. Counting (`index + 1`) is fine. Anything else needs a comment that says
 * why it isn't a trade figure.
 */
const noFigures = {
  meta: {
    type: 'problem',
    messages: {
      arithmetic:
        'Calculate trade figures in sql/, not here. If this is not a trade figure, say so in a disable comment.',
    },
    schema: [],
  },
  create(context) {
    const { program, esTreeNodeToTSNodeMap } = context.sourceCode.parserServices;
    const checker = program.getTypeChecker();
    const isNumber = (node) => {
      const type = checker.getNonNullableType(
        checker.getBaseTypeOfLiteralType(
          checker.getTypeAtLocation(esTreeNodeToTSNodeMap.get(node)),
        ),
      );
      return Boolean(
        type.flags & (ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.Any),
      );
    };
    const isCount = (node) =>
      node.type === 'Literal' && Number.isInteger(node.value) && node.value <= 12;
    const check = (node) => {
      const operator = node.operator.replace(/=$/, '');
      if (!['+', '-', '*', '/', '%', '**'].includes(operator)) return;
      if (['+', '-'].includes(operator) && (isCount(node.left) || isCount(node.right))) return;
      if (isNumber(node.left) && isNumber(node.right))
        context.report({ node, messageId: 'arithmetic' });
    };
    const checkSql = (node, text) => {
      if (/\b(sum|avg)\s*\(/i.test(text)) context.report({ node, messageId: 'arithmetic' });
    };
    return {
      Literal: (node) => {
        checkSql(node, String(node.value));
      },
      TemplateElement: (node) => {
        checkSql(node, node.value.raw);
      },
      'MemberExpression[object.name="Math"][property.name=/^(hypot|sumPrecise)$/]': (node) => {
        context.report({ node, messageId: 'arithmetic' });
      },
      BinaryExpression: check,
      AssignmentExpression: (node) => {
        if (node.operator !== '=') check(node);
      },
    };
  },
};

export default defineConfig(
  globalIgnores([
    'dist',
    'dist-accounts',
    'gallery',
    'test-results',
    'playwright-report',
    'coverage',
  ]),
  js.configs.recommended,
  { files: ['scripts/*.js'], languageOptions: { globals: globals.node } },
  { files: ['service-worker.js'], languageOptions: { globals: globals.serviceworker } },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, reactHooks.configs.flat.recommended],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.{test,stories}.{ts,tsx}', 'src/test/**'],
    plugins: { app: { rules: { 'no-figures': noFigures } } },
    rules: { 'app/no-figures': 'error' },
  },
  prettier,
);
