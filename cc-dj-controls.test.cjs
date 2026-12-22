const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
(async()=>{
  const buttons={};let posted=[], pending=null, status='';
  for(const mode of ['thunder','fade'])buttons[mode+'Btn']={classList:{toggle(){}},setAttribute(){},parentNode:{insertAdjacentElement(){}},addEventListener(_,fn){this.click=fn;}};
  for(const id of ['protectEndingBtn','endingPanel','endingTitle','endingHint'])
    buttons[id]={style:{},classList:{toggle(){}},setAttribute(){},addEventListener(_,fn){this.click=fn;}};
  const owner={verified:true,email:'cybercrowdradio@gmail.com'};
  const window={CCAccount:owner,addEventListener(){}};
  const document={readyState:'complete',getElementById(id){return id==='djControlStatus'?{set textContent(t){status=t;}}:buttons[id];}};
  const context={window,document,localStorage:{getItem(){return 'fixture-token';}},setInterval(){},AbortSignal,
    fetch:async(_url,init={})=>{
      if(init.method==='POST') {posted.push(JSON.parse(init.body));return new Promise(resolve=>{pending=resolve;});}
      return {ok:true,json:async()=>({success:true,now:{id:'a'.repeat(64),title:'Fixture song'},recordingId:'b'.repeat(64),settings:{thunder:false,fade:false}})};
    }};
  vm.runInNewContext(fs.readFileSync(__dirname+'/cc-dj-controls.js','utf8'),context);
  await new Promise(setImmediate);
  buttons.thunderBtn.click();await new Promise(setImmediate);
  assert.equal(posted.length,1);assert.equal(posted[0].session,'fixture-token');
  assert.equal(buttons.fadeBtn.disabled,true,'prevent overlapping writes while saving');
  assert(!status.includes('saved'),'never show success before server acknowledgement');
  pending({ok:false,json:async()=>({success:false,error:'Song changed. Tap again for the current song.'})});
  await new Promise(setImmediate);
  assert.match(status,/Song changed/);
  buttons.protectEndingBtn.click();await new Promise(setImmediate);
  assert.equal(posted[1].mode,'protectEnding');
  assert.equal(posted[1].recordingId,'b'.repeat(64));
  pending({ok:true,json:async()=>({success:true})});
  await new Promise(setImmediate);
  assert.match(status,/Ending protection saved/);
  window.CCAccount=null;buttons.fadeBtn.click();assert.equal(posted.length,2,'signed out cannot post');
  console.log('PASS: button posts confirmed song/session, busy state, no false success, stale song error, sign-out');
})().catch(e=>{console.error(e);process.exitCode=1;});
