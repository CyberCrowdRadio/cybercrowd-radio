/* CyberCrowd Radio — $3.99 monthly membership.
 * Verified Stripe billing through existing authority; never grant access from URL or local flags.
 * Preserves seven-day trial and existing free radio.
 */
(function(){
"use strict";
let active=false,trialing=false,busy=false,known=false;
const session=()=>localStorage.getItem('ccr-session');
function status(message){const e=document.getElementById('memberStatus');if(e)e.textContent=message;}
async function ask(action){
 const token=session();if(!token)throw Error('Sign in to your verified CyberCrowd account first.');
 const res=await fetch('https://radio-authority.cybercrowdradio.workers.dev/api/membership',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session:token,action})});
 const result=await res.json();
 if(!res.ok||!result.success)throw Error(result.error||'Membership unavailable.');
 if(token!==session())throw Error('Your account changed. Sign in again.');
 return result;
}
async function navigate(action){
 if(busy)return;busy=true;
 try{
  status('Connecting to Stripe…');
  const r=await ask(action);
  const expected=action==='portal'?'https://billing.stripe.com/':'https://checkout.stripe.com/';
  if(!r.url?.startsWith(expected))throw Error('Invalid billing destination.');
  location.assign(r.url);
 }catch(e){status(e.message);}finally{busy=false;}
}
function buildUI(){
 const section=document.getElementById('membership');if(!section)return;
 const body=section.querySelector('.section-body')||section;
 let div=document.getElementById('memberUI');
 if(!div){div=document.createElement('div');div.id='memberUI';div.style.cssText='text-align:center;padding:20px';body.appendChild(div);}
 div.replaceChildren();
 const info=document.createElement('p');
 info.textContent=active?'Active CyberCrowd membership':trialing?'Your membership trial is active.': '$3.99/month · Seven-day trial for eligible new subscribers.';
 div.append(info);
 const signedIn=!!session();
 const action=document.createElement(signedIn?'button':'a');action.className='btn btn-primary btn-lg';
 if(signedIn){
  action.type='button';
  action.textContent=active||trialing?'Manage membership':'Subscribe — $3.99/month';
  action.onclick=()=>navigate(active||trialing?'portal':'checkout');
 }else{
  action.href='/station';
  action.textContent='Sign up or sign in to continue';
 }
 div.append(action);
 const note=document.createElement('p');note.id='memberStatus';note.setAttribute('role','status');div.append(note);
 if(!signedIn)note.textContent='Verify your free station account first, then return here to subscribe.';
 else if(!known)note.textContent='Membership status not yet verified.';
}
async function refresh(){
 active=false;trialing=false;known=false;buildUI();
 if(!session())return;
 try{const r=await ask('status');active=r.active===true;trialing=r.trialing===true;known=true;buildUI();}
 catch(e){status(e.message);}
}
window.CCMembership={isMember:()=>active,inTrial:()=>trialing,hasCleanAudio:()=>active||trialing,startCheckout:()=>navigate('checkout'),cancelMembership:()=>navigate('portal'),refresh};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',refresh);else refresh();
window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
window.addEventListener('storage',e=>{if(e.key==='ccr-session')refresh();});
})();
