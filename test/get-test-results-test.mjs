import { expect } from 'chai';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const getTestResults = require('../lib/get-test-results.js');

describe('getTestResults()', function() {
  it('polls until the reporter returns a result', async function() {
    const values = [null, null, { passed: true }];
    const scripts = [];
    const evalAsync = async (script) => {
      scripts.push(script);
      return values.shift();
    };

    const result = await getTestResults(evalAsync, 10, 'reporter()');
    expect(result).to.deep.equal({ resultScript: { passed: true } });
    expect(scripts).to.deep.equal(['reporter()', 'reporter()', 'reporter()']);
  });

  it('rejects once the timeout has passed', async function() {
    const evalAsync = () => new Promise((resolve) => setTimeout(() => resolve(null), 20));

    try {
      await getTestResults(evalAsync, 0.05, 'reporter()');
    } catch (err) {
      expect(err.message).to.equal('Timeout: Element not there');
      return;
    }
    throw new Error('Expected a timeout');
  });
});
