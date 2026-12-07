const net = require('node:net');

const remoteBrowser = require('./remote-browser');
const loadJsReporter = require('./js-testing-reporter');
const Config = require('./config');
const updateJobStatus = require('./update-job-status');
const getTestResults = require('./get-test-results');
const tunnel = require('./tunnel');

const TERMINATION_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

// Chrome on Sauce Labs VMs bypasses the SC proxy for loopback addresses (localhost/127.0.0.1).
// To work around this, we detect the local machine's outbound IP and substitute it into the URL.
// Chrome routes non-loopback IPs through the SC proxy, which tunnels back to the local server.
function resolveLocalhostUrl(url) {
  if (!/localhost|127\.0\.0\.1/.test(url)) {
    return Promise.resolve(url);
  }
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '8.8.8.8', port: 53 });
    socket.setTimeout(2000);
    socket.once('connect', () => {
      const ip = socket.localAddress;
      socket.destroy();
      console.log('# Resolved localhost to ' + ip + ' for SC tunnel routing');
      resolve(url.replace(/localhost|127\.0\.0\.1/, ip));
    });
    socket.once('error', () => resolve(url));
    socket.once('timeout', () => {
      socket.destroy();
      resolve(url);
    });
  });
}

// Runs fn with the resource's value and always disposes the resource afterwards
async function using(resourcePromise, fn) {
  const resource = await resourcePromise;
  try {
    return await fn(resource.value);
  } finally {
    await resource.dispose();
  }
}

function waitForTermination() {
  console.log('# Waiting for termination.');
  process.stdin.resume();
  return new Promise((resolve) => {
    for (const evt of TERMINATION_SIGNALS) {
      process.once(evt, () => {
        process.stdin.pause();
        console.log('Received: ' + evt);
        resolve();
      });
    }
  });
}

async function launch(options = {}) {
  const config = new Config(options);
  const auth = config.auth();

  if (!auth.username || !auth.accessKey) {
    throw new Error('Please, provide the username and the access key for SauceLabs. Use the option --help for more information.');
  }

  let closed = false;
  for (const evt of TERMINATION_SIGNALS) {
    process.on(evt, () => {
      closed = true;
    });
  }

  const url = await resolveLocalhostUrl(config.url);
  const jsReporter = await loadJsReporter();

  return using(tunnel(config), () => using(remoteBrowser(config.desired(), auth, url), async (browser) => {
    console.log('# Tests started.');

    if (!closed && config.attach) {
      await waitForTermination();
    }

    const obj = await getTestResults((script) => browser.eval(script), config.timeout, jsReporter);
    const data = obj.resultScript || {};
    data.passed = data.passed || data.failedCount === 0;

    const jobUrl = 'https://saucelabs.com/jobs/' + browser.sessionID;
    console.log(data.passed ? 'ok 1 - ' + jobUrl : 'not ok - ' + jobUrl);

    console.log('# Updating sauce job status');
    obj.body = await updateJobStatus(browser.sessionID, auth, data);
    return obj;
  }));
}

module.exports = launch;
