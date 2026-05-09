module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/*.test.js'],
  collectCoverageFrom: ['hearts-core/src/**/*.js'],
  coverageThreshold: {
    global: { lines: 70 }
  }
};
