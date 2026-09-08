/** @type {import('ts-jest').JestConfigWithTsJest} */
export default {
  testEnvironment: 'node',
  testMatch: ['**/spec/**/*.spec.js'],
  collectCoverageFrom: ['src/**/*.js', '!src/static/**'],
  coverageDirectory: 'coverage',
  coverageProvider: 'v8',
};