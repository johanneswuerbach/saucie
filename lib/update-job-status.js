module.exports = async function updateJobStatus(sessionID, auth, data) {
  const url = 'https://api.us-west-1.saucelabs.com/rest/v1/' +
    encodeURIComponent(auth.username) + '/jobs/' + encodeURIComponent(sessionID);
  const credentials = Buffer.from(auth.username + ':' + auth.accessKey).toString('base64');

  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': 'Basic ' + credentials,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify(data)
  });

  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};
