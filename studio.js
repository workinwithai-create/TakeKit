// Views share the original transport, recorder, comp and export engine.
(() => {
  const one = selector => document.querySelector(selector);
  const pages = {
    studio: ["Studio", "takes"], song: ["Song", "song", "backing"],
    inputs: ["Inputs", "inputs"], lyrics: ["Lyrics", "lyrics"],
    chain: ["Vocal FX", "chain"], mixer: ["Mix", "mixer", "brain"],
    export: ["Export", "export"]
  };
  for (const [key,[title]] of Object.entries(pages)) {
    if (key === "export") continue;
    const btn = document.createElement("button");
    btn.textContent = title;
    btn.dataset.open = key;
    one("nav").append(btn);
  }
  function openPage(key) {
    const [, ...visible] = pages[key];
    for (const panel of document.querySelectorAll(".card:not(.transport)"))
      panel.hidden = !visible.some(c => panel.classList.contains(c));
    for (const b of document.querySelectorAll(".top [data-open]"))
      b.setAttribute("aria-current", b.dataset.open === key ? "page" : "false");
    $("arrangement").hidden = key !== "studio";
    document.body.dataset.page = key;
    if (key === "studio") refresh();
    window.scrollTo(0,0);
  }
  document.querySelectorAll("[data-open]").forEach(b => b.onclick = () => openPage(b.dataset.open));
  $("bring").onclick = () => { openPage("song"); $("bkFile").click(); };
  $("home").onclick = () => seekBar(0);
  $("nameSong").onclick = () => {
    const next = prompt("Session name", state.sessionName || "");
    if (next != null) { state.sessionName = next.trim().slice(0,72); saveMix(); refresh(); }
  };
  $("grid").onkeydown = e => {
    if (!e.target.matches("td.cell") || !["Enter"," "].includes(e.key)) return;
    e.preventDefault();
    const {seg,take} = e.target.dataset;
    e.target.click();
    one('#grid [data-seg="'+seg+'"][data-take="'+CSS.escape(take)+'"]')?.focus();
  };
  const paths = {
    voice: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8",
    backing:"M2 10v5M6 6v12M10 2v20M14 8v9M18 5v14M22 10v5",
    drums:"M3 11c0-4 18-4 18 0v7c0 4-18 4-18 0zM3 11c0 4 18 4 18 0M6 13v6M18 13v6M4 2l7 8m9-8-6 8",
    bass:"M4 15c-5 4 2 10 6 5l4-6-4-4zM12 12l8-9 2 2-9 9M7 16l2 2",
    keys:"M2 5h20v14H2zM7 5v14M12 5v14M17 5v14M6 5v7h2V5M16 5v7h2V5",
    pad:"M2 13q5-15 10 0t10 0M2 8q5-12 10 0t10 0",
    play:"M4 6h7v3H4zM13 11h7v3h-7zM7 16h6v3H7z"
  };
  const labels = {voice:"Vocals", backing:"Backing", drums:"Drums", bass:"Bass", keys:"Keys", pad:"Strings", play:"MIDI"};
  const colors = {voice:"#ffcb73", backing:"#8ddfe7", drums:"#66d4bb", bass:"#9daafa", keys:"#f6b973", pad:"#d097df", play:"#97d2fe"};
  const muteId = k => k === "voice" ? $("vm") : k === "backing" ? $("bkMute") : one('[data-m="'+k+'"]');
  const icon = k => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
  // PCM peaks for uploaded audio. Instrument blocks show the engine's timed notes.
  function wave(g,w,h,pcm,from,span,x0=0,x1=w) {
    const stride = span/w;
    for(let x=x0;x<x1;x++){
      const begin = Math.max(0, Math.floor(from+x*stride));
      const end = Math.min(pcm.length, Math.ceil(from+(x+1)*stride));
      let v=0;
      for(let i=begin;i<end;i+=Math.max(1,Math.floor(stride/384))) v=Math.max(v,Math.abs(pcm[i]));
      const height = Math.max(1,Math.sqrt(v)*(h-6));
      g.fillRect(x,(h-height)/2,1,height);
    }
  }
  function drawTrack(canvas,k,events) {
    const w = Math.round(canvas.clientWidth*2), h = canvas.clientHeight*2;
    if(!w || !h) return;
    canvas.width=w; canvas.height=h;
    const g=canvas.getContext("2d");
    g.fillStyle=colors[k];
    if(k==="voice"){
      const chosen=choiceFor("voice"), byId=new Map(takes.map(t=>[t.id,t]));
      chosen.forEach((id,i)=>{
        const t=byId.get(id);
        if(t) wave(g,w,h,t.data,0,t.data.length,Math.round(w*i/chosen.length),Math.round(w*(i+1)/chosen.length));
      });
    } else if(k==="backing"){
      wave(g,w,h,window.__pro.bkMono(),SR*(state.bk.offsetMs/1000+state.bk.startBar*240/state.bpm),SR*loopDur());
    } else {
      const unit=w/loopSteps();
      let low=128, high=0;
      for(const e of events){low=Math.min(low,e.n);high=Math.max(high,e.n);}
      for(const e of events){
        const y=(h-28)*(1-(e.n-low)/Math.max(1,high-low))+10;
        g.globalAlpha=Math.min(1,0.35+e.v);
        g.fillRect(e.abs*unit,y,Math.max(2,e.d*unit-1.3),k==="drums"?9:6);
      }
    }
  }
  function position(step) {
    const t=step*stepDur(), m=Math.floor(t/60), s=Math.floor(t%60);
    const txt=String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");
    if ($("clock").textContent!==txt) $("clock").textContent=txt;
    $("needle").style.left=clamp(100*step/loopSteps(),0,100)+"%";
  }
  window.studioPosition=position;
  function refresh() {
    const name=state.sessionName || state.bk.name || (demoRoom ? "Four takes in A minor" : "Untitled session");
    one("#nameSong span").textContent=name;
    $("tempo").textContent=state.bpm+" BPM";
    $("scale").textContent=NAMES[state.keyRoot]+" "+state.mode;
    $("length").textContent=state.bars+" bars · "+fmtMS(loopDur());
    $("tapBtn").textContent=mic?"Mic on":"Enable mic";
    $("tapBtn").classList.toggle("on",!!mic);
    if(!play) position(curBar()*STEPS);
    if($("arrangement").hidden)return;
    const events=song().events, live=takes.some(compatible);
    const channels=["voice",...(__pro.isBk()?["backing"]:[]),...CHAIRS.map(c=>c.id).filter(k=>events.some(e=>e.ch===k))];
    const root=$("tracks");
    root.replaceChildren();
    for(const k of channels){
      const muted=muteId(k)?.classList.contains("on");
      const row=document.createElement("div");
      row.className="track"+(muted?" muted":"");
      row.style.setProperty("--tone",colors[k]);
      const empty=k==="voice"&&!live;
      row.innerHTML='<div class="strip">'+icon(k)+'<strong>'+labels[k]+'</strong><button aria-label="Mute '+labels[k]+'" aria-pressed="'+!!muted+'">M</button></div><div class="clip">'+(empty?'<button>+ Import vocal takes</button>':'<canvas aria-label="'+labels[k]+' timeline"></canvas>')+'</div>';
      root.append(row);
      row.querySelector(".strip button").onclick=()=>{muteId(k).click(); refresh();};
      const clip=row.querySelector(".clip");
      if(empty) clip.querySelector("button").onclick=()=>$("impFile").click();
      else {
        drawTrack(clip.firstChild,k,events.filter(e=>e.ch===k));
        clip.onclick=e=>seekBar((e.clientX-clip.getBoundingClientRect().left)/clip.clientWidth*state.bars);
      }
    }
    const empty=one("#grid .empty");
    one(".takes").classList.toggle("vacant", !!empty);
    if(empty && lane==="voice"){
      empty.textContent=live?"Select a take to begin.":"Sing a few passes. Compare the best take with the automatic comp, then lock the parts you love.";
      if(!roomKey&&!demoRoom) {
        const a=document.createElement("a"); a.href="?demo=1"; a.textContent="Try four demo takes →"; empty.append(a);
      }
    }
  }
  let scheduled=false;
  function update(){
    if(scheduled)return;
    scheduled=true;
    requestAnimationFrame(()=>{scheduled=false; refresh();});
  }
  const observer = new MutationObserver(update);
  for(const el of [ui.tl,ui.grid,ui.mix,ui.micState,ui.play,ui.listen])
    observer.observe(el,{childList:true});
  new ResizeObserver(update).observe($("rail"));
  $("bkMute").addEventListener("click",update);
  openPage("studio");
  async function setup(){
    await Promise.all([engineReady,__pro.ready]);
    if (demoRoom) {
      $("context").innerHTML='<a href="./">← Exit demo</a> &nbsp; / &nbsp; Separate local session';
      if(!takes.length){
        setSetting("bars",8);
        setSetting("bpm",92);
        setStatus("Preparing four eight-bar takes…");
        const res=await fetch("demo.wav");
        if(!res.ok) throw Error("Demo unavailable. Return to the studio or reload.");
        await importFiles([new File([await res.blob()],"Demo.wav")]);
      }
    }
    refresh();
  }
  const ready=setup().catch(e=>{setStatus(e.message); throw e;});
  if(roomKey) window.takeKitRoom={ready,importAudio,open:openRoom,render:renderComp,close:()=>{stop();disableMic();}};
  async function openRoom(map) {
    await ready;
    $("context").textContent="Pipe Dreams Studio · "+map.track;
    if(!state.roomSeed){
      state.sessionName=map.title;
      state.lyr.text=map.lyrics;
      const key=/^([A-G])([b#]?)(m|min|minor|major|maj)?$/i.exec(map.key.replace(/\s/g,""));
      if(key){
        state.keyRoot=pc(NAMES.indexOf(key[1].toUpperCase())+(key[2]==="#"?1:key[2]==="b"?-1:0));
        state.mode=/^(m|min|minor)$/i.test(key[3])?"minor":"major";
      }
      state.bpm=map.bpm;
      const progression=map.chords.join(" ");
      if(parseProg(progression)) state.chords=progression;
      if(map.sections.length) state.sections=map.sections.map(s=>({
        name:s.name,bars:s.bars,chords:parseSecProg(s.chords)?s.chords:"",energy:1
      }));
      state.roomSeed=map.fingerprint;
      normSections(); save(); paintAll(); __pro.onSetting("sections");
    }
    if(state.roomSeed!==map.fingerprint) throw Error("Song map changed. This session belongs to an earlier version.");
    refresh();
  }
  async function importAudio(blob,name,backing) {
    if (play || rec) throw Error("Stop the transport before importing.");
    if (!blob?.size) throw Error("No audio available.");
    const file=new File([blob],name,{type:blob.type});
    if(backing) {
      if(state.bk.name && !confirm("Replace the current TakeKit backing for this track?")) return "Cancelled.";
      if(!await __pro.loadBacking(file)) throw Error($("bkErr").textContent);
      return "Backing loaded. Check the downbeat in Song.";
    }
    const n=await importFiles([file]);
    if(!n) throw Error(ui.status.textContent);
    return "Imported "+n+" pass(es) at bar one.";
  }
  async function renderComp() {
    if(gated() && state.bars>FREE_BARS) throw Error("Unlock full-song export first.");
    if(rec || play) throw Error("Stop playback and recording first.");
    if(!takes.some(compatible) || !choiceFor("voice","comp").some(Boolean)) throw Error("Record or import a vocal take first.");
    if(state.voiceMute || !state.voiceGain) throw Error("Unmute Vocals and raise its level.");
    const r=await exportWavBytes({only:["voice"],listen:"comp",dry:true});
    if(!(r.peak>0)) throw Error("The comp is silent.");
    return {blob:new Blob([r.bytes],{type:"audio/wav"}),duration:r.frames/SR,bpm:state.bpm,bars:state.bars};
  }
})();
