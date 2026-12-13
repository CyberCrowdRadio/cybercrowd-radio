'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/cc-shared-song.js','utf8');
const origin = 'https://cybercrowdradio.com';
function create(params, blocked) {
  let audio, destination, label;
  const player = {textContent:''};
  const button = {setAttribute(_, value) { label = value; }};
  class FakeAudio extends EventTarget {
    constructor() { super(); audio = this; this.paused = true; this.starts = 0; }
    async play() {
      this.starts++;
      if (blocked && this.starts === 1) throw new DOMException('', 'NotAllowedError');
      this.paused = false;
      this.dispatchEvent(new Event('playing'));
    }
    pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  }
  const window = {
    location:{href:origin + '/station?' + params,replace(url){destination=url;}},
    addEventListener(){}
  };
  vm.runInNewContext(source,{window,Audio:FakeAudio,URL,URLSearchParams});
  const volume = {value:'55', addEventListener(){}};
  const shared = window.CCSharedSong.mountPlayer({playButton:button,title:player,volume,showPlaying(){}});
  return {audio,shared,player,destination:()=>destination,label:()=>label};
}
(async () => {
  const params = new URLSearchParams({track:'full/Track A & B.mp3',revision:'test-etag',ref:'r123'});
  const first=create(params,false);
  assert.equal(first.audio.starts,1);
  const asset=new URL(first.audio.src,origin);
  assert.equal(asset.pathname,'/track-by-key');
  assert.equal(asset.searchParams.get('key'),'full/Track A & B.mp3');
  assert.equal(asset.searchParams.get('revision'),'test-etag');
  assert.equal(first.audio.volume,.55);
  assert.equal(first.destination(),undefined);
  first.audio.dispatchEvent(new Event('ended'));
  assert.equal(first.destination(),origin+'/?ref=r123');
  const blocked=create(params,true);
  await new Promise(setImmediate);
  assert.match(blocked.player.textContent,/press Play/);
  blocked.shared.toggle();
  assert.equal(blocked.audio.starts,2);
  assert.equal(blocked.label(),'Pause shared song');
  const failed=create(params,false);
  failed.audio.dispatchEvent(new Event('error'));
  assert.match(failed.player.textContent,/unavailable/);
  failed.shared.toggle();
  assert.equal(failed.destination(),origin+'/?ref=r123');
  const invalid=create('track=https://example.com/other.mp3&revision=r',false);
  assert.equal(invalid.shared,null);
  assert.equal(invalid.audio,undefined);
  console.log('PASS exact versioned track, autoplay, existing Play fallback, error recovery and normal station entrance');
})().catch(error => {console.error(error); process.exitCode=1;});
