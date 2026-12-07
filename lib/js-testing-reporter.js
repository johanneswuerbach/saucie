const fs = require('node:fs/promises');
const path = require('node:path');

const ADAPTER_DIR = path.join(__dirname, 'js-testing-reporter-adapter');

module.exports = async function loadJsReporter() {
  const files = await fs.readdir(ADAPTER_DIR);
  const reporters = await Promise.all(
    files.map((file) => fs.readFile(path.join(ADAPTER_DIR, file), 'utf8'))
  );
  return '(function(undefined) {' + reporters.join('\n') + ' return JSTestingReporterSL(); })()';
};
