const connect = require('./connect');

module.exports = async function tunnel(config) {
  if (!config.connect) {
    return { value: null, dispose: async () => {} };
  }

  const sauceConnectProcess = await connect(config.launcherOptions());
  console.log('# Started Sauce Connect tunnel');

  return {
    value: sauceConnectProcess,
    dispose: async () => {
      await sauceConnectProcess.close();
      console.log('# Closed Sauce Connect tunnel');
    }
  };
};
