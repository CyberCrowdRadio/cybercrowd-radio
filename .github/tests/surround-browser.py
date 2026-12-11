"""Generated audio only: real browser decode and existing karaoke input branch."""
import functools,http.server,json,os,pathlib,shutil,subprocess,tempfile,threading
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).resolve().parents[2]
root=pathlib.Path(tempfile.mkdtemp(prefix='cc-surround-browser-'))
fixture=root/'5.1';fixture.mkdir()
vendor=pathlib.Path(os.environ.get('CC_TEST_VENDOR',str(base/'vendor/hls.light.min.js')))
shutil.copy(vendor,root/'hls.js')
for name in ['cc-surround-receiver.js','cc-eq-engine.js']:shutil.copy(base/name,root/name)
expr='|'.join(f'0.1*sin(2*PI*{hz}*t)' for hz in [220,330,440,80,550,660])
subprocess.run(['ffmpeg','-nostdin','-v','error','-f','lavfi','-i',
 f'aevalsrc={expr}:s=48000:d=8:c=5.1','-c:a','aac','-b:a','384k',
 '-f','hls','-hls_time','4','-hls_list_size','8',str(fixture/'surround.m3u8')],check=True,timeout=30)
(root/'index.html').write_text('''<!doctype html><button id="start">Play generated 5.1 fixture</button>
<script src="hls.js"></script><script src="cc-surround-receiver.js"></script><script src="cc-eq-engine.js"></script>
<script>
let audio,analysers,captionAnalyser,originalSource,transport;
document.querySelector('#start').onclick=async()=>{
 audio=new Audio();audio.crossOrigin='anonymous';window.CCPlayerAudio=audio;
 const original=location.origin+'/unavailable.mp3';
 transport=CCSurroundReceiver.attach(audio,original,{surroundForStreamUrl:original,surroundUrl:location.origin+'/5.1/surround.m3u8'});
 if(!CCEQEngine.attach(audio))throw Error('EQ attach failed');
 originalSource=audio._ccEqSource;
 captionAnalyser=CCEQEngine.audioContext().createAnalyser();captionAnalyser.fftSize=2048;
 originalSource.connect(captionAnalyser);
 const splitter=CCEQEngine.audioContext().createChannelSplitter(6);originalSource.connect(splitter);
 analysers=Array.from({length:6},(_,ch)=>{const a=CCEQEngine.audioContext().createAnalyser();a.fftSize=4096;splitter.connect(a,ch);return a;});
 await audio.play();
};
function measure(){return analysers.map(a=>{const bins=new Float32Array(a.frequencyBinCount);a.getFloatFrequencyData(bins);let index=0;for(let n=1;n<bins.length;n++)if(bins[n]>bins[index])index=n;return {hz:index*CCEQEngine.audioContext().sampleRate/a.fftSize,db:bins[index]};});}
</script>''')
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CC_TEST_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(f'http://127.0.0.1:{server.server_port}/');page.click('#start')
 page.wait_for_function('audio && audio.currentTime > 1.5',timeout=30000)
 result=page.evaluate('''()=>{const bins=new Float32Array(captionAnalyser.frequencyBinCount);captionAnalyser.getFloatFrequencyData(bins);CCEQEngine.setBand(1,2);CCEQEngine.setVolume(.7);CCEQEngine.reset();return {transport,channels:measure(),sameAudio:CCPlayerAudio===audio,sameSource:audio._ccEqSource===originalSource,captionEnergy:Array.from(bins).some(v=>v>-60)};}''')
 assert not errors,errors
 assert result['sameAudio'] and result['sameSource'] and result['captionEnergy'],result
 for actual,hz in zip(result['channels'],[220,330,440,80,550,660]):
  assert actual['db'] is not None and actual['db']>-60 and abs(actual['hz']-hz)<20,result
 print('PASS Chromium AAC/HLS: six decoded channels; same karaoke player/source and active analysis signal; EQ controls retained')
 print(json.dumps(result))
 browser.close()
server.shutdown()
