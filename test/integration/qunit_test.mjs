import { expect } from 'chai';
import launcher from '../../lib/index.js';
import { serveQUnit } from '../utils.mjs';

const { connect } = launcher;

const PORT = 7000;
const url = 'http://localhost:' + PORT;

function expectQUnitPassed(result) {
  expect(result).to.have.nested.property('body.passed', true, 'Marked tests as passed');
  expect(result).to.have.nested.property('body.custom-data.qunit');

  const qunitResult = result.body['custom-data'].qunit;
  expect(qunitResult.failed).to.eq(0);
  expect(qunitResult.passed).to.eq(4);
  expect(qunitResult.total).to.eq(4);
}

describe('QUnit - Integration', function() {
  this.timeout(300000);
  this.retries(2);

  let server;

  beforeEach(function (done) {
    serveQUnit(PORT, function(err, _server) {
      if (err) {
        return done(err);
      }

      server = _server;
      done();
    });
  });

  afterEach(function (done) {
    server.close(done);
  });

  it('runs qunit tests and reports the result', async function() {
    expectQUnitPassed(await launcher({ url }));
  });

  it('supports desktop browsers (selenium)', async function() {
    expectQUnitPassed(await launcher({
      url,
      platform: 'Windows',
      platformVersion: '10'
    }));
  });

  it('supports mobile browsers (appium)', async function() {
    expectQUnitPassed(await launcher({
      url,
      browser: 'Chrome',
      deviceName: 'Android GoogleAPI Emulator',
      deviceOrientation: 'portrait',
      platform: 'Android',
      platformVersion: '12.0'
    }));
  });

  it('works when controlling the tunnel manually', async function() {
    const tunnelId = 'Manual-' + (process.env.GITHUB_RUN_ID || 'saucie');

    const tunnel = await connect({
      username: process.env.SAUCE_USERNAME,
      accessKey: process.env.SAUCE_ACCESS_KEY,
      region: 'us-west',
      logger: console.log,
      tunnelIdentifier: tunnelId
    });

    try {
      const result = await launcher({
        url,
        connect: false,
        tunnelIdentifier: tunnelId
      });
      expect(result).to.have.nested.property('body.passed', true, 'Marked tests as passed');
      expect(result).to.have.nested.property('body.custom-data.qunit');
    } finally {
      await tunnel.close();
    }
  });

  it('fails when specifing a small timeout', async function() {
    let error;
    try {
      await launcher({ url, timeout: 1 });
    } catch (err) {
      error = err;
    }
    expect(error).to.be.instanceof(Error);
    expect(error.message).to.eq('Timeout: Element not there');
  });
});
