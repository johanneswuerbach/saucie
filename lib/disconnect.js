const fs = require('node:fs/promises');
const { setTimeout: sleep } = require('node:timers/promises');

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err.code === 'ESRCH') { return false; }
    throw err;
  }
}

async function waitForExit(pid) {
  while (isRunning(pid)) {
    await sleep(250);
  }
}

module.exports = async function disconnect(pidFile) {
  try {
    const pid = parseInt(await fs.readFile(pidFile, 'utf8'), 10);
    if (!pid) {
      throw new Error('Invalid pid in ' + pidFile);
    }

    try {
      process.kill(pid, 'SIGTERM');
    } catch (err) {
      if (err.code !== 'ESRCH') { throw err; }
    }
    await waitForExit(pid);
    await fs.unlink(pidFile).catch(() => {});
  } catch (err) {
    if (err.code === 'ENOENT') { return; }
    console.error('# Sauce Connect disconnect:', err.message);
  }
};
