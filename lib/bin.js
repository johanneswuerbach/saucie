#!/usr/bin/env node
const argv = require('./parse-argv')(process.argv);
const launcher = require('./index');

launcher(argv).catch((err) => {
  console.error(err);
});
