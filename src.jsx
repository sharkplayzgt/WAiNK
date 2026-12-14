
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const STORAGE_KEY = "vyro-sightings-v1";

function trackerFor(year) {
  const y = Number(year);
  if (y >= 2020) return "ADVANCED";
  if (y >= 2015) return "STANDARD";
  return "NONE";
}

function alarmFor(year) {
  return Number(year) >= 2005 ? "ALARM" : "NO ALARM";
}

function cash(value) {
  if (value === null || value === undefined || value === "") return "—";
  return Number(value).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  });
}

function Spark() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 2 L59 39 L98 50 L59 61 L50 98 L41 61 L2 50 L41 39 Z" />
      <path d="M50 25 L54 46 L75 50 L54 54 L50 75 L46 54 L25 50 L46 46 Z" />
    </svg>
  );
}

function App() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const intervalRef = useRef(null);
  const busyRef = useRef(false);
  const fileRef = useRef(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [status, setStatus] = useState("STARTING CAMERA");
  const [vehicle, setVehicle] = useState(null);
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch {
      return [];
    }
  });
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
  }, [history]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    setError("");
    setStatus("STARTING CAMERA");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is not supported in this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        }
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setCameraReady(true);
      setStatus("SEARCHING FOR VEHICLE");
    } catch (err) {
      setError(err.message || "Camera permission is required.");
      setStatus("CAMERA UNAVAILABLE");
    }
  }, []);

  useEffect(() => {
    startCamera();

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, [startCamera]);

  const captureFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      throw new Error("Camera is not ready yet.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    return canvas.toDataURL("image/jpeg", 0.85);
  }, []);

  const analyze = useCallback(async (dataUrl) => {
    if (busyRef.current) return;

    busyRef.current = true;
    setScanning(true);
    setError("");
    setStatus("ANALYZING VEHICLE");

    try {
      const [header, imageBase64] = dataUrl.split(",");
      const mimeType = header.match(/data:(.*?);base64/)?.[1] || "image/jpeg";

      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64, mimeType })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Vehicle scan failed.");
      }

      if (!data.vehicle_found) {
        setStatus("NO VEHICLE DETECTED");
        setError("Center a vehicle inside the target and scan again.");
        return;
      }

      const year = Number(data.model_year);

      const item = {
        ...data,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        scanned_at: new Date().toISOString(),
        access_status: data.lights_on === true ? "UNLOCKED" : "LOCKED",
        tracker_status: trackerFor(year),
        alarm_status: alarmFor(year),
        photo: dataUrl
      };

      setVehicle(item);
      setHistory(previous => [item, ...previous].slice(0, 30));
      setStatus("VEHICLE IDENTIFIED");
    } catch (err) {
      setError(err.message || "Something went wrong.");
      setStatus("SCAN ERROR");
    } finally {
      busyRef.current = false;
      setScanning(false);
    }
  }, []);

  const scanNow = useCallback(() => {
    if (!cameraReady) {
      setError("Start the camera first.");
      return;
    }

    try {
      analyze(captureFrame());
    } catch (err) {
      setError(err.message);
    }
  }, [cameraReady, captureFrame, analyze]);

  useEffect(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    if (cameraReady && !vehicle) {
      intervalRef.current = setInterval(() => {
        if (!busyRef.current) scanNow();
      }, 2600);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [cameraReady, vehicle, scanNow]);

  const uploadPhoto = useCallback(async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please choose an image.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => analyze(reader.result);
    reader.onerror = () => setError("Could not read that photo.");
    reader.readAsDataURL(file);

    event.target.value = "";
  }, [analyze]);

  const resumeScanner = () => {
    setVehicle(null);
    setError("");
    setStatus("SEARCHING FOR VEHICLE");
  };

  const openSighting = item => {
    setVehicle(item);
    setStatus("VEHICLE IDENTIFIED");
  };

  const clearHistory = () => {
    if (window.confirm("Delete all saved sightings?")) {
      setHistory([]);
      setVehicle(null);
    }
  };

  return (
    <main className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark"><Spark /></span>
          <div>
            <strong>VYRO</strong>
            <small>VEHICLE INTELLIGENCE</small>
          </div>
        </div>
        <div className="connection">
          <span className="live-dot" />
          SYSTEM ONLINE
        </div>
      </header>

      <section className="scanner">
        <div className="camera">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={cameraReady ? "video visible" : "video"}
          />

          {!cameraReady && (
            <div className="camera-placeholder">
              <Spark />
              <p>VYRO OPTIC</p>
              <button onClick={startCamera}>ENABLE CAMERA</button>
            </div>
          )}

          {!vehicle && cameraReady && (
            <div className="target-overlay">
              <div className="target-corners">
                <i /><i /><i /><i />
              </div>
              <div className="target-spark"><Spark /></div>
              <div className="target-label">CENTER VEHICLE</div>
            </div>
          )}

          <div className="camera-status">
            <span className={scanning ? "live-dot scanning" : "live-dot"} />
            {status}
          </div>

          <div className="camera-bottom">
            <span>VYRO OPTIC</span>
            <span>{cameraReady ? "REAR CAMERA" : "CAMERA OFFLINE"}</span>
          </div>
        </div>

        <div className="scanner-instructions">
          <div>
            <span className="eyebrow">OPTICAL RECOGNITION</span>
            <h1>{vehicle ? "SCAN COMPLETE" : "SEARCHING FOR VEHICLE"}</h1>
            <p>
              {vehicle
                ? "Vehicle information has been added to your database."
                : "CENTER A VEHICLE INSIDE THE TARGET"}
            </p>
          </div>

          <div className="scan-actions">
            {!vehicle ? (
              <>
                <button
                  className="primary-button"
                  onClick={scanNow}
                  disabled={!cameraReady || scanning}
                >
                  {scanning ? "SCANNING..." : "SCAN NOW"}
                </button>
                <button
                  className="secondary-button"
                  onClick={() => fileRef.current?.click()}
                >
                  PHOTO
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={uploadPhoto}
                />
              </>
            ) : (
              <button className="primary-button" onClick={resumeScanner}>
                SCAN ANOTHER
              </button>
            )}
          </div>
        </div>

        {error && <div className="error-message">{error}</div>}
      </section>

      {vehicle && (
        <section className="results">
          <div className="section-heading">
            <div>
              <span className="eyebrow">IDENTIFICATION REPORT</span>
              <h2>VEHICLE PROFILE</h2>
            </div>
            <span className="report-tag">VYRO REPORT</span>
          </div>

          <div className="vehicle-hero">
            {vehicle.photo && <img src={vehicle.photo} alt="Scanned vehicle" />}
            <div className="vehicle-name">
              <span>{vehicle.model_year || "YEAR UNKNOWN"}</span>
              <h2>{vehicle.make || "Unknown Make"}</h2>
              <h3>{vehicle.model || "Unknown Model"}</h3>
              <p>{vehicle.trim || "Trim unavailable"} · {vehicle.body_style || "Body style unavailable"}</p>
            </div>
          </div>

          <div className="status-grid">
            <Status label="ACCESS STATUS" value={vehicle.access_status} />
            <Status label="TRACKER STATUS" value={vehicle.tracker_status} />
            <Status label="ALARM STATUS" value={vehicle.alarm_status} />
            <Status label="CONDITION" value={`${vehicle.condition_percent ?? "—"}%`} />
          </div>

          <div className="data-grid">
            <Data label="RARITY" value={vehicle.rarity_tier || "—"} />
            <Data label="MARKET VALUE" value={cash(vehicle.market_value_usd)} />
            <Data label="TRADE-IN VALUE" value={cash(vehicle.trade_in_value_usd)} />
            <Data label="ENGINE / POWERTRAIN" value={vehicle.engine_powertrain || "—"} />
            <Data label="HORSEPOWER" value={vehicle.horsepower ? `${vehicle.horsepower} HP` : "—"} />
            <Data label="TORQUE" value={vehicle.torque_lb_ft ? `${vehicle.torque_lb_ft} LB-FT` : "—"} />
            <Data label="0–60 MPH" value={vehicle.zero_to_60_seconds ? `${vehicle.zero_to_60_seconds}s` : "—"} />
            <Data label="DRIVETRAIN" value={vehicle.drivetrain || "—"} />
          </div>

          <p className="report-footnote">
            SCAN ID: {vehicle.id}
          </p>
        </section>
      )}

      <section className="database">
        <div className="section-heading">
          <div>
            <span className="eyebrow">LOCAL SCAN ARCHIVE</span>
            <h2>VYRO DATABASE</h2>
          </div>
          <span className="count">{history.length} SAVED</span>
        </div>

        {history.length === 0 ? (
          <div className="empty-state">
            <Spark />
            <p>NO VEHICLE SIGHTINGS YET</p>
            <small>Scanned vehicles will appear here.</small>
          </div>
        ) : (
          <div className="sightings-list">
            {history.map(item => (
              <button
                className="sighting"
                key={item.id}
                onClick={() => openSighting(item)}
              >
                {item.photo && <img src={item.photo} alt="" />}
                <span className="sighting-info">
                  <strong>{item.model_year} {item.make} {item.model}</strong>
                  <small>{item.trim || "Unknown trim"}</small>
                  <small>{new Date(item.scanned_at).toLocaleString()}</small>
                </span>
                <span className="sighting-arrow">↗</span>
              </button>
            ))}
          </div>
        )}

        {history.length > 0 && (
          <button className="clear-button" onClick={clearHistory}>
            CLEAR DATABASE
          </button>
        )}
      </section>

      <footer>
        <span>VYRO SYSTEMS</span>
        <span>V.03</span>
        <span>VYRO AI LINK</span>
      </footer>
    </main>
  );
}

function Status({ label, value }) {
  return (
    <div className="status-card">
      <span>{label}</span>
      <strong>{value || "—"}</strong>
    </div>
  );
}

function Data({ label, value }) {
  return (
    <div className="data-card">
      <span>{label}</span>
      <strong>{value || "—"}</strong>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
