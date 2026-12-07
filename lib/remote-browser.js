/**
 * JavaScript tests integration with Sauce
 * https://saucelabs.com/docs/javascript-unit-tests-integration
 */

const SL_WD_BASE = 'https://ondemand.us-west-1.saucelabs.com/wd/hub';

async function slRequest(method, path, authHeader, body) {
  const res = await fetch(SL_WD_BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': authHeader
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (res.status === 204) { return {}; }

  const data = await res.json();
  if (data && data.value && data.value.error) {
    throw new Error('[' + method + ' ' + path + '] ' + (data.value.message || data.value.error));
  }
  return data;
}

function toW3CCaps(desired) {
  const sauceOptions = {
    name:       desired.name,
    tags:       desired.tags,
    public:     desired.public,
    tunnelName: desired.tunnelIdentifier
  };
  if (desired.build)       { sauceOptions.build = desired.build; }
  if (desired.maxDuration) { sauceOptions.maxDuration = desired.maxDuration; }

  const caps = { browserName: desired.browserName };
  if (desired.version)           { caps.browserVersion = desired.version; }
  // platformName may be set directly (Appium) or via legacy platform (Selenium)
  if (desired.platformName)      { caps.platformName = desired.platformName; }
  else if (desired.platform)     { caps.platformName = desired.platform; }
  if (desired.platformVersion)   { caps['appium:platformVersion'] = desired.platformVersion; }
  if (desired.deviceName)        { caps['appium:deviceName'] = desired.deviceName; }
  if (desired.deviceOrientation) { caps['appium:deviceOrientation'] = desired.deviceOrientation; }
  caps['sauce:options'] = sauceOptions;
  return caps;
}

module.exports = async function remoteBrowser(desired, auth, url) {
  const authHeader = 'Basic ' + Buffer.from(auth.username + ':' + auth.accessKey).toString('base64');
  const caps = toW3CCaps(desired);

  const data = await slRequest('POST', '/session', authHeader, {
    capabilities: { alwaysMatch: caps }
  });
  if (!data.value || data.value.error) {
    const msg = (data.value && data.value.message) ? data.value.message : JSON.stringify(data);
    throw new Error('[init(' + JSON.stringify(caps) + ')] ' + msg);
  }

  const sessionId = data.value.sessionId;
  console.log('# Created remote browser.');

  const heartbeatInterval = setInterval(() => {
    fetch(SL_WD_BASE + '/session/' + sessionId + '/url', {
      method: 'GET',
      headers: { 'Authorization': authHeader, 'Accept': 'application/json' }
    }).then((res) => res.arrayBuffer()).catch(() => {});
  }, 60000);

  function closeSession() {
    clearInterval(heartbeatInterval);
    return slRequest('DELETE', '/session/' + sessionId, authHeader);
  }

  try {
    await slRequest('POST', '/session/' + sessionId + '/url', authHeader, { url });
  } catch (err) {
    // Navigate failed — clean up the session so it doesn't count against the concurrent limit
    await closeSession().catch(() => {});
    throw err;
  }

  return {
    value: {
      sessionID: sessionId,
      eval: async (script) => {
        const resp = await slRequest('POST', '/session/' + sessionId + '/execute/sync', authHeader, {
          script: 'return (' + script + ')',
          args: []
        });
        return resp.value !== undefined ? resp.value : null;
      }
    },
    dispose: async () => {
      await closeSession();
      console.log('# Closed remote browser.');
    }
  };
};
