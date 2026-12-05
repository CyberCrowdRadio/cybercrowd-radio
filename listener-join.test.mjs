/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: listener-join.test.mjs
Movements: Verify guest access and optional signup dismissal.
Purpose: Keep the player usable while making account entry discoverable.
Does NOT: Send real emails or alter production.
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('./'+p,import.meta.url),'utf8');
const html=read('station.html'),auth=read('cc-signup-overlay.js');
test('signup actions are beside receiver, with no initial signup modal over Play',()=>{
  assert.match(html,/<body data-optional-listener-signup>/);
  assert.match(html,/id="playBtn"[\s\S]+id="listenerJoin"[\s\S]+Create an account/);
  assert.match(html,/href="\/membership"[^>]*>See membership · \$3\.99\/month/);
  assert.match(html,/id="signupOverlay"[^>]*style="display:none;/);
  assert.match(html,/id="listenerKeepListening"/);
  assert.match(auth,/if \(!optional\) \{\s*lockPage\(\);/);
  assert.match(auth,/if \(!optional && !hasSession\(\)\) openOverlay\('email'\)/);
  assert.match(auth,/if \(!optional && !hasSession\(\) && savedStep === 'check'\)/);
  assert.match(auth,/params && params.get\('token'\)[\s\S]+openOverlay\('create'\)/);
  assert.match(auth,/CCAuthority\.ask\('\/api\/signup'/);
});
test('the existing signup opens on request and Keep listening unlocks it without granting a session',()=>{
  const fn=auth.slice(auth.indexOf('    function openOverlay('),auth.indexOf('    function clearIdentity('));
  let locked=0,unlocked=0,focus=0;
  const original={focus(){focus++;}};
  const context={optional:true,hasSession:()=>false,showStep(){},currentStep:'email',
    returnFocus:null,chatVerification:false,
    document:{activeElement:original},els:{overlay:{style:{display:'none'}},emailInput:{focus(){}}},
    lockPage:()=>{locked++;},unlockPage:()=>{unlocked++;}};
  vm.createContext(context);vm.runInContext(fn,context);
  assert.equal(context.closeOverlay(),false);
  context.openOverlay('email');
  assert.equal(locked,1);assert.equal(context.els.overlay.style.display,'grid');
  assert.equal(context.dismissListenerSignup(),true);
  assert.equal(unlocked,1);assert.equal(focus,1);assert.equal(context.els.overlay.style.display,'none');
  assert.equal(context.hasSession(),false);
  context.optional=false;assert.equal(context.dismissListenerSignup(),false);
});
