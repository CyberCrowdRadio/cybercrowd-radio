/* Radio Jacks — device capture and mixed audio output only.
 * Each jack selects a real browser-exposed input. No automatic speaker monitoring.
 * Analog sources must first be connected to a compatible digital audio interface.
 */
(function () {
  "use strict";
  const Jacks = {
    ctx: null, master: null, output: null, monitor: null,
    inputs: Object.assign(Object.create(null), {mic:null, turntable:null, aux:null}),
    streams: Object.create(null), pending: new Map(),
    async init() {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.output = this.ctx.createMediaStreamDestination();
        this.monitor = this.ctx.createGain();
        this.monitor.gain.value = 0;
        this.master.connect(this.output);
        this.master.connect(this.monitor);
        this.monitor.connect(this.ctx.destination);
      }
      await this.ctx.resume();
      return true;
    },
    async devices() {
      if (!navigator.mediaDevices) throw new Error("Media devices unavailable");
      return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "audioinput" || d.kind === "videoinput");
    },
    async plug(name, deviceId) {
      if (!name || this.pending.has(name)) return false;
      if (this.inputs[name]) return true;
      const attempt = {};
      this.pending.set(name, attempt);
      let stream, source, gain;
      try {
        await this.init();
        const audio = {echoCancellation:false, noiseSuppression:false, autoGainControl:false};
        if (deviceId) audio.deviceId = {exact:deviceId};
        stream = await navigator.mediaDevices.getUserMedia({audio,video:false});
        if (this.pending.get(name) !== attempt) { stream.getTracks().forEach(t=>t.stop()); return false; }
        const actualId = stream.getAudioTracks()[0].getSettings().deviceId;
        if (actualId && Object.values(this.inputs).some(i=>i && i.deviceId===actualId)) {
          throw new Error("This device is already connected to another jack. Use its hardware mixer or another input.");
        }
        source=this.ctx.createMediaStreamSource(stream);
        gain=this.ctx.createGain();
        const analyser=this.ctx.createAnalyser();
        analyser.fftSize=256;
        source.connect(gain);
        gain.connect(analyser);
        analyser.connect(this.master);
        this.inputs[name]={source,gain,analyser,deviceId:actualId,level:1,muted:false};
        this.streams[name]=stream;
        stream.getAudioTracks().forEach(t=>t.addEventListener("ended",()=>{if(this.streams[name]===stream)this.unplug(name);}));
        return true;
      } catch(e) {
        if(source)source.disconnect();
        if(gain)gain.disconnect();
        if(stream)stream.getTracks().forEach(t=>t.stop());
        this.lastError=e.message;
        return false;
      } finally { if(this.pending.get(name)===attempt)this.pending.delete(name); }
    },
    unplug(name) {
      this.pending.delete(name);
      const input=this.inputs[name];
      if(input){input.source.disconnect();input.gain.disconnect();input.analyser.disconnect();}
      if(this.streams[name])this.streams[name].getTracks().forEach(t=>t.stop());
      this.inputs[name]=null;
      delete this.streams[name];
    },
    apply(name) {
      const i=this.inputs[name];
      if(i)i.gain.gain.setTargetAtTime(i.muted?0:i.level,this.ctx.currentTime,0.01);
    },
    volume(name,level) {const i=this.inputs[name];if(i&&Number.isFinite(Number(level))){i.level=Math.max(0,Math.min(1,Number(level)));this.apply(name);}},
    mute(name,muted) {const i=this.inputs[name];if(i){i.muted=!!muted;this.apply(name);}},
    meter(name) {
      const i=this.inputs[name];if(!i)return 0;
      const a=new Float32Array(i.analyser.fftSize);i.analyser.getFloatTimeDomainData(a);
      return Math.min(1,Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length));
    },
    getStream() {return this.output?this.output.stream:null;},
    setMonitor(on) {if(this.monitor)this.monitor.gain.setTargetAtTime(on?1:0,this.ctx.currentTime,0.01);},
    status() {return Object.fromEntries(Object.entries(this.inputs).map(([name,i])=>[name,!!i]));},
    killAll() {for(const name of new Set([...Object.keys(this.inputs),...this.pending.keys()]))this.unplug(name);this.setMonitor(false);}
  };
  window.CCRadioJacks=Jacks;
})();
