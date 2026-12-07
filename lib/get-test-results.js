module.exports = async function getTestResults(evalAsync, timeout, jsScript) {
  const start = Date.now();

  for (;;) {
    if (timeout && Date.now() - start > timeout * 1000) {
      throw new Error('Timeout: Element not there');
    }

    const jsValue = await evalAsync(jsScript);
    if (jsValue !== null) {
      return { resultScript: jsValue };
    }
  }
};
