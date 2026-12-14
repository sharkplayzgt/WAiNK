import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const STORAGE_KEY = "waink-sightings-v2";
const trackerFor = year => Number(year) >= 2020 ? "ADVANCED" : Number(year) >= 2015 ? "STANDARD" : "NONE";
const cash = n => "$" + Number(n || 0).toLocaleString("en-US");

function Spark() {
  return <svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 2 62 38 98 50 62 62 50 98 38 62 2 50 38 38Z" fill="currentColor"/><path d="M50 25 58 43 75 50 58 57 50 75 43 57 25 50 43 43Z" fill="#fff"/></svg>;
}

function App() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const loopRef = useRef(null);
  const busyRef = useRef(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [status, setStatus] = useState("INITIALIZING OPTIC");
  const [scanning, setScanning] = useState(false);
  const [flash, setFlash] = useState(false);
  const [vehicle, setVehicle] = useState(null);
  const [garage, setGarage] = useState(false);
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); } catch { return []; }
  });

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(0, 30))); }, [history]);
  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, []);

  const stopCamera = () => {
    if (loopRef.current) clearInterval(loopRef.current);
    loopRef.current = null;
    if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  };

  async function startCamera() {
    setCameraError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera is unavailable. Open WAiNK in Safari or Chrome over HTTPS.");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCameraReady(true);
      setStatus("OPTIC ONLINE");
      loopRef.current = setInterval(() => scanFrame(), 2600);
    } catch (err) {
      setCameraError(err.message || "Camera permission was not granted.");
      setStatus("CAMERA ACCESS REQUIRED");
    }
  }

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.78);
  };

  const analyze = async dataUrl => {
    if (busyRef.current) return;
    busyRef.current = true;
    setScanning(true);
    setStatus("READING VEHICLE");
    setFlash(true);
    window.setTimeout(() => setFlash(false), 130);
    try {
      const [meta, imageBase64] = dataUrl.split(",");
      const mimeType = meta.match(/data:(.*?);/)?.[1] || "image/jpeg";
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64, mimeType })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to identify vehicle.");
      const year = Number(data.model_year) || 0;
      const item = {
        ...data,
        access_status: data.lights_on === true ? "UNLOCKED" : "LOCKED",
        tracker_status: trackerFor(year),
        photo: dataUrl,
        scanned_at: new Date().toISOString(),
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`
      };
      setVehicle(item);
      setHistory(old => [item, ...old.filter(x => x.id !== item.id)].slice(0, 30));
      setStatus("IDENTIFICATION COMPLETE");
    } catch (err) {
      setStatus("SEARCHING FOR VEHICLE");
      setCameraError(err.message);
      window.setTimeout(() => setCameraError(""), 4500);
    } finally {
      busyRef.current = false;
      setScanning(false);
    }
  };

  const scanFrame = useCallback(() => {
    if (!vehicle && cameraReady && !busyRef.current) {
      const frame = captureFrame();
      if (frame) analyze(frame);
    }
  }, [cameraReady, vehicle]);

  useEffect(() => {
    if (cameraReady && !vehicle && !loopRef.current) loopRef.current = setInterval(scanFrame, 2600);
    if (vehicle && loopRef.current) { clearInterval(loopRef.current); loopRef.current = null; }
    return () => {};
  }, [cameraReady, vehicle, scanFrame]);

  function resumeScanner() {
    setVehicle(null);
    setStatus("SEARCHING FOR VEHICLE");
    if (cameraReady && !loopRef.current) loopRef.current = setInterval(scanFrame, 2600);
  }

  async function uploadPhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => analyze(String(reader.result));
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  return <main className="shell">
    <section className="camera-stage">
      <video ref={videoRef} autoPlay muted playsInline className={cameraReady ? "live-video" : "live-video hidden"}/>
      {!cameraReady && <div className="standby"><div className="horizon"/><Spark/><span>WAiNK OPTIC</span><small>AWAITING VISUAL FEED</small></div>}
      <div className="camera-vignette"/>
      <header className="topbar">
        <div className="wordmark"><Spark/><strong>WAiNK</strong><span>OPTIC</span></div>
        <button className="garage-link" onClick={() => setGarage(true)}>SIGHTINGS <b>{history.length}</b></button>
      </header>
      <div className="telemetry left"><span>OPTIC FEED <b>01</b></span><span>VISUAL MODE</span><span>AI LINK <i>●</i></span></div>
      <div className="telemetry right"><span>SCAN WINDOW <b>2.6s</b></span><span>RECOGNITION AUTO</span><span>V.02</span></div>
      <div className={`reticle ${scanning ? "is-scanning" : ""}`}>
        <i className="corner tl"/><i className="corner tr"/><i className="corner bl"/><i className="corner br"/>
        <div className="reticle-spark"><Spark/></div>
        <span>PLACE VEHICLE HERE</span>
        <div className="reticle-line"/>
      </div>
      <div className="bottom-panel">
        <div className="status"><i className={scanning ? "dot active" : "dot"}/>{status}</div>
        <div className="hint">{cameraReady ? "CENTER A VEHICLE INSIDE THE TARGET" : "ALLOW CAMERA ACCESS TO BEGIN"}</div>
        <div className="bottom-actions">
          {!cameraReady ? <button className="primary" onClick={startCamera}>ENABLE CAMERA <span>↗</span></button> :
            <button className="primary" onClick={() => { const frame = captureFrame(); if (frame) analyze(frame); }}>SCAN NOW <span>↗</span></button>}
          <label className="upload">PHOTO<input type="file" accept="image/*" onChange={uploadPhoto}/></label>
        </div>
      </div>
      {flash && <div className="scan-flash"/>}
      {cameraError && <div className="toast">{cameraError}<button onClick={() => setCameraError("")}>×</button></div>}
    </section>

    {vehicle && <section className="vehicle-card">
      <div className="result-top"><div><small>VEHICLE IDENTIFIED</small><h1>{vehicle.model_year} {vehicle.make} {vehicle.model}</h1><p>{vehicle.trim || "TRIM UNKNOWN"} <span>·</span> {vehicle.body_style || "VEHICLE"}</p></div><button className="close" onClick={resumeScanner}>×</button></div>
      <div className="result-content">
        <img className="vehicle-thumb" src={vehicle.photo} alt="Scanned vehicle"/>
        <div className="quick-stats">
          <div><small>ACCESS</small><b className={vehicle.access_status === "UNLOCKED" ? "cyan" : "pink"}>{vehicle.access_status}</b><em>LIGHTS {vehicle.lights_on ? "ON" : "OFF"}</em></div>
          <div><small>TRACKER</small><b>{vehicle.tracker_status}</b><em>{Number(vehicle.model_year) >= 2020 ? "ADVANCED" : Number(vehicle.model_year) >= 2015 ? "STANDARD" : "NONE"}</em></div>
          <div><small>CONDITION</small><b>{vehicle.condition_percent ?? "—"}%</b><em>EXTERIOR</em></div>
          <div><small>RARITY</small><b>{vehicle.rarity_tier || "—"}</b><em>CLASS</em></div>
        </div>
      </div>
      <div className="valuation"><div><small>MARKET VALUE</small><b>{cash(vehicle.market_value_usd)}</b></div><div><small>TRADE VALUE</small><b>{cash(vehicle.trade_in_value_usd)}</b></div></div>
      <div className="specs">
        {[["POWERTRAIN", vehicle.engine_powertrain], ["HORSEPOWER", vehicle.horsepower ? `${vehicle.horsepower} HP` : "—"], ["TORQUE", vehicle.torque_lb_ft ? `${vehicle.torque_lb_ft} LB-FT` : "—"], ["0–60 MPH", vehicle.zero_to_60_seconds ? `${vehicle.zero_to_60_seconds}s` : "—"], ["DRIVETRAIN", vehicle.drivetrain], ["ALARM", vehicle.alarmed ? "ARMED" : "CLEAR"]].map(([label, value]) => <div key={label}><small>{label}</small><b>{value || "—"}</b></div>)}
      </div>
      <button className="again" onClick={resumeScanner}>RETURN TO OPTIC <span>↗</span></button>
    </section>}

    {garage && <div className="modal-backdrop" onClick={() => setGarage(false)}><section className="garage" onClick={e => e.stopPropagation()}>
      <header><div><small>WAiNK DATABASE</small><h2>SIGHTINGS</h2></div><button onClick={() => setGarage(false)}>×</button></header>
      {history.length ? history.map(item => <button className="sighting" key={item.id} onClick={() => { setVehicle(item); setGarage(false); }}>
        <img src={item.photo} alt=""/><span><b>{item.model_year} {item.make} {item.model}</b><small>{item.access_status} / {item.tracker_status}</small></span><i>↗</i>
      </button>) : <p className="empty">NO VEHICLES LOGGED</p>}
      <button className="clear-history" onClick={() => setHistory([])}>CLEAR SIGHTINGS</button>
    </section></div>}
  </main>;
}

createRoot(document.getElementById("root")).render(<App/>);
