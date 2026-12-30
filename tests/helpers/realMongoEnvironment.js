// WHAT: Lets one suite talk to a real local MongoDB: `ARCHIVE_TEST_MONGO=... npx jest <file> --env ./tests/helpers/realMongoEnvironment.js`
// WHY: Inside jest's sandbox the driver's handshake goes out empty ("Missing required sub-document 'driver'"), so the driver is loaded outside it.
const { TestEnvironment } = require('jest-environment-node');

module.exports = class extends TestEnvironment {
  async setup() {
    await super.setup();
    this.global.RealMongoClient = require('mongodb').MongoClient;
  }
};
