const connect = require('./connect');
const disconnect = require('./disconnect');
const parseArgv = require('./parse-argv');
const launch = require('./launch');

async function main(options) {
  try {
    return await launch(options);
  } catch (err) {
    console.log('Bail out! ' + err);
    throw err;
  }
}

module.exports = main;
module.exports.launch = main;
module.exports.connect = connect;
module.exports.disconnect = disconnect;
module.exports.parseArgv = parseArgv;
