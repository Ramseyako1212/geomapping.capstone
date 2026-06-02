(function () {
  function goHome() {
    try {
      window.location.replace('/');
    } catch (_) {
      window.location.href = '/';
    }
  }

  try {
    var params = new URLSearchParams(window.location.search);
    var hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    var error = params.get('error') || hash.get('error');
    var code = params.get('code');
    var idToken = hash.get('id_token');

    sessionStorage.removeItem('google_oauth_pending');
    sessionStorage.removeItem('google_id_token');
    sessionStorage.removeItem('google_oauth_code');
    sessionStorage.removeItem('google_oauth_error');
    sessionStorage.removeItem('google_oauth_redirect_uri');

    if (error) {
      sessionStorage.setItem('google_oauth_error', error);
      sessionStorage.setItem('google_oauth_pending', '1');
      goHome();
      return;
    }
    if (idToken) {
      sessionStorage.setItem('google_id_token', idToken);
      sessionStorage.setItem('google_oauth_pending', '1');
      goHome();
      return;
    }
    if (code) {
      sessionStorage.setItem('google_oauth_code', code);
      sessionStorage.setItem(
        'google_oauth_redirect_uri',
        window.location.origin + '/google-auth-callback.html'
      );
      sessionStorage.setItem('google_oauth_pending', '1');
      goHome();
      return;
    }
    sessionStorage.setItem('google_oauth_error', 'no_credentials');
    sessionStorage.setItem('google_oauth_pending', '1');
  } catch (e) {
    try {
      sessionStorage.setItem('google_oauth_error', 'storage_blocked');
      sessionStorage.setItem('google_oauth_pending', '1');
    } catch (_) {}
  }
  goHome();
})();
