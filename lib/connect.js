const { spawn } = require('cross-spawn');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { setTimeout: sleep } = require('node:timers/promises');
const defaults = require('./default-options');

const SC_VERSION = '5.5.0';
const SC_BIN_DIR = path.join(__dirname, '..', '.sc-legacy');
const SAUCE_API = 'https://api.us-west-1.saucelabs.com/rest/v1';
const READINESS_REQUEST_TIMEOUT = 2000;

function getPlatformInfo() {
  switch (os.platform()) {
    case 'linux':  return { suffix: 'linux.x86_64',  ext: 'tar.gz', bin: 'sc' };
    case 'darwin': return { suffix: 'darwin.all',    ext: 'zip',    bin: 'sc' };
    case 'win32':  return { suffix: 'windows.x86_64', ext: 'zip',   bin: 'sc.exe' };
    default: throw new Error('Unsupported platform: ' + os.platform());
  }
}

function getScBinPath() {
  return path.join(SC_BIN_DIR, getPlatformInfo().bin);
}

function basicAuth(opts) {
  return 'Basic ' + Buffer.from(opts.username + ':' + opts.accessKey).toString('base64');
}

function tunnelsUrl(opts) {
  return `${SAUCE_API}/${encodeURIComponent(opts.username)}/tunnels`;
}

function withTimeout(signal, ms) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

// Waits between retries; rejects with the abort reason once `signal` is aborted
async function pause(ms, signal) {
  try {
    await sleep(ms, undefined, { signal });
  } catch (err) {
    throw signal && signal.aborted ? signal.reason : err;
  }
}

function extract(tmpFile, info) {
  const [command, args] = info.ext === 'tar.gz'
    ? ['tar', ['-xzf', tmpFile, '-C', SC_BIN_DIR]]
    : ['unzip', ['-o', tmpFile, '-d', SC_BIN_DIR]];

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code !== 0) {
        return reject(new Error('Extraction exited with code ' + code));
      }
      resolve();
    });
  });
}

async function downloadSc(logger) {
  const info = getPlatformInfo();
  const filename = `sauce-connect-${SC_VERSION}_${info.suffix}.${info.ext}`;
  const url = `https://saucelabs.com/downloads/sauce-connect/${SC_VERSION}/${filename}`;
  const tmpFile = path.join(SC_BIN_DIR, filename);

  await fsp.mkdir(SC_BIN_DIR, { recursive: true });

  if (logger) { logger('# Downloading Sauce Connect from ' + url); }

  const res = await fetch(url);
  if (res.status !== 200) {
    throw new Error(`HTTP ${res.status} downloading Sauce Connect from ${url}`);
  }

  try {
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmpFile));
    if (logger) { logger('# Extracting Sauce Connect'); }
    await extract(tmpFile, info);
  } finally {
    await fsp.rm(tmpFile, { force: true });
  }

  await fsp.chmod(getScBinPath(), 0o755);
}

async function ensureScBinary(logger) {
  const binPath = getScBinPath();
  try {
    await fsp.access(binPath, fs.constants.X_OK);
  } catch {
    await downloadSc(logger);
  }
  return binPath;
}

// Best effort: failures to list or delete tunnels never fail connect().
async function stopExistingTunnels(opts) {
  if (!opts.username || !opts.accessKey) { return; }

  const headers = { 'Authorization': basicAuth(opts) };

  let tunnels;
  try {
    const res = await fetch(tunnelsUrl(opts) + '?full=1', { headers });
    tunnels = await res.json();
  } catch {
    return;
  }
  if (!Array.isArray(tunnels)) { return; }

  const toStop = tunnels
    .filter((t) => !opts.tunnelIdentifier || t.tunnel_identifier === opts.tunnelIdentifier)
    .map((t) => t.id);

  if (toStop.length === 0) { return; }
  if (opts.logger) { opts.logger(`# Stopping ${toStop.length} existing tunnel(s) with name "${opts.tunnelIdentifier}"`); }

  await Promise.all(toStop.map((id) =>
    fetch(`${tunnelsUrl(opts)}/${encodeURIComponent(id)}`, { method: 'DELETE', headers })
      .then((res) => res.arrayBuffer())
      .catch(() => {})
  ));
}

async function waitForReadiness(port, { maxRetries, interval, signal }) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`http://localhost:${port}/readyz`, {
        signal: withTimeout(signal, READINESS_REQUEST_TIMEOUT)
      });
      await res.arrayBuffer();
      if (res.status === 200) { return; }
    } catch {
      if (signal && signal.aborted) { throw signal.reason; }
      // not reachable yet, retry
    }

    if (attempt >= maxRetries) {
      throw new Error(`Sauce Connect readiness check timed out after ${maxRetries} retries`);
    }
    await pause(interval, signal);
  }
}

