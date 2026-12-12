// jest.setup.js
// Mock environment variables
process.env.MONGODB_URI = 'mongodb://localhost:27017/test'
process.env.DB_NAME = 'messmass_test'

// WHAT: No test opens a real MongoDB connection.
// WHY: lib/mongodb.ts runs `getClientPromise()` when it is imported, and lib/db.ts imports
//     it, so any suite that reaches getDb() transitively (nine did) started a real
//     connect() to the dummy URI above, waited out the 15 s server-selection timeout, and
//     left a live timer behind: "A worker process has failed to exit gracefully", and with
//     `jest --runInBand` an unhandled MongoServerSelectionError after the run, exit code 1.
//     Three suites already mocked it one by one; this does it for all of them. A suite that
//     needs specific behaviour still calls jest.mock('@/lib/mongodb', ...) itself and wins.
jest.mock('@/lib/mongodb', () => ({
  __esModule: true,
  default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }),
}))

// WHAT: Mantine (pulled in by the design system's theme package, which lib/gdsAccent.ts reads colours from) loads
//     react-textarea-autosize, which reads document.documentElement at import time and fails in this node environment.
// WHY: No test renders a Mantine textarea; the stub keeps every suite that imports a logo or sport component loadable.
jest.mock('react-textarea-autosize', () => ({ __esModule: true, default: () => null }))

if (!(global.document && global.document.body)) {
  global.document = {
    createElement: () => ({}),
    body: {
      appendChild: () => {},
      removeChild: () => {},
    },
  }
}
