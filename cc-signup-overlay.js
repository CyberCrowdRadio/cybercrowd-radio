/* cc-signup-overlay.js — Listener signup sequence.
   Email → confirm email → finish account → explicit sign-in.
   The entry curtain stays closed until the session is verified. Validation stays
   beside the form. Radio-authority verifies and creates accounts.
   This face never pauses audio or creates an account locally. */
(function() {
  var turnstileToken = '';
  var els = {};
  var currentStep = 'email';
  var sending = false;
  var creating = false;
  var sessionVerified = false;
  var chatVerification = false;
  var identityGeneration = 0;
  window.CCAccount = { verified: false, stageName: "", email: "", zip: "", uidl: null };

  function isValidEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  }

  function lockSend() {
    turnstileToken = '';
    if (els.sendBtn) {
      els.sendBtn.disabled = true;
      els.sendBtn.style.opacity = '0.5';
    }
  }

  function resetTurnstile() {
    lockSend();
    if (window.turnstile) { try { window.turnstile.reset(); } catch (_) {} }
  }

  // Turnstile callbacks — defined at once, before the widget can speak.
  window.onOverlayTurnstile = function(token) {
    turnstileToken = token || '';
    if (turnstileToken && els.sendBtn) {
      els.sendBtn.disabled = false;
      els.sendBtn.style.opacity = '1';
    } else if (!turnstileToken) {
      lockSend();
    }
  };
  window.onOverlayTurnstileExpired = function() { resetTurnstile(); };
  window.onOverlayTurnstileError = function() {
    resetTurnstile();
    if (els.statusText) els.statusText.textContent = 'The security check hit a snag and was reset. Complete it again.';
  };

  function hasSession() {
    return sessionVerified;
  }

  function init(event) {
    var freshEnter = !!(event && event.type === 'cc-station-entered');
    els.overlay = document.getElementById('signupOverlay');
    els.stepEmail = document.getElementById('signupStepEmail');
    els.stepCheck = document.getElementById('signupStepCheck');
    els.stepCreate = document.getElementById('signupStepCreate');
    els.stepSignin = document.getElementById('signupStepSignin');
    els.emailInput = document.getElementById('overlayEmail');
    els.turnstileDiv = document.getElementById('overlayTurnstile');
    els.sendBtn = document.getElementById('overlaySend');
    els.statusText = document.getElementById('overlayStatus');
    els.signinEmail = document.getElementById('plaqueSigninEmail');
    els.signinPassword = document.getElementById('plaqueSigninPassword');
    els.signinBtn = document.getElementById('plaqueSigninBtn');
    els.signinStatus = document.getElementById('plaqueSigninStatus');
    if (!els.overlay || !els.emailInput || !els.sendBtn) return;

    // Entry links reflect server-confirmed account state, including cross-tab sign-out.
    var entryLinks = Array.prototype.map.call(
      document.querySelectorAll('.signupDoor, .signinDoor, a[href="join.html"]'),
      function(el) { return {element:el, hidden:el.hidden}; }
    );
    var entryStyle = document.createElement('style');
    entryStyle.textContent = '[data-account-entry-hidden="true"]{display:none!important}';
    document.head.appendChild(entryStyle);
    function updateEntryLinks() {
      entryLinks.forEach(function(item) {
        item.element.hidden = sessionVerified || item.hidden;
        if (sessionVerified) item.element.setAttribute('data-account-entry-hidden','true');
        else item.element.removeAttribute('data-account-entry-hidden');
      });
    }

    // Remember the requested page through email verification.
    var destination = '';
    try {
      var params = new URLSearchParams(window.location.search);
      var requested = params.get('return');
      var saved = JSON.parse(localStorage.getItem('ccr-station-return') || 'null');
      var path = requested || (params.has('token') && saved && saved.expires > Date.now() ? saved.path : '');
      if (typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') &&
          !path.includes('\\') && !/[\u0000-\u001f]/.test(path)) {
        var target = new URL(path, window.location.origin);
        if (target.origin === window.location.origin && !/^\/station(?:\.html)?\/?$/.test(target.pathname)) {
          destination = target.pathname + target.search + target.hash;
          if (requested) localStorage.setItem('ccr-station-return', JSON.stringify({
            path: destination, expires: Date.now() + 30 * 60 * 1000
          }));
        }
      }
    } catch (_) {}

    var background = [];
    var previousOverflow = document.body.style.overflow;
    var returnFocus = null;
    Array.prototype.forEach.call(document.body.children, function(el) {
      if (el !== els.overlay && el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE') {
        background.push({ element: el, inert: el.inert });
      }
    });
    function lockPage() {
      document.body.setAttribute("data-station-locked", "");
      background.forEach(function(item) { item.element.inert = true; });
      document.body.style.overflow = 'hidden';
    }
    function unlockPage() {
      document.body.removeAttribute("data-station-locked");
      background.forEach(function(item) { item.element.inert = item.inert; });
      document.body.style.overflow = previousOverflow;
    }
    document.addEventListener('keydown', function(e) {
      if (els.overlay.style.display === 'none') return;
      if (e.key === 'Escape') { e.preventDefault(); closeOverlay(); return; }
      if (e.key !== 'Tab') return;
      var controls = Array.prototype.filter.call(
        els.overlay.querySelectorAll('button, input, a[href], [tabindex="0"]'),
        function(el) { return !el.disabled && el.getClientRects().length > 0; }
      );
      if (!controls.length) { e.preventDefault(); return; }
      var first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && (document.activeElement === first || !els.overlay.contains(document.activeElement))) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !els.overlay.contains(document.activeElement))) {
        e.preventDefault(); first.focus();
      }
    });

    // The widget may have passed before init ran — honor the token.
    if (turnstileToken) {
      els.sendBtn.disabled = false;
      els.sendBtn.style.opacity = '1';
    }

    function showStep(name) {
      currentStep = name;
      els.overlay.dataset.signupStep = name;
      els.overlay.setAttribute('aria-label', name === 'create'
        ? 'Complete your CyberCrowd Radio account'
        : 'CyberCrowd Radio account');
      try { sessionStorage.setItem('ccr-signup-step', name); } catch (_) {}
      var progress = document.getElementById('signupProgress');
      if (progress) progress.textContent = name === 'signin' ? 'Welcome back'
        : (name === 'email' ? 'Step 1 of 3 — Your email'
          : (name === 'check' ? 'Step 2 of 3 — Tap the link in your email'
            : 'Step 3 of 3 — Finish your account'));
      els.stepEmail.style.display = name === 'email' ? 'block' : 'none';
      els.stepCheck.style.display = name === 'check' ? 'block' : 'none';
      els.stepCreate.style.display = name === 'create' ? 'block' : 'none';
      if (els.stepSignin) els.stepSignin.style.display = name === 'signin' ? 'block' : 'none';
      if (name === 'create') els.overlay.scrollTop = 0;
    }

    function openOverlay(step, verificationOnly) {
      if (hasSession() && !verificationOnly) return;
      var opening = els.overlay.style.display === 'none';
      if (opening) returnFocus = document.activeElement;
      showStep(step || currentStep);
      lockPage();
      els.overlay.style.display = 'grid';
      els.overlay.scrollTop = 0;
      if (currentStep === 'create') {
        var title = document.getElementById('accountSetupTitle');
        if (title) title.focus({ preventScroll: true });
      } else if (!els.overlay.contains(document.activeElement)) {
        els.overlay.focus({ preventScroll: true });
      }
    }

    function closeOverlay() {
      if (!hasSession()) return false;
      chatVerification = false;
      if (els.overlay.style.display === 'none') return true;
      els.overlay.style.display = 'none';
      unlockPage();
      var focusTarget = returnFocus && returnFocus.getClientRects().length
        ? returnFocus : document.getElementById('playBtn');
      if (focusTarget) focusTarget.focus({ preventScroll: true });
      returnFocus = null;
      return true;
    }

    function clearIdentity() {
      sessionVerified = false;
      window.CCAccount = { verified: false, stageName: '', email: '', zip: '', uidl: null };
      ['ccr-handle', 'ccr-email', 'ccr-project'].forEach(function(key) {
        try { localStorage.removeItem(key); } catch (_) {}
      });
      var label = document.getElementById('handleText');
      if (label) label.textContent = 'guest';
      if (signoutButton) signoutButton.hidden = true;
      updateEntryLinks();
      if (window.CCPresence) window.CCPresence.init();
      if (window.CCWelcomeWindow) window.CCWelcomeWindow.refresh();
      window.dispatchEvent(new Event('cc-account-cleared'));
    }

    function stationAccess(body) {
      return fetch('/api/station-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function(response) { return response.json(); });
    }

    var entryReset = Promise.resolve();
    function clearStationAccess() {
      entryReset = stationAccess({ signOut: true }).catch(function() {});
      return entryReset;
    }

    function signOut() {
      identityGeneration++;
      try { localStorage.removeItem('ccr-session'); } catch (_) {}
      clearStationAccess();
      ['ccr-verify-token', 'ccr-signup-step', 'cybercrowd_entry_email'].forEach(function(key) {
        try { sessionStorage.removeItem(key); } catch (_) {}
      });
      clearIdentity();
      if (els.signinPassword) els.signinPassword.value = '';
      openOverlay('signin');
    }
    var signoutButton = document.createElement('button');
    signoutButton.id = 'ccSignOut';
    signoutButton.type = 'button';
    signoutButton.className = 'btn btn-secondary';
    signoutButton.textContent = 'Sign out';
    signoutButton.hidden = true;
    signoutButton.addEventListener('click', signOut);
    var handlePill = document.getElementById('handlePill');
    if (handlePill) handlePill.after(signoutButton);

    // The public worker asks Radio Authority to validate the new password
    // submission and establish station access. No restored browser token
    // can release this curtain.
    function acceptFreshAccount(result, expectedEmail) {
      if (!result || result.success !== true || !result.stageName ||
          !result.session || result.email !== expectedEmail) return false;
      // Existing account modules still use this freshly-issued token as a
      // compatibility bridge; it is never used to decide station entry.
      try {
        localStorage.setItem('ccr-session', result.session);
        localStorage.setItem('ccr-handle', result.stageName);
        localStorage.setItem('ccr-email', result.email);
        if (result.projectName) localStorage.setItem('ccr-project', result.projectName);
      } catch (_) {}
      sessionVerified = true;
      window.CCAccount = {
        verified: true,
        email: result.email,
        stageName: result.stageName,
        zip: result.zip || '',
        uidl: typeof result.uidl === 'string' && result.uidl.trim() ? result.uidl : null
      };
      signoutButton.hidden = false;
      updateEntryLinks();
      closeOverlay();
      publishAccount();
      if (destination) {
        try { localStorage.removeItem('ccr-station-return'); } catch (_) {}
        window.location.replace(destination);
      }
      return true;
    }

    // Email edits and the human check are one machine: any edit after
    // a pass kills the pass AND resets the widget's face to match.
    els.emailInput.addEventListener('input', function() {
      if (turnstileToken) resetTurnstile();
      if (isValidEmail(els.emailInput.value.trim())) {
        els.turnstileDiv.style.display = 'block';
      } else {
        els.turnstileDiv.style.display = 'none';
        lockSend();
        if (window.turnstile) { try { window.turnstile.reset(); } catch (_) {} }
      }
    });

    // Send → ask Radio-authority; "check your email" only on its word.
    els.sendBtn.addEventListener('click', async function() {
      if (sending) return;
      var email = els.emailInput.value.trim();
      if (!isValidEmail(email)) {
        els.statusText.textContent = 'Please enter a valid email.';
        return;
      }
      if (!turnstileToken) {
        els.statusText.textContent = 'Please complete the security check.';
        return;
      }
      sending = true;
      els.emailInput.disabled = true;
      els.sendBtn.disabled = true;
      var sendLabel = els.sendBtn.textContent;
      els.sendBtn.textContent = 'Sending...';
      var res = null;
      try {
        res = await window.CCAuthority.ask('/api/signup', {
          email: email,
          turnstileToken: turnstileToken
        });
      } catch (_) {}
      sending = false;
      els.emailInput.disabled = false;
      if (!res || res.success !== true) {
        var why = (res && res.error) ? String(res.error) : '';
        if (why === 'email failed') {
          // Diagnostic window: show Postmark's own verdict, not a summary.
          els.statusText.textContent = 'Email failed - Postmark code ' +
            ((res && res.pmStatus) || '?') + ': ' + ((res && res.pmDetail) || 'no detail returned');
        } else els.statusText.textContent = (why === 'not human')
          ? 'The security check did not pass. Please complete it and try again.'
          : ((why === 'authority-unreachable' || why === 'authority-bad-answer')
            ? 'The station could not be reached. Please try again.'
            : (why || 'That did not go through. Please try again.'));
        els.sendBtn.textContent = sendLabel;
        resetTurnstile();
        return;
      }
      try { sessionStorage.setItem('cybercrowd_entry_email', email); } catch (_) {}
      resetTurnstile();
      els.sendBtn.textContent = sendLabel;
      showStep('check');
    });

    var changeEmail = document.getElementById('signupChangeEmail');
    if (changeEmail) changeEmail.addEventListener('click', function() {
      resetTurnstile();
      showStep('email');
      els.statusText.textContent = 'Check your address, complete the security check, then send a new link.';
      els.emailInput.focus();
    });

    // Inside-the-plaque switches between the door's two faces.
    var toSignin = document.getElementById('plaqueToSignin');
    if (toSignin) toSignin.addEventListener('click', function(e) {
      e.preventDefault();
      if (els.signinEmail) els.signinEmail.value = els.emailInput.value.trim();
      openOverlay('signin');
    });
    var toSignup = document.getElementById('plaqueToSignup');
    if (toSignup) toSignup.addEventListener('click', function(e) {
      e.preventDefault();
      openOverlay('email');
    });

    // Help toggles
    document.querySelectorAll('.helpBtn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var help = document.getElementById(btn.getAttribute('data-help'));
        if (help) help.style.display = help.style.display === 'none' ? 'block' : 'none';
      });
    });

    var pwInput = document.getElementById('overlayPassword');
    var confirmInput = document.getElementById('overlayConfirm');
    var createForm = document.getElementById('accountSetupForm');
    var createBtn = document.getElementById('overlayCreate');
    var passwordLength = document.getElementById('accountPasswordLength');
    var passwordMatch = document.getElementById('accountPasswordMatch');

    function showPasswordFeedback() {
      var password = pwInput.value;
      var confirmation = confirmInput.value;
      var meetsLength = password.length >= 8 && password.length <= 29;
      var matches = confirmation !== '' && confirmation === password;
      passwordLength.textContent = meetsLength
        ? '✓ Password length is valid.'
        : 'Use 8 to 29 characters.';
      passwordLength.classList.toggle('account-setup-valid', meetsLength);
      passwordMatch.textContent = matches ? '✓ Passwords match.'
        : (confirmation ? 'Passwords do not match yet.' : 'Enter the same password again.');
      passwordMatch.classList.toggle('account-setup-valid', matches);
    }

    if (createForm) {
      createForm.addEventListener('input', function(event) {
        event.target.removeAttribute('aria-invalid');
        if (event.target === pwInput || event.target === confirmInput) {
          confirmInput.removeAttribute('aria-invalid');
          showPasswordFeedback();
        }
      });
    }

    // Create account — the authority builds it; this face only asks.
    if (createForm) createForm.addEventListener('submit', async function(event) {
      event.preventDefault();
      if (creating) return;
      var createStatus = document.getElementById('signupCreateStatus');
      function problem(message, field) {
        if (createStatus) createStatus.textContent = message;
        var input = field && document.getElementById(field);
        if (input) {
          input.setAttribute('aria-invalid', 'true');
          input.focus();
        }
      }
      if (createStatus) createStatus.textContent = '';
      var handle = document.getElementById('overlayHandle').value.trim();
      var project = document.getElementById('overlayProject').value.trim();
      var zipEl = document.getElementById('overlayZip');
      var zip = zipEl ? zipEl.value.trim() : '';
      var pw = pwInput.value;
      var cpw = confirmInput.value;
      var email = document.getElementById('overlayEmailDisplay').textContent;
      if (!handle) { problem('Enter your stage name.', 'overlayHandle'); return; }
      if (pw.length < 8 || pw.length > 29) { problem('Password must be 8 to 29 characters.', 'overlayPassword'); return; }
      if (pw !== cpw) { problem('Your passwords do not match.', 'overlayConfirm'); return; }
      if (!zip) { problem('Enter your ZIP code. It stays private.', 'overlayZip'); return; }
      var token = '';
      try { token = sessionStorage.getItem('ccr-verify-token') || ''; } catch (_) {}
      if (!token) { problem('Open the link in your verification email to continue.'); return; }
      creating = true;
      createBtn.disabled = true;
      createBtn.textContent = 'Finishing…';
      var res = null;
      try {
        res = await window.CCAuthority.ask('/api/create-account', {
          token: token,
          stageName: handle,
          projectName: project,
          password: pw,
          zip: zip
        });
      } catch (_) {}
      if (!res || !res.success) {
        creating = false;
        createBtn.disabled = false;
        createBtn.textContent = 'Finish & listen';
        var why = (res && res.error) ? String(res.error) : '';
        problem((why === 'authority-unreachable' || why === 'authority-bad-answer')
          ? 'The station could not be reached. Please try again.'
          : (why === 'stage name taken' ? 'That stage name is taken. Choose another.'
            : (why || 'That did not go through. Please try again.')),
          /stage name/i.test(why) ? 'overlayHandle' : undefined);
        return;
      }
      // The verified listener explicitly submitted matching passwords.
      // Complete entry using that same submission; no second password prompt.
      if (els.signinEmail) els.signinEmail.value = email;
      els.signinPassword.value = pw;
      try {
        await doSignin();
      } finally {
        pwInput.value = '';
        confirmInput.value = '';
        els.signinPassword.value = '';
        creating = false;
        createBtn.disabled = false;
        createBtn.textContent = 'Finish & listen';
        if (!hasSession()) showStep('signin');
      }
    });

    // Sign in — the authority judges the password and hands back the
    // session; only then does the plaque lift.
    async function doSignin() {
      var email = (els.signinEmail.value || '').trim().toLowerCase();
      var pw = els.signinPassword.value || '';
      els.signinStatus.style.color = '#f44336';
      if (!isValidEmail(email)) { els.signinStatus.textContent = 'Please enter a valid email.'; return; }
      if (!pw) { els.signinStatus.textContent = 'Please enter your password.'; return; }
      if (els.signinBtn.disabled) return;
      var generation = ++identityGeneration;
      clearIdentity();
      els.signinBtn.disabled = true;
      var label = els.signinBtn.textContent;
      els.signinBtn.textContent = 'Signing in...';
      var res = null;
      try {
        await entryReset;
        if (generation !== identityGeneration) return;
        res = await stationAccess({ email: email, password: pw });
      } catch (_) {} finally {
        els.signinBtn.disabled = false;
        els.signinBtn.textContent = label;
      }
      if (generation !== identityGeneration) return;
      if (!res || !res.success || !res.session || !res.stageName) {
        var why = (res && res.error) ? String(res.error) : '';
        els.signinStatus.textContent = (why === 'no account for that email')
          ? 'No account for that email. Sign up first.'
          : ((why === 'wrong password')
            ? 'Wrong password.'
            : ((why === 'authority-unreachable' || why === 'authority-bad-answer')
              ? 'The station could not be reached. Please try again.'
              : (why || 'That did not go through. Please try again.')));
        return;
      }
      // Only the server's response to this explicit submission opens the door.
      if (!acceptFreshAccount(res, email)) {
        els.signinStatus.textContent = 'Your sign-in could not be confirmed. Please try again.';
        return;
      }
      try { sessionStorage.removeItem('ccr-signup-step'); } catch (_) {}
      currentStep = 'email';
      try { sessionStorage.removeItem('ccr-verify-token'); } catch (_) {}
      pwInput.value = '';
      confirmInput.value = '';
      if (createForm) showPasswordFeedback();
      els.signinPassword.value = '';
    }
    if (els.signinBtn) els.signinBtn.addEventListener('click', doSignin);
    if (els.signinPassword) els.signinPassword.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); doSignin(); }
    });

    function publishAccount() {
      if (!sessionVerified || !window.CCAccount || !window.CCAccount.verified) return;
      var name = window.CCAccount.stageName;
      var label = document.getElementById('handleText');
      if (label) label.textContent = name || 'guest';
      if (window.CCPresence) window.CCPresence.init();
      if (window.CCWelcomeWindow) window.CCWelcomeWindow.refresh();
      window.dispatchEvent(new Event('cc-account-verified'));
    }
    window.addEventListener('storage', function(e) {
      // Another tab may invalidate this entry, but never sign it in.
      if (e.key !== null && e.key !== 'ccr-session') return;
      identityGeneration++;
      if (!sessionVerified) return;
      clearIdentity();
      els.signinPassword.value = '';
      openOverlay('signin');
    });

    // Public API
    window.CCSignup = {
      open: openOverlay,
      openSignup: function() { openOverlay('email'); },
      signOut: signOut,
      close: closeOverlay,
      verifyChat: function() {
        chatVerification = true;
        try { els.emailInput.value = localStorage.getItem('ccr-email') || ''; } catch (_) {}
        resetTurnstile();
        els.turnstileDiv.style.display = isValidEmail(els.emailInput.value.trim()) ? 'block' : 'none';
        els.statusText.textContent = 'Confirm the email of your existing account for chat. Complete the human check, then send the link. You will not create another account.';
        openOverlay('email', true);
      },
      chatReady: function() {
        if (chatVerification && hasSession() && currentStep === 'check') closeOverlay();
      }
    };

    // Every entry starts locked, regardless of earlier browser sign-in.
    // Clear only station authentication, never unrelated browser storage.
    try { localStorage.removeItem('ccr-session'); } catch (_) {}
    clearIdentity();
    clearStationAccess();
    // Arrival supports verification links and restores enrollment progress only.
    (async function() {
      var params = null;
      try { params = new URLSearchParams(window.location.search); } catch (_) {}
      var cleanUrl = function() {
        if (window.history && window.history.replaceState) {
          try { window.history.replaceState({}, '', window.location.pathname); } catch (_) {}
        }
      };
      var savedStep = '';
      var savedToken = '';
      try {
        savedStep = sessionStorage.getItem('ccr-signup-step') || '';
        savedToken = sessionStorage.getItem('ccr-verify-token') || '';
        els.emailInput.value = sessionStorage.getItem('cybercrowd_entry_email') || '';
      } catch (_) {}
      if (freshEnter && !(params && params.get('token'))) {
        savedStep = '';
        savedToken = '';
        els.emailInput.value = '';
        try {
          ['ccr-verify-token', 'ccr-signup-step', 'cybercrowd_entry_email'].forEach(function(key) {
            sessionStorage.removeItem(key);
          });
        } catch (_) {}
      }
      openOverlay(params && params.get('signin') === '1' ? 'signin' :
        (savedStep === 'check' || savedStep === 'signin' ? savedStep : 'email'));
      if (params && params.get('token')) {
        var token = params.get('token');
        // Preserve the link through transient errors; store before removing it.
        try { sessionStorage.setItem('ccr-verify-token', token); } catch (_) {}
        var res = null;
        try { res = await window.CCAuthority.ask('/api/verify-email', { token: token }); } catch (_) {}
        if (res && res.success && res.email) {
          cleanUrl();
          if (res.accountExists) {
            try { sessionStorage.removeItem('ccr-verify-token'); } catch (_) {}
            if (els.signinEmail) els.signinEmail.value = res.email;
            openOverlay('signin');
            els.signinStatus.textContent = 'Email confirmed. Sign in to your existing account to return.';
            return;
          }
          document.getElementById('overlayEmailDisplay').textContent = res.email;
          openOverlay('create');
        } else {
          showStep('email');
          openOverlay('email');
          els.statusText.textContent = 'That verify link did not check out — it may have expired. Send a fresh one.';
        }
        return;
      }
      if (!hasSession() && savedToken) {
        var checked = null;
        try { checked = await window.CCAuthority.ask('/api/verify-email', { token: savedToken }); } catch (_) {}
        if (checked && checked.success && checked.email) {
          if (checked.accountExists) {
            if (els.signinEmail) els.signinEmail.value = checked.email;
            openOverlay('signin');
            els.signinStatus.textContent = 'Email confirmed. Sign in to your existing account.';
            return;
          }
          document.getElementById('overlayEmailDisplay').textContent = checked.email;
          openOverlay('create');
          return;
        }
      }
    })();
  }

  if (document.body.hasAttribute('data-station-entry')) {
    document.addEventListener('cc-station-entered', init, { once: true });
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

