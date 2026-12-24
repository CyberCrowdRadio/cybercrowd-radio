/*
CYBERCROWD

REPO:
CyberCrowdRadio/cybercrowd-radio

LANE:
FACE - LISTENER LOCAL

FILE:
cc-eq-gate.js

BUILD LAW:
1 FILE
1 JOB
1 FUNCTION

JOB:
Guard who may move the equalizer.

FUNCTION:
Free listeners have untimed EQ access on load and remount.
Explicit locks still route control attempts to the join handler.
This local setting grants no account privileges.
*/

'use strict';

window.CCEQGate = (function () {
  var containerEl = null;
  var access = 'free';
  var joinFn = null;

  var VALUE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'];

  function isControl(t) {
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'BUTTON') &&
      !t.matches('.cc-eq-all-dialog-close, .cc-eq-popup-close');
  }

  function callJoin() {
    if (joinFn) {
      try { joinFn(); } catch (e) {}
    }
  }

  function apply() {
    if (!containerEl) return;
    if (access === 'locked') {
      containerEl.classList.add('cc-eq-gated');
    } else {
      containerEl.classList.remove('cc-eq-gated');
    }
  }

  function onPointerDown(ev) {
    if (access !== 'locked') return;
    if (!isControl(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
    callJoin();
  }

  function onKeyDown(ev) {
    if (access !== 'locked') return;
    if (!isControl(ev.target)) return;
    if (ev.target.tagName === 'INPUT' && VALUE_KEYS.indexOf(ev.key) !== -1) {
      ev.preventDefault();
      ev.stopPropagation();
      callJoin();
      return;
    }
    if (ev.target.tagName === 'BUTTON' && (ev.key === 'Enter' || ev.key === ' ')) {
      ev.preventDefault();
      ev.stopPropagation();
      callJoin();
    }
  }

  function onKeyUp(ev) {
    if (access !== 'locked') return;
    if (!isControl(ev.target)) return;
    if (ev.target.tagName === 'BUTTON' && ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      callJoin();
    }
  }

  function mount(container) {
    if (!container) return false;
    if (containerEl === container) return true;
    unmount();
    containerEl = container;
    containerEl.addEventListener('pointerdown', onPointerDown, true);
    containerEl.addEventListener('keydown', onKeyDown, true);
    containerEl.addEventListener('keyup', onKeyUp, true);
    apply();
    return true;
  }

  function unmount() {
    if (containerEl) {
      containerEl.removeEventListener('pointerdown', onPointerDown, true);
      containerEl.removeEventListener('keydown', onKeyDown, true);
      containerEl.removeEventListener('keyup', onKeyUp, true);
      containerEl.classList.remove('cc-eq-gated');
    }
    containerEl = null;
    access = 'free';
  }

  function setAccess(level) {
    if (level === 'member' || level === 'free') {
      access = level;
    } else {
      access = 'locked';
    }
    apply();
    return access;
  }

  function getAccess() {
    return access;
  }

  function onJoinRequest(fn) {
    if (typeof fn === 'function') joinFn = fn;
  }

  function status() {
    return {
      access: access,
      locked: access === 'locked',
      joinHandler: !!joinFn,
      container: !!containerEl
    };
  }

  return {
    mount: mount,
    unmount: unmount,
    setAccess: setAccess,
    getAccess: getAccess,
    onJoinRequest: onJoinRequest,
    status: status
  };
})();
