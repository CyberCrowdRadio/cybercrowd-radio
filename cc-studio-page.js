/* CCStudioPage — studio broadcast controls for studio.html.
 * One file, one job: the booth.
 *
 * DOES: GO LIVE / GO OFF AIR (remembers the stream URL),
 *       SAY IT + GONG IT via the booth's own voice.
 * DOES NOT: touch the player on station.html — the stream URL is
 *       shared through localStorage ("cc-studio-url"), which the
 *       player page picks up on its next visit.
 */
(function () {
  "use strict";
  

  var url = document.getElementById("studioStreamUrl");
  var goBtn = document.getElementById("goLiveBtn");
  var offBtn = document.getElementById("goOffAirBtn");
  var status = document.getElementById("studioStatus");
  var sayInput = document.getElementById("kineticSay");
  var sayBtn = document.getElementById("kineticSayBtn");
  var gongBtn = document.getElementById("gongBtn");

  // The studio sends the mixed capture stream, never the receiver password.
  let socket=null, recorder=null, generation=0, timer=null, authorized=false, ownerReady=false;
  const identity=document.getElementById("handleText");
  const lamp=document.getElementById("onairText");
  const initialSession=localStorage.getItem("ccr-session");
  const inputStatus=document.getElementById("studioInputStatus");
  const reportInput=s=>{if(inputStatus)inputStatus.textContent=s;};
  const modeLive=document.getElementById("modeLive"), stationStudio=document.getElementById("stationStudio");
  if(modeLive&&stationStudio)modeLive.addEventListener("click",()=>{stationStudio.hidden=false;stationStudio.scrollIntoView({block:"nearest"});});
  let receiverWasPlaying=false;
  function report(s){if(status)status.textContent=s;}
  function stop(message){
    generation++;clearInterval(timer);timer=null;authorized=false;
    if(window.CCStudioTheme)window.CCStudioTheme.end();
    const r=recorder;recorder=null;
    if(r&&r.state!=="inactive")r.stop();
    const w=socket;socket=null;if(w)w.close();
    if(goBtn){goBtn.disabled=!ownerReady;goBtn.hidden=false;}
    if(lamp)lamp.textContent="STANDBY";
    if(offBtn)offBtn.hidden=true;
    if(modeLive){modeLive.setAttribute("aria-pressed","false");modeLive.classList.remove("is-active");}
    if(receiverWasPlaying&&window.CCStream){receiverWasPlaying=false;Promise.resolve(window.CCStream.play()).catch(()=>{});}
    report(message);
  }
  if(url){url.disabled=true;url.value="https://studio.cybercrowdradio.com";}
  if(goBtn)goBtn.addEventListener("click",async()=>{
    if(socket||!ownerReady||goBtn.disabled)return;
    goBtn.disabled=true;
    const session=localStorage.getItem("ccr-session");
    const jacks=window.CCRadioJacks;
    if(!session){stop("Sign in as radio owner first.");return;}
    if(!jacks){stop("Audio mixer unavailable.");return;}
    if(!Object.values(jacks.status()).some(Boolean)){report("Connecting microphone…");if(!await jacks.plug("mic","")){stop(jacks.lastError||"Microphone permission required.");return;}}
    if(!window.MediaRecorder){stop("This browser cannot encode live audio.");return;}
    const mime=["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/mp4"].find(t=>MediaRecorder.isTypeSupported(t));
    if(!mime){stop("No supported audio encoding on this browser.");return;}
    const id=++generation;goBtn.disabled=true;if(offBtn)offBtn.hidden=false;
    try{
      await jacks.init();
      if(id!==generation)return;
      recorder=new MediaRecorder(jacks.getStream(),{mimeType:mime,audioBitsPerSecond:128000});
      socket=new WebSocket("wss://studio.cybercrowdradio.com/ingest");
      const ws=socket,r=recorder;
      report("Connecting to studio authority…");
      const deadline=Date.now()+20000;
      timer=setInterval(()=>{
        if(id!==generation)return;
        if(localStorage.getItem("ccr-session")!==session||!Object.values(jacks.status()).some(Boolean))stop("Studio disconnected — automated radio resumes.");
        else if(!authorized&&Date.now()>deadline)stop("Studio authorization timed out.");
      },500);
      ws.onopen=()=>{if(id===generation)ws.send(session);};
      ws.onmessage=e=>{
        if(id!==generation)return;
        if(e.data==="ON_AIR"){if(lamp)lamp.textContent="ON AIR";report("Studio receiver connected — broadcasting.");return;}
        if(e.data!=="AUTHORIZED"||authorized)return;
        authorized=true;
        r.ondataavailable=ev=>{
          if(id!==generation||!ev.data.size)return;
          if(ws.readyState!==WebSocket.OPEN||ws.bufferedAmount>1048576){stop("Audio connection stalled — automated radio resumes.");return;}
          ws.send(ev.data);
        };
        r.onerror=()=>{if(id===generation)stop("Audio encoder failed.");};
        try{
          if(stationStudio&&window.CCStream){receiverWasPlaying=window.CCStream.isPlaying();window.CCStream.pause();}
          r.start(250);if(lamp)lamp.textContent="SENDING";report("Audio sending — receiver confirmation pending.");goBtn.hidden=true;
          if(window.CCStudioTheme)window.CCStudioTheme.begin().catch(e=>report("Opening theme failed: "+e.message));
          if(modeLive){modeLive.setAttribute("aria-pressed","true");modeLive.classList.add("is-active");}
        }catch(e){stop(e.message);}
      };
      ws.onerror=()=>{if(id===generation)stop("Studio connection failed.");};
      ws.onclose=e=>{if(id===generation)stop(e.code===1008?"Radio owner authorization denied.":e.code===1013?"Studio is occupied.":"Studio disconnected — automated radio resumes.");};
    }catch(e){if(id===generation)stop(e.message);}
  });
  if(offBtn)offBtn.addEventListener("click",()=>stop("Studio disconnected — automated radio resumes."));
  for(const name of ["modeAIDJ","modeStraight"]){const btn=document.getElementById(name);if(btn)btn.addEventListener("click",()=>{if(socket){receiverWasPlaying=false;stop("Studio disconnected — automated radio resumes.");}},true);}
  window.addEventListener("pagehide",()=>{receiverWasPlaying=false;stop("Studio disconnected.");});
  if(goBtn)goBtn.disabled=true;
  report("Checking your existing account…");
  (async()=>{try{if(!initialSession)throw Error("Sign in on the radio page first.");const a=await window.CCAuthority.ask("/api/session",{session:initialSession});if(!a.success||!a.uidl)throw Error("Verified account with UIDL required.");if(identity)identity.textContent=a.stageName||"Signed in";const label=document.getElementById("studioOwnerName");if(label)label.textContent=a.stageName||"Studio";const b=await window.CCAuthority.ask("/api/channel-projects",{session:initialSession,action:"studio-authorize"});if(localStorage.getItem("ccr-session")!==initialSession)throw Error("Account changed. Reload studio.");if(!b.studioAuthorized)throw Error(b.error||"Station owner authorization unavailable.");ownerReady=true;goBtn.disabled=false;report("Ready — GO LIVE connects the microphone automatically.");}catch(e){report(e.message);}})();
  function buildInputs() {
    const jacks = window.CCRadioJacks;
    if (!jacks || !status) return;
    const panel = document.createElement("section");
    panel.setAttribute("aria-label", "Studio input channels");
    const heading=document.createElement("h3");heading.textContent="Studio input channels";panel.appendChild(heading);
    const scan=document.createElement("button");scan.type="button";scan.className="btn btn-secondary";scan.textContent="Detect audio devices";panel.appendChild(scan);
    const rows=document.createElement("div");panel.appendChild(rows);
    const camera=document.createElement("select");camera.setAttribute("aria-label","Camera device");
    const camBtn=document.createElement("button");camBtn.type="button";camBtn.className="btn btn-secondary";camBtn.textContent="Preview camera";
    const preview=document.createElement("video");preview.autoplay=true;preview.muted=true;preview.playsInline=true;preview.style.maxWidth="100%";preview.hidden=true;
    panel.append(camera,camBtn,preview);
    let cameraStream=null, cameraPending=false, cameraGeneration=0;
    const channelRows=[];
    async function refresh() {
      const devices=await jacks.devices();
      for(const item of [...channelRows,{select:camera,kind:"videoinput"}]){
        const selected=item.select.value;
        item.select.replaceChildren(new Option("Default device",""));
        devices.filter(d=>d.kind===item.kind).forEach((d,i)=>{if(d.deviceId)item.select.add(new Option(d.label||item.kind+" "+(i+1),d.deviceId));});
        if(Array.from(item.select.options).some(o=>o.value===selected))item.select.value=selected;
      }
    }
    function addChannel(name,label){
      const row=document.createElement("fieldset");row.className="field";
      const legend=document.createElement("legend");legend.textContent=label;
      const select=document.createElement("select");select.setAttribute("aria-label",label+" device");select.add(new Option("Default device",""));
      const plug=document.createElement("button");plug.type="button";plug.className="btn btn-secondary";plug.textContent="Connect";
      const gain=document.createElement("input");gain.type="range";gain.min="0";gain.max="1";gain.step=".01";gain.value="1";gain.setAttribute("aria-label",label+" gain");
      const meter=document.createElement("meter");meter.min=0;meter.max=1;meter.value=0;meter.setAttribute("aria-label",label+" signal");
      const mute=document.createElement("button");mute.type="button";mute.className="btn btn-secondary";mute.textContent="Mute";mute.setAttribute("aria-pressed","false");
      row.append(legend,select,plug,gain,mute,meter);rows.appendChild(row);
      const item={select,kind:"audioinput",name,plug,meter,mute};channelRows.push(item);
      plug.addEventListener("click",async()=>{
        if(jacks.status()[name]){jacks.unplug(name);return;}
        plug.disabled=true;
        try{if(!await jacks.plug(name,select.value))throw new Error(jacks.lastError||"Input unavailable");jacks.volume(name,Number(gain.value));jacks.mute(name,mute.getAttribute("aria-pressed")==="true");await refresh();reportInput(label+" connected — ready for studio mix.");}
        catch(e){status.textContent=e.message;}finally{plug.disabled=false;}
      });
      gain.addEventListener("input",()=>jacks.volume(name,Number(gain.value)));
      mute.addEventListener("click",()=>{const on=mute.getAttribute("aria-pressed")!=="true";mute.setAttribute("aria-pressed",String(on));mute.textContent=on?"Unmute":"Mute";jacks.mute(name,on);});
    }
    [["mic","Microphone"],["turntable","Turntable 1"],["turntable2","Turntable 2"],["mixer","Bose T1 / audio interface"],["aux","Computer / auxiliary"]].forEach(([n,l])=>addChannel(n,l));
    const add=document.createElement("button");add.type="button";add.className="btn btn-secondary";add.textContent="Add audio input";panel.appendChild(add);
    let next=1;add.addEventListener("click",()=>{const n=next++;addChannel("extra"+n,"Additional input "+n);refresh().catch(e=>status.textContent=e.message);});
    scan.addEventListener("click",async()=>{let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true});await refresh();status.textContent="Audio devices detected. Select and connect a jack.";}catch(e){status.textContent=e.message;}finally{if(stream)stream.getTracks().forEach(t=>t.stop());}});
    function stopCamera(){cameraGeneration++;if(cameraStream)cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;preview.srcObject=null;preview.hidden=true;camBtn.textContent="Preview camera";}
    camBtn.addEventListener("click",async()=>{if(cameraStream){stopCamera();return;}if(cameraPending)return;cameraPending=true;const generation=++cameraGeneration;try{const s=await navigator.mediaDevices.getUserMedia({audio:false,video:camera.value?{deviceId:{exact:camera.value}}:true});if(generation!==cameraGeneration){s.getTracks().forEach(t=>t.stop());return;}cameraStream=s;preview.srcObject=s;preview.hidden=false;camBtn.textContent="Disconnect camera";await refresh();status.textContent="Camera preview — not publicly broadcasting.";}catch(e){status.textContent=e.message;}finally{cameraPending=false;}});
    document.getElementById("studioInputs").appendChild(panel);
    const tick=setInterval(()=>{for(const r of channelRows){const on=!!jacks.status()[r.name];r.meter.value=jacks.meter(r.name);r.select.disabled=on;r.plug.textContent=on?"Disconnect":"Connect";}},150);
    window.addEventListener("pagehide",()=>{clearInterval(tick);jacks.killAll();stopCamera();});
    refresh().catch(()=>{});
  }
  buildInputs();

  function speak(text, done) {
    if (!("speechSynthesis" in window)) { done(); return; }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.onend = done;
      u.onerror = done;
      setTimeout(function () { try { window.speechSynthesis.cancel(); } catch (_) {} done(); }, 30000);
      window.speechSynthesis.speak(u);
    } catch (_) { done(); }
  }

  if (sayBtn) sayBtn.addEventListener("click", function () {
    var text = ((sayInput && sayInput.value) || "").trim();
    if (!text) return;
    if (status) status.textContent = "Kinetic is talking\u2026";
    speak(text, function () {
      if (sayInput) sayInput.value = "";
      if (status) status.textContent = "Back to the music.";
    });
  });

  if (gongBtn) gongBtn.addEventListener("click", function () {
    var text = ((sayInput && sayInput.value) || "").trim();
    if (status) status.textContent = "GONGED!";
    if (text) {
      speak(text, function () {
        if (sayInput) sayInput.value = "";
        if (status) status.textContent = "Kinetic takes back over.";
      });
    } else {
      setTimeout(function () {
        if (status) status.textContent = "Kinetic takes back over.";
      }, 800);
    }
  });
})();
