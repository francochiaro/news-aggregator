const ESM_DEPENDENCIES = [
  'linkedom',
  'css-select',
  'css-what',
  'htmlparser2',
  'entities',
  'domutils',
  'domhandler',
  'dom-serializer',
  'nth-check',
  'boolbase',
  'uhyphen',
  'html-escaper',
  'domelementtype',
  'cssomnom',
];

/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/e2e/'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
    // linkedom's CommonJS build requires ESM-only packages, so jest has to transpile them
    '^.+\\.m?js$': ['ts-jest', { tsconfig: { allowJs: true, module: 'commonjs', esModuleInterop: true }, isolatedModules: true }],
  },
  transformIgnorePatterns: [`/node_modules/(?!(${ESM_DEPENDENCIES.join('|')})/)`],
  collectCoverageFrom: [
    'src/lib/parsers/**/*.ts',
    '!src/lib/parsers/index.ts',
  ],
};
