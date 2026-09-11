(function () {
  function parseState(raw) {
    if (!raw) return {};
    try {
      var padded = String(raw).replace(/-/g, '+').replace(/_/g, '/');
      while (padded.length % 4) padded += '=';
      var json = decodeURIComponent(
        Array.prototype.map
          .call(atob(padded), function (c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
          })
          .join('')
      );
      return JSON.parse(json);
    } catch (_) {
      return {};
    }
  }

  function isAllowedReturnOrigin(origin) {
    try {
      var u = new URL(origin);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      var host = u.hostname;
      if (host === 'localhost' || host === '127.0.0.1') return true;
      if (host.endsWith('.onrender.com')) return true;
      if (host.endsWith('.ngrok-free.dev') || host.endsWith('.ngrok.app')) return true;
      if (u.origin === window.location.origin) return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  function go(url) {
    try {
      window.location.replace(url);
    } catch (_) {
      window.location.href = url;
    }
  }

  try {
    var params = new URLSearchParams(window.location.search);
    var hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    var error = params.get('error') || hash.get('error');
    var code = params.get('code') || hash.get('code');
    var idToken = hash.get('id_token') || params.get('id_token');
    var stateRaw = params.get('state') || hash.get('state');
    var state = parseState(stateRaw);
    var returnOrigin = state.return_origin || state.returnOrigin;

    // Google always returns to the API origin. Bounce back to the PWA origin
    // so sessionStorage (and Flutter) live on the same host as the app.
    if (
      returnOrigin &&
      isAllowedReturnOrigin(returnOrigin) &&
      returnOrigin !== window.location.origin
    ) {
      go(
        returnOrigin +
          '/google-auth-callback.html' +
          window.location.search +
          window.location.hash
      );
      return;
    }

    var home =
      (returnOrigin && isAllowedReturnOrigin(returnOrigin)
        ? returnOrigin
        : window.location.origin) + '/';

    sessionStorage.removeItem('google_oauth_pending');
    sessionStorage.removeItem('google_id_token');
    sessionStorage.removeItem('google_oauth_code');
    sessionStorage.removeItem('google_oauth_error');
    sessionStorage.removeItem('google_oauth_redirect_uri');

    if (state.role) {
      sessionStorage.setItem('google_oauth_role', String(state.role));
    }
    if (state.r === 1 || state.r === '1' || state.is_register) {
      sessionStorage.setItem('google_oauth_is_register', '1');
    }

    if (error) {
      sessionStorage.setItem('google_oauth_error', error);
      sessionStorage.setItem('google_oauth_pending', '1');
      go(home);
      return;
    }
    if (idToken) {
      sessionStorage.setItem('google_id_token', idToken);
      sessionStorage.setItem('google_oauth_pending', '1');
      go(home);
      return;
    }
    if (code) {
      sessionStorage.setItem('google_oauth_code', code);
      sessionStorage.setItem(
        'google_oauth_redirect_uri',
        window.location.origin + '/google-auth-callback.html'
      );
      sessionStorage.setItem('google_oauth_pending', '1');
      go(home);
      return;
    }
    sessionStorage.setItem('google_oauth_error', 'no_credentials');
    sessionStorage.setItem('google_oauth_pending', '1');
    go(home);
  } catch (e) {
    try {
      sessionStorage.setItem('google_oauth_error', 'storage_blocked');
      sessionStorage.setItem('google_oauth_pending', '1');
    } catch (_) {}
    go('/');
  }
})();
