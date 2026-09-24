(function () {
  var DEFAULT_CLIENT_ID =
    '795576483722-kune07tc23bnps6p61d6rivcq1a8fime.apps.googleusercontent.com';

  var params = new URLSearchParams(window.location.search);
  var CLIENT_ID = params.get('client_id') || DEFAULT_CLIENT_ID;
  var role = params.get('role') || sessionStorage.getItem('google_oauth_role') || 'customer';
  var isRegister =
    params.get('register') === '1' ||
    sessionStorage.getItem('google_oauth_is_register') === '1';

  if (window.location.hostname === 'www.washqueue.online') {
    window.location.replace(
      'https://washqueue.online/google-sign-in.html' + window.location.search
    );
    return;
  }

  try {
    sessionStorage.setItem('google_oauth_role', role);
    sessionStorage.setItem('google_oauth_is_register', isRegister ? '1' : '0');
  } catch (_) {}

  function status(text) {
    var el = document.getElementById('status');
    if (el) el.textContent = text;
  }

  function showError(text) {
    status(text);
    var box = document.getElementById('errorBox');
    if (box) {
      box.hidden = false;
      box.textContent = text;
    }
  }

  function home() {
    return window.location.origin + '/';
  }

  function finishWithIdToken(idToken) {
    try {
      sessionStorage.setItem('google_oauth_role', role);
      sessionStorage.setItem('google_oauth_is_register', isRegister ? '1' : '0');
      sessionStorage.setItem('google_id_token', idToken);
      sessionStorage.setItem('google_oauth_pending', '1');
      sessionStorage.removeItem('google_oauth_error');
      sessionStorage.removeItem('google_oauth_code');
    } catch (_) {
      showError(
        'Browser blocked sign-in storage. Allow cookies for this site, then try again.'
      );
      return;
    }
    window.location.replace(home());
  }

  function isLocalHost(host) {
    return host === 'localhost' || host === '127.0.0.1';
  }

  function encodeState(obj) {
    var json = JSON.stringify(obj);
    return btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  function originRequiredMessage() {
    return (
      'Google blocked this site (origin not allowed for this client ID).\n\n' +
      'In Google Cloud Console → APIs & Services → Credentials → Web client → Authorized JavaScript origins, add exactly:\n' +
      'https://washqueue.online\n' +
      'https://www.washqueue.online\n' +
      'https://washqueue-api.fly.dev\n\n' +
      'Save, wait a few minutes, then hard-refresh this page (Ctrl+Shift+R).'
    );
  }

  function watchOriginErrors() {
    function maybe(text) {
      if (!text) return;
      var s = String(text);
      if (/origin is not allowed/i.test(s) || /origin_not_allowed/i.test(s)) {
        showError(originRequiredMessage());
      }
    }
    var origErr = console.error;
    console.error = function () {
      try {
        maybe(Array.prototype.slice.call(arguments).join(' '));
      } catch (_) {}
      return origErr.apply(console, arguments);
    };
    window.addEventListener('unhandledrejection', function (ev) {
      maybe((ev && ev.reason && (ev.reason.message || ev.reason)) || '');
    });
  }

  function startOauthRedirect(clientId, redirectUri) {
    var host = window.location.hostname;
    if (!isLocalHost(host)) {
      showError(originRequiredMessage());
      return;
    }
    var state = encodeState({
      role: role,
      r: isRegister ? 1 : 0,
      return_origin: window.location.origin,
      redirect_uri: redirectUri,
    });
    var href =
      'https://accounts.google.com/o/oauth2/v2/auth?' +
      new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state: state,
        prompt: 'select_account',
        access_type: 'online',
      }).toString();
    var link = document.getElementById('continueLink');
    if (link) {
      link.hidden = false;
      link.setAttribute('href', href);
    }
    status('Redirecting to Google…');
    window.location.replace(href);
  }

  function startGis(clientId) {
    if (!window.google || !google.accounts || !google.accounts.id) {
      throw new Error('Google Identity Services failed to load');
    }
    watchOriginErrors();

    function onCredential(credential) {
      if (credential) {
        finishWithIdToken(credential);
        return;
      }
      showError('Google sign-in did not return credentials. Please try again.');
    }

    google.accounts.id.initialize({
      client_id: clientId,
      callback: function (response) {
        onCredential(response && response.credential);
      },
      error_callback: function (err) {
        var type = (err && err.type) || '';
        var message = (err && err.message) || type || 'unknown';
        if (type === 'popup_closed') {
          status('Google sign-in was closed. Tap the button to try again.');
          return;
        }
        if (type === 'popup_failed_to_open') {
          status('Popup blocked. Use the Google button on this page.');
          return;
        }
        if (/origin/i.test(type + ' ' + message)) {
          showError(originRequiredMessage());
          return;
        }
        showError('Google sign-in error: ' + message + '\n' + originRequiredMessage());
      },
      ux_mode: 'popup',
      use_fedcm_for_prompt: false,
      use_fedcm_for_button: false,
      auto_select: false,
      context: isRegister ? 'signup' : 'signin',
    });

    var btn = document.getElementById('googleBtn');
    if (btn) {
      var stage = document.querySelector('.stage');
      var btnWidth = 320;
      if (stage && stage.clientWidth) {
        btnWidth = Math.max(240, Math.min(320, Math.floor(stage.clientWidth)));
      }
      google.accounts.id.renderButton(btn, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: isRegister ? 'signup_with' : 'signin_with',
        width: btnWidth,
        shape: 'pill',
        locale: 'en',
      });
    }

    // The official button is the only sign-in control. An automatic account
    // popup leaves Chrome's lock chip floating over the page.
    try {
      google.accounts.id.cancel();
    } catch (_) {}
    status(isRegister ? 'Create your WashQueue account' : 'Choose a Google account');
  }

  function loadGsi(onReady, onFail) {
    if (window.google && google.accounts && google.accounts.id) {
      onReady();
      return;
    }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = onReady;
    s.onerror = onFail;
    document.head.appendChild(s);
  }

  status('Connecting to Google…');
  fetch('/api/auth/google-web-config', { cache: 'no-store' })
    .then(function (res) {
      return res.ok ? res.json() : {};
    })
    .catch(function () {
      return {};
    })
    .then(function (config) {
      var clientId = (config && config.client_id) || CLIENT_ID;
      var redirectUri =
        (config && config.redirect_uri) ||
        window.location.origin + '/google-auth-callback.html';
      loadGsi(
        function () {
          try {
            startGis(clientId);
          } catch (e) {
            startOauthRedirect(clientId, redirectUri);
          }
        },
        function () {
          startOauthRedirect(clientId, redirectUri);
        }
      );
    });
})();
