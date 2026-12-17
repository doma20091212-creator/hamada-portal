/* Landing page for someone arriving from the task manager with a one-time code */
(async function () {
  const t = window.__t;
  const code = new URLSearchParams(location.hash.slice(1)).get('code') || '';
  history.replaceState(null, '', location.pathname); // the code must not stay in the address bar
  document.getElementById('ssoBack').onclick = () => history.back();
  const fail = (key) => {
    document.getElementById('ssoWait').hidden = true;
    document.querySelector('h2').hidden = true;
    document.getElementById('ssoError').textContent = t('err_' + key);
    document.getElementById('ssoFail').hidden = false;
  };
  if (!code) return fail('sso_expired');
  try {
    const r = await fetch('/api/sso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return fail(data.error || 'server_error');
    // The sign-in page asks for a new password when the account still has its first one.
    location.replace(data.user.must_change ? '/' : '/admin');
  } catch { fail('net'); }
})();
