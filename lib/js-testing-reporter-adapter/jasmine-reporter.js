window.jasmine && (JSTestingReporterSL = (function() {

  return function() {
    return {
      failedCount: jasmine.currentEnv_.currentRunner_.results().failedCount
    };
  }

})());
