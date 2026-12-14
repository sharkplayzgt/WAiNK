import React, {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import "./style.css";

const KEY="waink-scans-v1";
const demoCar={
 make:"Porsche",model:"911",trim:"Carrera (Demo)",model_year:2022,lights_on:true,
 condition_percent:94,market_value_usd:128000,trade_in_value_usd:116000,registration_fee_usd:450,
 engine_powertrain:"3.0L twin-turbo flat-six",horsepower:379,torque_lb_ft:331,zero_to_60_seconds:4.0,
 drivetrain:"RWD",body_style:"Coupe",rarity_tier:"Rare",alarmed:false,confidence:0.72,
 notes:"Demonstration record only. Replace with a real vehicle photo and Gemini analysis."
};
const money=n=>"$"+Number(n||0).toLocaleString("en-US");
const yearNow=()=>new Date().toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
function derive(v){
 const year=Number(v.model_year)||0;
 return {...v,access_status:v.lights_on===true?"UNLOCKED":"LOCKED",
 entry_method:v.lights_on===true?"NO BYPASS REQUIRED":"AUTHORIZED ACCESS ONLY",
 tracker_status:year>=2020?"ADVANCED":year>=2015?"STANDARD":"NONE",
 tracker_color:year>=2020?"red":year>=2015?"yellow":"green"};
}
function Star({small=false}){return <svg className={"star "+(small?"small":"")} viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="starGrad" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#38E8FF"/><stop offset=".55" stopColor="#B28CFF"/><stop offset="1" stopColor="#FF4FD8"/></linearGradient></defs><path d="M50 2 61 39 98 50 61 61 50 98 39 61 2 50 39 39Z" fill="url(#starGrad)"/><path d="M50 25 57 43 75 50 57 57 50 75 43 57 25 50 43 43Z" fill="white" opacity=".85"/></svg>}
function App(){
 const [tab,setTab]=useState("scan"),[scans,setScans]=useState(()=>{try{return JSON.parse(localStorage.getItem(KEY)||"[]")}catch{return[]}});
 const [photo,setPhoto]=useState(""),[mime,setMime]=useState("image/jpeg"),[result,setResult]=useState(null),[resultTab,setResultTab]=useState("security");
 const [busy,setBusy]=useState(false),[err,setErr]=useState(""),[camera,setCamera]=useState(false),[installEvent,setInstallEvent]=useState(null),[showInstall,setShowInstall]=useState(false),[selected,setSelected]=useState(null);
 const videoRef=useRef(null),streamRef=useRef(null),holdRef=useRef(null),holdStart=useRef(0),[progress,setProgress]=useState(0);
 useEffect(()=>{localStorage.setItem(KEY,JSON.stringify(scans));},[scans]);
 useEffect(()=>{const fn=e=>{e.preventDefault();setInstallEvent(e);setShowInstall(true)};window.addEventListener("beforeinstallprompt",fn);return()=>window.removeEventListener("beforeinstallprompt",fn)},[]);
 useEffect(()=>()=>{if(streamRef.current)streamRef.current.getTracks().forEach(t=>t.stop())},[]);
 async function startCamera(){
  setErr("");try{const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});streamRef.current=s;setCamera(true);setTimeout(()=>{if(videoRef.current)videoRef.current.srcObject=s},50)}catch(e){setErr("Camera unavailable. Allow camera access or upload a photo.")}
 }
 function stopCamera(){streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;setCamera(false)}
 function capture(){const v=videoRef.current;if(!v||!v.videoWidth)return;const c=document.createElement("canvas");c.width=v.videoWidth;c.height=v.videoHeight;c.getContext("2d").drawImage(v,0,0);setPhoto(c.toDataURL("image/jpeg",.88));setMime("image/jpeg");stopCamera()}
 async function loadSample(){setErr("");try{const r=await fetch("https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=1400&auto=format&fit=crop&q=85");if(!r.ok)throw new Error("Sample image unavailable");const blob=await r.blob();loadFile(new File([blob],"sample-porsche.jpg",{type:blob.type||"image/jpeg"}));}catch(e){setErr("Could not load the sample photo. Upload a vehicle image instead.")}}
 function loadFile(file){if(!file)return;if(!file.type.startsWith("image/")){setErr("Choose an image file.");return}const r=new FileReader();r.onload=()=>{setPhoto(r.result);setMime(file.type)};r.readAsDataURL(file)}
 async function analyze(){
  if(!photo){setErr("Capture or upload a vehicle photo first.");return}
  setBusy(true);setErr("");
  try{
   const [head,data]=photo.split(",");
   const resp=await fetch("/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({imageBase64:data,mimeType:mime})});
   const body=await resp.json();if(!resp.ok)throw new Error(body.error||"Scan failed");
   const clean={...body,model_year:clampInt(body.model_year,1886,2035),condition_percent:clampInt(body.condition_percent,1,100),market_value_usd:clampInt(body.market_value_usd,0,100000000),trade_in_value_usd:clampInt(body.trade_in_value_usd,0,100000000),registration_fee_usd:clampInt(body.registration_fee_usd,0,100000),lights_on:body.lights_on===true};
   const record={...derive(clean),id:crypto.randomUUID(),photo,created_at:new Date().toISOString()};
   setResult(record);setResultTab("security");setScans(old=>[record,...old]);setSelected(record.id);
  }catch(e){setErr(e.message+" Add GEMINI_API_KEY to your server environment and deploy the API endpoint.");}
  finally{setBusy(false);setProgress(0)}
 }
 function clampInt(n,min,max){n=Number(n);return Number.isFinite(n)?Math.min(max,Math.max(min,Math.round(n))):0}
 function holdDown(){if(busy)return;holdStart.current=Date.now();holdRef.current=setInterval(()=>{const p=Math.min(1,(Date.now()-holdStart.current)/1150);setProgress(p);if(p>=1){clearInterval(holdRef.current);analyze()}},30)}
 function holdUp(){clearInterval(holdRef.current);if(progress<1)setProgress(0)}
 function patchResult(field,value){setResult(old=>{if(!old)return old;const next=derive({...old,[field]:value});setScans(a=>a.map(x=>x.id===old.id?next:x));return next})}
 async function install(){if(installEvent){installEvent.prompt();await installEvent.userChoice;setInstallEvent(null);setShowInstall(false)}else setShowInstall(v=>!v)}
 const active=selected?scans.find(x=>x.id===selected):scans[0];
 const total=scans.reduce((s,x)=>s+(Number(x.market_value_usd)||0),0);
 return <main className="app">
  <header className="topbar"><div className="brand"><Star/><span>WA<span className="brand-i">i</span>NK</span><small>VEHICLE INTELLIGENCE</small></div><button className="iconbtn" onClick={()=>setShowInstall(v=>!v)} aria-label="Install">＋</button></header>
  {showInstall&&<div className="install"><div><b>Add WAiNK to Home Screen</b><p>{installEvent?"Install WAiNK for a full-screen app experience.": "On iPhone: tap Share in Safari, then Add to Home Screen."}</p></div><button onClick={install}>{installEvent?"INSTALL":"GOT IT"}</button><button className="x" onClick={()=>setShowInstall(false)}>×</button></div>}
  <nav className="tabs"><button className={tab==="scan"?"active":""} onClick={()=>setTab("scan")}><span>◎</span> SCANNER</button><button className={tab==="garage"?"active":""} onClick={()=>setTab("garage")}><span>▦</span> SPOTTED GARAGE <i>{scans.length}</i></button></nav>
  {tab==="scan"? <section className="scanner">
   <div className="section-kicker"><span>OPTICAL RECOGNITION</span><span className="live"><b/> {camera?"CAMERA LIVE":"LENS STANDBY"}</span></div>
   <div className="viewfinder">
    {camera?<video ref={videoRef} autoPlay playsInline muted/>:photo?<img src={photo} alt="Selected vehicle"/>:<div className="emptyview"><Star/><div>POINT LENS AT VEHICLE</div><small>REAL-WORLD VEHICLES ONLY</small></div>}
    <div className="corners"><i/><i/><i/><i/></div>
    <div className="reticle"><Star/></div>
    <div className="view-label">WAiNK / OPTIC-01 <span>● REC</span></div>
    {camera&&<button className="capture" onClick={capture}>CAPTURE FRAME</button>}
   </div>
   <div className="scan-actions">
    <div className="source-actions"><button onClick={camera?stopCamera:startCamera}>{camera?"STOP CAMERA":"◉ LIVE CAMERA"}</button><label className="upload">↑ UPLOAD<input type="file" accept="image/*" onChange={e=>loadFile(e.target.files?.[0])}/></label><button onClick={loadSample}>SAMPLE CAR</button></div>
    <button className="scan-button" onPointerDown={holdDown} onPointerUp={holdUp} onPointerLeave={holdUp} onContextMenu={e=>e.preventDefault()} disabled={busy||!photo}>
      <span className="ring" style={{"--p":progress}}><Star/></span><b>{busy?"ANALYZING": "HOLD TO SCAN"}</b><small>WAiNK IT</small>
    </button>
    <p className="hint">{busy?"READING VEHICLE SIGNATURE…":"HOLD FOR 1.2 SECONDS TO IDENTIFY"}</p>
   </div>
   {err&&<div className="error">{err}</div>}
   {result&&<ResultCard v={result} tab={resultTab} setTab={setResultTab} patch={patchResult}/>}
  </section>:<section className="garage">
    <div className="garage-head"><div><div className="section-kicker">PERSONAL VEHICLE INDEX</div><h2>SPOTTED GARAGE<span>®</span></h2></div><div className="fleet"><small>TOTAL FLEET VALUE SPOTTED</small><b>{money(total)}</b></div></div>
    {scans.length===0?<div className="emptygarage"><Star/><h3>NO VEHICLES LOGGED</h3><p>Scan a real-world vehicle to add it to your collection.</p><button onClick={()=>setTab("scan")}>OPEN SCANNER ↗</button></div>:<div className="garage-layout">
      <div className="car-grid">{scans.map(s=><button key={s.id} className={"tile "+(selected===s.id?"chosen":"")} onClick={()=>setSelected(s.id)}><img src={s.photo} alt=""/><span className="tile-lock">{s.access_status==="LOCKED"?"▣":"▢"}</span><i className={"dot "+s.tracker_color}/><small>{s.model_year} {s.make}</small></button>)}</div>
      {active&&<div className="garage-detail"><img src={active.photo} alt="Selected vehicle"/><div className="detail-kicker">SELECTED SIGHTING / {new Date(active.created_at).toLocaleString()}</div><h3>{active.model_year} {active.make} {active.model}</h3><p>{active.trim}</p><div className="detail-stats"><span>CONDITION <b>{active.condition_percent}%</b></span><span>TRACKER <b>{active.tracker_status}</b></span><span>ACCESS <b>{active.access_status}</b></span><span>VALUE <b>{money(active.market_value_usd)}</b></span></div><button className="remove" onClick={()=>{setScans(a=>a.filter(x=>x.id!==active.id));setSelected(null);setResult(null)}}>REMOVE FROM GARAGE</button></div>}
    </div>}
    <footer>GENERATED BY <b>WAiNK</b> <span>///</span> LOCAL COLLECTION</footer>
   </section>}
  <div className="bottom-note">WAiNK SYSTEMS <span>V.01.06 / VICE CITY NETWORK</span></div>
 </main>
}
function ResultCard({v,tab,setTab,patch}){
 return <article className="result-card">
  <div className="card-top"><div><div className="section-kicker">VEHICLE IDENTIFIED / {Math.round((v.confidence||0)*100)}% CONFIDENCE</div><h2>{v.model_year||"YEAR?"} {v.make?.toUpperCase()} {v.model?.toUpperCase()}</h2><p>{v.trim||"TRIM UNCONFIRMED"}</p></div><span className="rarity">{v.rarity_tier}</span></div>
  <div className="condition"><div><span>EXTERIOR CONDITION</span><b>{v.condition_percent}%</b></div><div className="bar"><i style={{width:v.condition_percent+"%"}}/></div></div>
  <div className="result-tabs"><button className={tab==="security"?"selected":""} onClick={()=>setTab("security")}>01 / SECURITY + VALUE</button><button className={tab==="specs"?"selected":""} onClick={()=>setTab("specs")}>02 / PERFORMANCE</button></div>
  {tab==="security"?<><div className="status-grid">
    <div className="status"><small>ACCESS STATUS</small><b className={v.access_status==="UNLOCKED"?"green":"red"}>{v.access_status==="UNLOCKED"?"♧":"▣"} {v.access_status}</b></div>
    <div className="status"><small>TRACKER TIER</small><b className={v.tracker_color}>{v.tracker_status}</b></div>
    <div className="status"><small>ALARM STATUS</small><b className={v.alarmed?"red":"neutral"}>{v.alarmed?"⚠ ALARMED":"NO ALARM DETECTED"}</b></div>
    <div className="status"><small>ENTRY</small><b className="neutral">{v.entry_method}</b></div>
   </div>
   <div className="telemetry-title">FINANCIAL TELEMETRY <span>USD / EST.</span></div>
   <div className="money-grid"><div><small>PRIVATE PARTY / RESALE</small><b>{money(v.market_value_usd)}</b></div><div><small>TRADE-IN / INSTANT CASH</small><b>{money(v.trade_in_value_usd)}</b></div><div><small>REGISTRATION / TITLE</small><b>{money(v.registration_fee_usd)}</b></div></div>
   <p className="disclaimer">AI-generated estimates only. Registration varies by state; confirm with your DMV. Model, trim and valuation may require verification.</p>
  </>:<div className="spec-grid">{[["POWERTRAIN",v.engine_powertrain],["HORSEPOWER",v.horsepower?`${v.horsepower} HP`:"Unknown"],["TORQUE",v.torque_lb_ft?`${v.torque_lb_ft} LB-FT`:"Unknown"],["0–60 MPH",v.zero_to_60_seconds?`${v.zero_to_60_seconds} SEC`:"Unknown"],["DRIVETRAIN",v.drivetrain],["BODY STYLE",v.body_style]].map(([k,val])=><div key={k}><small>{k}</small><b>{val||"Unknown"}</b></div>)}</div>}
  <div className="manual"><div className="manual-head">MANUAL OVERRIDE <small>ADJUST IF VISUALLY OBSCURED</small></div>
   <label>LIGHTS STATE <select value={String(v.lights_on)} onChange={e=>patch("lights_on",e.target.value==="true")}><option value="true">LIGHTS ON</option><option value="false">LIGHTS OFF</option></select></label>
   <label>CONDITION <input type="range" min="1" max="100" value={v.condition_percent} onChange={e=>patch("condition_percent",Number(e.target.value))}/><b>{v.condition_percent}%</b></label>
   <label>TRIM <input value={v.trim||""} onChange={e=>patch("trim",e.target.value)}/></label>
  </div>
  <div className="generated">✦ GENERATED BY WAiNK <span>SCAN SAVED TO GARAGE</span></div>
 </article>
}
createRoot(document.getElementById("root")).render(<App/>);