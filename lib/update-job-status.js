module.exports = function (sessionID, auth, data) {
  var url = "https://api.us-west-1.saucelabs.com/rest/v1/" +
    encodeURIComponent(auth.username) + "/jobs/" + encodeURIComponent(sessionID);
  var credentials = Buffer.from(auth.username + ":" + auth.accessKey).toString("base64");

  return fetch(url, {
    method: "PUT",
    headers: {
      "Authorization": "Basic " + credentials,
      "Content-Type": "application/json",
      "Accept": "application/json"
    },
    body: JSON.stringify(data)
  }).then(function (response) {
    return response.text();
  }).then(function (text) {
    try {
      return JSON.parse(text);
    } catch (e) {
      return text;
    }
  });
};
