import { expect } from 'chai';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const connect = require('../lib/connect.js');

const credentials = { username: 'user', accessKey: 'key', tunnelIdentifier: 'my-tunnel' };

function jsonResponse(body, status = 200) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

async function expectRejection(promise, pattern) {
  try {
    await promise;
  } catch (err) {
    expect(err).to.be.instanceof(Error);
    expect(err.message).to.match(pattern);
    return err;
  }
  throw new Error('Expected promise to reject');
}

describe('connect.prepareScBinary()', function() {
  it('preserves the SC binary path through tunnel cleanup', async function() {
    const binPath = await connect.prepareScBinary({ logger() {} }, {
      ensureScBinaryAsync: async () => '/tmp/sc',
      stopExistingTunnelsAsync: async () => {}
    });
    expect(binPath).to.equal('/tmp/sc');
  });
});

describe('connect.waitForApiReadiness()', function() {
  this.timeout(5000);

  it('resolves when a matching tunnel is ready', async function() {
    const calls = [];
    const fetch = async (url, init) => {
      calls.push({ url, init });
      return jsonResponse([{ tunnel_identifier: 'my-tunnel', is_ready: calls.length > 1 }]);
    };

    await connect.waitForApiReadiness(credentials, { maxRetries: 5, interval: 10, fetch });

    expect(calls).to.have.length(2);
    expect(calls[0].url).to.equal('https://api.us-west-1.saucelabs.com/rest/v1/user/tunnels?full=1');
    expect(calls[0].init.headers.Authorization).to.equal('Basic ' + Buffer.from('user:key').toString('base64'));
  });

  it('ignores other tunnels', async function() {
    const fetch = async () => jsonResponse([{ tunnel_identifier: 'other', is_ready: true }]);

    await expectRejection(
      connect.waitForApiReadiness(credentials, { maxRetries: 2, interval: 10, fetch }),
      /API readiness timed out/
    );
  });

  it('retries after network errors and server errors', async function() {
    let calls = 0;
    const fetch = async () => {
      calls++;
      if (calls === 1) { throw new TypeError('fetch failed'); }
      if (calls === 2) { return jsonResponse({ message: 'oops' }, 500); }
      return jsonResponse([{ tunnel_identifier: 'my-tunnel', is_ready: true }]);
    };

    await connect.waitForApiReadiness(credentials, { maxRetries: 5, interval: 10, fetch });
    expect(calls).to.equal(3);
  });

  it('rejects when credentials are missing', async function() {
    await expectRejection(
      connect.waitForApiReadiness({ tunnelIdentifier: 'my-tunnel' }, { maxRetries: 5, interval: 10 }),
      /SAUCE_USERNAME and SAUCE_ACCESS_KEY/
    );
  });

  it('rejects immediately on authentication failure', async function() {
    let calls = 0;
    const fetch = async () => {
      calls++;
      return jsonResponse(undefined, 401);
    };

    await expectRejection(
      connect.waitForApiReadiness({ ...credentials, accessKey: 'bad-key' }, { maxRetries: 5, interval: 10, fetch }),
      /authentication failed \(HTTP 401\)/
    );
    expect(calls).to.equal(1);
  });

  it('rejects after max retries', async function() {
    let calls = 0;
    const fetch = async () => {
      calls++;
      return jsonResponse([{ tunnel_identifier: 'my-tunnel', is_ready: false }]);
    };

    await expectRejection(
      connect.waitForApiReadiness(credentials, { maxRetries: 3, interval: 10, fetch }),
      /API readiness timed out.*my-tunnel/
    );
    expect(calls).to.equal(3);
  });

  it('stops polling when aborted', async function() {
    const controller = new AbortController();
    let calls = 0;
    const fetch = async () => {
      calls++;
      return jsonResponse([]);
    };

    const waiting = connect.waitForApiReadiness(credentials, {
      maxRetries: 1000, interval: 10, fetch, signal: controller.signal
    });
    setTimeout(() => controller.abort(new Error('connect failed')), 50);

    await expectRejection(waiting, /connect failed/);
    const callsAtAbort = calls;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls).to.equal(callsAtAbort);
  });
});