async function waitForApiReadiness(opts, {
  maxRetries = defaults.apiReadyMaxRetries,
  interval = defaults.apiReadyInterval,
  signal,
  fetch: fetchFn = fetch
} = {}) {
  if (!opts.username || !opts.accessKey) {
    throw new Error('SAUCE_USERNAME and SAUCE_ACCESS_KEY are required');
  }

  const headers = { 'Authorization': basicAuth(opts) };

  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetchFn(tunnelsUrl(opts) + '?full=1', { headers, signal });
    } catch {
      if (signal && signal.aborted) { throw signal.reason; }
    }

    if (res) {
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Sauce Connect API authentication failed (HTTP ${res.status})`);
      }

      let tunnels;
      try {
        tunnels = res.status === 200 ? await res.json() : await res.arrayBuffer();
      } catch {
        // malformed response, retry
      }

      if (Array.isArray(tunnels) && tunnels.some((t) =>
        t.tunnel_identifier === opts.tunnelIdentifier && t.is_ready === true
      )) {
        return;
      }
    }

    if (attempt >= maxRetries) {
      throw new Error(`Sauce Connect API readiness timed out waiting for tunnel "${opts.tunnelIdentifier}"`);
    }
    await pause(interval, signal);
  }
}

// `deps` lets tests (including testem's) stub the download and tunnel cleanup
async function prepareScBinary(opts, deps = {}) {
  const ensure = deps.ensureScBinaryAsync || ensureScBinary;
  const stop = deps.stopExistingTunnelsAsync || stopExistingTunnels;

  const binPath = await ensure(opts.logger);
  await stop(opts);
  return binPath;
}

function startSc(opts, binPath) {
  const apiPort = opts.readinessPort || 8032;
  const args = ['run', '--api-address', 'localhost:' + apiPort, '--region', opts.region || 'us-west'];
  if (opts.username)         { args.push('--username', opts.username); }
  if (opts.accessKey)        { args.push('--access-key', opts.accessKey); }
  if (opts.tunnelIdentifier) { args.push('--tunnel-name', opts.tunnelIdentifier); }
  if (opts.tunnelDomains)    { args.push('--tunnel-domains', opts.tunnelDomains); }
  args.push('--proxy-localhost', 'allow');

  const spawnOpts = opts.detached
    ? { detached: true, stdio: 'ignore' }
    : { stdio: ['ignore', 'pipe', 'pipe'] };

  const child = spawn(binPath, args, spawnOpts);
  const hasExited = () => child.exitCode !== null || child.signalCode !== null;
  // Stops the readiness polling once connect() has failed
  const controller = new AbortController();

  return new Promise((resolve, reject) => {
    let settled = false;

    function killChild() {
      if (hasExited()) { return; }
      try {
        child.kill('SIGTERM');
      } catch (err) {
        if (err.code !== 'ESRCH') { throw err; }
      }
    }

    function fail(err) {
      if (settled) { return; }
      settled = true;
      controller.abort(err);
      child.removeListener('exit', onEarlyExit);
      killChild();
      reject(err);
    }

    function onEarlyExit(code) {
      fail(new Error('sc exited with code ' + code + ' before becoming ready'));
    }

    child.on('error', fail);
    child.on('exit', onEarlyExit);

    if (!opts.detached) {
      const handleOutput = (data) => {
        if (opts.logger) { opts.logger(data.toString()); }
      };
      child.stdout.on('data', handleOutput);
      child.stderr.on('data', handleOutput);
    }

    function close(callback) {
      const closed = new Promise((resolveClose) => {
        if (hasExited()) { return resolveClose(); }
        const timeout = setTimeout(() => child.kill('SIGTERM'), 10000);
        child.once('exit', () => {
          clearTimeout(timeout);
          resolveClose();
        });
        child.kill('SIGINT');
      });
      if (typeof callback === 'function') {
        closed.then(() => callback(null));
      }
      return closed;
    }

    (async () => {
      const signal = controller.signal;
      await waitForReadiness(apiPort, { maxRetries: 60, interval: 1000, signal });

      if (opts.waitForApiReady) {
        await waitForApiReadiness(opts, {
          maxRetries: opts.apiReadyMaxRetries || defaults.apiReadyMaxRetries,
          interval: opts.apiReadyInterval || defaults.apiReadyInterval,
          signal
        });
      }

      if (settled) { return; }

      if (opts.pidfile) {
        fs.writeFileSync(opts.pidfile, String(child.pid));
      }

      settled = true;

      if (opts.detached) {
        child.removeListener('exit', onEarlyExit);
        child.unref();
      }

      if (opts.logger) {
        opts.logger(`# Sauce Connect tunnel ready (pid ${child.pid}, name "${opts.tunnelIdentifier}")`);
      }

      resolve(opts.detached ? { pid: child.pid } : { pid: child.pid, close });
    })().catch(fail);
  });
}

async function connect(userOpts) {
  const opts = { ...defaults, ...userOpts };
  const binPath = await prepareScBinary(opts);
  return startSc(opts, binPath);
}

connect.waitForApiReadiness = waitForApiReadiness;
connect.prepareScBinary = prepareScBinary;

module.exports = connect;
