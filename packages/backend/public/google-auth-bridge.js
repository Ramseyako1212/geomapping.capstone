/**
 * In-page Google sign-in for the Flutter PWA (no intermediate HTML page).
 * Uses GIS token client + Authorized JavaScript origins.
 */
(function () {
  function loadGsi(onReady, onFail) {
    if (window.google && google.accounts && google.accounts.oauth2) {
      onReady();
      return;
    }
    var existing = document.querySelector('script[data-wq-gsi="1"]');
    if (existing) {
      existing.addEventListener('load', onReady);
      existing.addEventListener('error', onFail);
      return;
    }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.setAttribute('data-wq-gsi', '1');
    s.onload = onReady;
    s.onerror = onFail;
    document.head.appendChild(s);
  }

  window.WashQueueGoogleAuth = {
    /**
     * @param {string} clientId
     * @param {(token: string) => void} onSuccess access_token (or id_token)
     * @param {(code: string) => void} onError
     */
    signIn: function (clientId, onSuccess, onError) {
      function fail(code) {
        try {
          onError(String(code || 'popup_failed'));
        } catch (_) {}
      }

      function start() {
        try {
          if (!window.google || !google.accounts || !google.accounts.oauth2) {
            fail('gis_unavailable');
            return;
          }

          var client = google.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: 'openid email profile',
            prompt: 'select_account',
            callback: function (response) {
              if (response && response.error) {
                var err = String(response.error);
                if (err === 'access_denied' || err === 'popup_closed_by_user') {
                  fail('access_denied');
                  return;
                }
                fail(err);
                return;
              }
              if (response && response.access_token) {
                onSuccess(String(response.access_token));
                return;
              }
              fail('no_credentials');
            },
            error_callback: function (err) {
              var type = (err && err.type) || '';
              if (type === 'popup_closed') {
                fail('access_denied');
                return;
              }
              if (type === 'popup_failed_to_open') {
                fail('popup_blocked');
                return;
              }
              fail(type || 'popup_failed');
            },
          });

          client.requestAccessToken({ prompt: 'select_account' });
        } catch (e) {
          fail('gis_unavailable');
        }
      }

      loadGsi(start, function () {
        fail('gis_unavailable');
      });
    },
  };
})();
