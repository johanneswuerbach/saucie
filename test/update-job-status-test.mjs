import { expect } from 'chai';
import { createRequire } from 'node:module';

var require = createRequire(import.meta.url);
var updateJobStatus = require('../lib/update-job-status.js');

describe('updateJobStatus()', function() {
  var originalFetch = globalThis.fetch;

  afterEach(function() {
    globalThis.fetch = originalFetch;
  });

  function stubFetch(status, body, calls) {
    globalThis.fetch = function(url, init) {
      calls.push({ url: url, init: init });
      return Promise.resolve(new Response(body, { status: status }));
    };
  }

  it('PUTs the job data with basic auth and returns the parsed body', function() {
    var calls = [];
    stubFetch(200, JSON.stringify({ id: 'abc', passed: true }), calls);

    return updateJobStatus('abc', { username: 'user', accessKey: 'key' }, { passed: true }).then(function(body) {
      expect(body).to.deep.equal({ id: 'abc', passed: true });
      expect(calls).to.have.length(1);
      expect(calls[0].url).to.equal('https://api.us-west-1.saucelabs.com/rest/v1/user/jobs/abc');
      expect(calls[0].init.method).to.equal('PUT');
      expect(calls[0].init.headers.Authorization).to.equal('Basic ' + Buffer.from('user:key').toString('base64'));
      expect(JSON.parse(calls[0].init.body)).to.deep.equal({ passed: true });
    });
  });

  it('returns a non-JSON body as text', function() {
    stubFetch(401, 'Not authorized', []);

    return updateJobStatus('abc', { username: 'user', accessKey: 'bad' }, {}).then(function(body) {
      expect(body).to.equal('Not authorized');
    });
  });
});
