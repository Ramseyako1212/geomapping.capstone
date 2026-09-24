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

  function isPrivateIPv4(host) {
    var parts = host.split('.');
    if (parts.length !== 4) return false;
    var n = parts.map(Number);
    if (n.some(function (x) { return !Number.isInteger(x) || x < 0 || x > 255; })) return false;
    if (n[0] === 10 || n[0] === 127) return true;
    if (n[0] === 192 && n[1] === 168) return true;
    if (n[0] === 172 && n[1] >= 16 && n[1] <= 31) return true;
    return false;
  }

  function isAllowedReturnOrigin(origin) {
    try {
      var u = new URL(origin);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      var host = u.hostname;
      if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') return true;
      if (host === 'fly.dev' || host.endsWith('.fly.dev')) return true;
      if (host === 'washqueue.online' || host.endsWith('.washqueue.online')) return true;
      if (isPrivateIPv4(host)) return true;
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
      var storedRedirect =
        typeof state.redirect_uri === 'string' && isAllowedReturnOrigin(
          (function () {
            try {
              return new URL(state.redirect_uri).origin;
            } catch (_) {
              return '';
            }
          })()
        ) &&
        String(state.redirect_uri).indexOf('/google-auth-callback.html') !== -1
          ? state.redirect_uri
          : window.location.origin + '/google-auth-callback.html';
      sessionStorage.setItem('google_oauth_code', code);
      sessionStorage.setItem('google_oauth_redirect_uri', storedRedirect);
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
