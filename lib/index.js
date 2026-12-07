const connect = require('./connect');
const disconnect = require('./disconnect');
const parseArgv = require('./parse-argv');
const launch = require('./launch');

function main(options, callback) {
  const p = launch(options).catch((err) => {
    console.log('Bail out! ' + err);
    throw err;
  });
  if (typeof callback === 'function') {
    p.then((result) => callback(null, result), callback);
  }
  return p;
}

module.exports = main;
module.exports.launch = main;
module.exports.connect = connect;
module.exports.disconnect = disconnect;
module.exports.parseArgv = parseArgv;
