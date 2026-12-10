module.exports = {
  testEnvironment: 'node',
  // lambda/tests は infra/shared のコピー（ほかのプロジェクトと同じ置き場）
  roots: ['<rootDir>/test', '<rootDir>/lambda/tests'],
  testMatch: ['**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': 'ts-jest'
  },
  setupFilesAfterEnv: ['aws-cdk-lib/testhelpers/jest-autoclean'],
};
