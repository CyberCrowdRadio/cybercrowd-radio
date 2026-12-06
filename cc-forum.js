/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: cc-forum.js
Movements: Connect the Android-friendly forum controls to the member forum API.
Purpose: Publish suggestions, add replies, and show recorded decisions.
Does NOT: Decide membership or authority in the browser.
*/
(() => {
  'use strict';
  const root='/api/member-forum';
  const $=id=>document.getElementById(id);
  const fields=['forum-list','forum-thread','forum-access','forum-owner'];
  let current=null, cursor=null, requestCount=0;
  const status=text=>{$('forum-status').textContent=text;};
  function session(){try{return localStorage.getItem('ccr-session');}catch{return null;}}
  function resetViews(){for(const id of fields)$(id).hidden=true;}
  async function api(path='',method='GET',data){
    const token=session();
    if(!token)throw Object.assign(new Error('Sign in at the station to open the forum.'),{code:401});
    const response=await fetch(root+path,{method,cache:'no-store',headers:{Authorization:'Bearer '+token,
      ...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});
    if(token!==session())throw Object.assign(new Error('Your account changed. Sign in again.'),{code:401});
    const result=await response.json();
    if(!response.ok)throw Object.assign(new Error(result.error||'The forum is unavailable.'),{code:response.status});
    return result;
  }
  function failure(e){
    if([401,403,409].includes(e.code)&&/sign in|paying members|identity/i.test(e.message)){
      resetViews();$('forum-access').hidden=false;
      $('forum-topics').replaceChildren();$('forum-replies').replaceChildren();
      for(const id of ['forum-title','forum-meta','forum-body','forum-decision'])$(id).textContent='';
      current=null;
    }
    status(e.message||'Could not reach the forum. Please try again.');
  }
  function element(tag,content){const e=document.createElement(tag);e.textContent=content;return e;}
  async function list(more=false,notice=''){
    const count=++requestCount;
    try {
      const r=await api(more?'?cursor='+encodeURIComponent(cursor):'');
      if(count!==requestCount)return;
      if(!more){resetViews();$('forum-topics').replaceChildren();current=null;}
      for(const item of r.topics){
        const li=element('li',''),b=element('button',item.title);
        b.type='button';b.addEventListener('click',()=>openThread(item.id));
        li.append(b,element('p',item.status+' · '+item.author+' · '+item.replies+' replies'));
        $('forum-topics').append(li);
      }
      cursor=r.nextCursor;$('forum-more').hidden=!cursor;$('forum-list').hidden=false;
      status(notice||(!r.topics.length&&!more?'No suggestions yet. Start with one change.':''));
    }catch(e){if(count===requestCount)failure(e);}
  }
  function draw(r,focus=true){
    resetViews();current=r.topic.id;$('forum-thread').hidden=false;
    $('forum-title').textContent=r.topic.title;$('forum-meta').textContent=r.topic.author+' · '+r.topic.status;
    $('forum-body').textContent=r.topic.body;
    $('forum-decision').hidden=!r.topic.decision;
    $('forum-decision').textContent=r.topic.decision?'Station decision: '+r.topic.decision.why:'';
    $('forum-owner').hidden=!r.canDecide;
    if(r.canDecide){$('decision-state').value=r.topic.status;$('decision-why').value=r.topic.decision?.why||'';}
    $('forum-replies').replaceChildren();
    for(const reply of r.topic.replies) {
      const li=element('li','');li.append(element('strong',reply.author),element('p',reply.body));$('forum-replies').append(li);
    }
    if(focus)$('forum-title').focus();
  }
  async function openThread(id){
    const count=++requestCount;
    try{const r=await api('/'+encodeURIComponent(id));if(count===requestCount){draw(r);status('');}}
    catch(e){if(count===requestCount)failure(e);}
  }
  function form(id,work){
    $(id).addEventListener('submit',async e=>{
      e.preventDefault();
      const b=e.currentTarget.querySelector('button[type=submit]');
      if(b.disabled)return;
      const data=Object.fromEntries(new FormData(e.currentTarget));
      const count=++requestCount;b.disabled=true;
      try{await work(data,count);}
      catch(err){if(count===requestCount)failure(err);}
      finally{b.disabled=false;}
    });
  }
  $('forum-back').addEventListener('click',()=>list());
  $('forum-more').addEventListener('click',()=>{if(cursor)list(true);});
  form('forum-create',async (data,count)=>{
    await api('','POST',data);
    if(count!==requestCount)return;
    $('forum-create').reset();await list(false,'Suggestion posted.');
  });
  form('forum-reply',async (data,count)=>{
    const r=await api('/'+encodeURIComponent(current)+'/reply','POST',data);
    if(count!==requestCount)return;
    $('forum-reply').reset();draw(r,false);status('Reply posted.');
  });
  form('forum-owner',async (data,count)=>{
    const r=await api('/'+encodeURIComponent(current)+'/decision','PATCH',data);
    if(count===requestCount){draw(r,false);status('Decision saved.');}
  });
  window.addEventListener('storage',e=>{if(e.key==='ccr-session'||e.key===null){resetViews();current=null;list();}});
  list();
})();
