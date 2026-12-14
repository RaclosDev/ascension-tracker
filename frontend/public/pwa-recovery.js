/* eslint-disable no-undef */
(function () {
  // Capture unhandled module script load errors in capture phase
  // Essential for standalone PWAs where stale index.html might reference deleted chunk hashes
  var lockKey = 'ascension_pwa_recovery_lock';

  function triggerRecovery(msg) {
    // Offline a missing chunk is a download that failed, not a stale deploy: wiping the caches
    // here would delete the only copy of the app this device has.
    if (navigator.onLine === false) return;
    var isChunkError =
      /importing.*module.*script|dynamically imported module|failed to fetch.*module|loading chunk|load chunk|mime type|_result\.default|reading 'default'|missing default export/i.test(
        msg,
      );
    if (isChunkError) {
      var last = Number(sessionStorage.getItem(lockKey) || 0);
      var now = Date.now();
      if (!last || now - last > 10000) {
        sessionStorage.setItem(lockKey, String(now));
        var cleanup = function () {
          if ('caches' in window) {
            caches
              .keys()
              .then(function (keys) {
                return Promise.all(
                  keys.map(function (k) {
                    return caches.delete(k);
                  }),
                );
              })
              .finally(function () {
                window.location.reload();
              });
          } else {
            window.location.reload();
          }
        };

        if ('serviceWorker' in navigator) {
          navigator.serviceWorker
            .getRegistrations()
            .then(function (regs) {
              return Promise.all(
                regs.map(function (r) {
                  return r.unregister();
                }),
              );
            })
            .finally(cleanup);
        } else {
          cleanup();
        }
      }
    }
  }

  window.addEventListener(
    'error',
    function (e) {
      var msg = (e && (e.message || (e.error && e.error.message))) || '';
      triggerRecovery(msg);
    },
    true,
  );

  window.addEventListener(
    'unhandledrejection',
    function (e) {
      var reason = e && e.reason;
      var msg = (reason && (reason.message || String(reason))) || '';
      triggerRecovery(msg);
    },
    true,
  );
})();
