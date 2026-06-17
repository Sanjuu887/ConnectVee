import { useEffect, useRef, useState, useCallback } from "react";
import useHandTracking from "../hooks/useHandTracking";

// ─── HAND SKELETON CONNECTIONS ───
const HAND_CONNECTIONS = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

const SOCIAL_LINKS = [
  {
    label: "Instagram",
    href: "https://instagram.com",
    color: "#E1306C",
    svg: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
      </svg>
    ),
  },
  {
    label: "Email",
    href: "mailto:hello@connectvee.com",
    color: "#4A90D9",
    svg: (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="M22 4l-10 8L2 4" />
      </svg>
    ),
  },
  {
    label: "WhatsApp",
    href: "https://wa.me/",
    color: "#25D366",
    svg: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
      </svg>
    ),
  },
  {
    label: "LinkedIn",
    href: "https://linkedin.com",
    color: "#0077B5",
    svg: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    ),
  },
  {
    label: "Twitter",
    href: "https://twitter.com",
    color: "#1DA1F2",
    svg: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
];

const Hero = ({ signLanguageMode = false, onToggleSignMode }) => {
  const [showLoading, setShowLoading] = useState(true);
  const [phase, setPhase] = useState("typing"); // typing | waiting | detecting | success
  const [typedText, setTypedText] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [helloDetected, setHelloDetected] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [shakeCard, setShakeCard] = useState(false);

  // Refs
  const sectionRef = useRef(null);
  const particleCanvasRef = useRef(null);
  const handCanvasRef = useRef(null);
  const mousePos = useRef({ x: 0.5, y: 0.5 });
  const particlesRef = useRef([]);
  const animFrameRef = useRef(null);
  const waveHistory = useRef([]);
  const helloTimerRef = useRef(null);
  const helloStartRef = useRef(null);
  const hintTimerRef = useRef(null);
  const soundsRef = useRef({});
  const phaseRef = useRef("typing");
  const heroResultsRef = useRef(null);

  const fullText = "Say Hello in Sign Language";
  const successText = "Hello 👋";

  // Keep phaseRef in sync
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // ─── SOUND SYSTEM ───
  useEffect(() => {
    soundsRef.current = {
      success: new Audio("/sounds/chime.mp3"),
    };
  }, []);

  const playSound = (name) => {
    const s = soundsRef.current[name];
    if (!s) return;
    s.currentTime = 0;
    s.volume = 0.4;
    s.play().catch(() => {});
  };

  // ─── TYPING ANIMATION ───
  useEffect(() => {
    if (phase !== "typing") return;
    let i = 0;
    const interval = setInterval(() => {
      i++;
      setTypedText(fullText.slice(0, i));
      if (i >= fullText.length) {
        clearInterval(interval);
        setTimeout(() => setPhase("waiting"), 800);
      }
    }, 60);
    return () => clearInterval(interval);
  }, [phase]);

  // ─── SIGN LANGUAGE MODE TOGGLE ───
  useEffect(() => {
    if (signLanguageMode) {
      // Activate: start typing if not already done, or go straight to detecting
      if (phase === "typing") {
        // Let typing finish, then camera starts in "waiting" handler below
      } else {
        setCameraActive(true);
        if (phase !== "success") setPhase("detecting");
        hintTimerRef.current = setTimeout(() => setShowHint(true), 8000);
      }
    } else {
      // Deactivate camera when sign language mode turns off
      setCameraActive(false);
      setShowHint(false);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    }
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, [signLanguageMode]);

  // ─── ACTIVATE CAMERA AFTER TYPING ───
  useEffect(() => {
    if (phase === "waiting" && signLanguageMode) {
      // Only activate camera when signLanguageMode is on
      setCameraActive(true);
      setPhase("detecting");
      // Show hint after 8 seconds if no detection
      hintTimerRef.current = setTimeout(() => setShowHint(true), 8000);
    }
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, [phase]);

  // ─── BLUEPRINT HAND DRAWING ───
  const drawBlueprintHand = useCallback((landmarks) => {
    const canvas = handCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);

    // Connection lines
    ctx.strokeStyle = "rgba(180,210,255,0.5)";
    ctx.lineWidth = 1.5;
    ctx.shadowBlur = 8;
    ctx.shadowColor = "#9ecbff";

    HAND_CONNECTIONS.forEach(([a, b]) => {
      ctx.beginPath();
      ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
      ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
      ctx.stroke();
    });

    // Joint dots
    ctx.fillStyle = "rgba(200,220,255,0.9)";
    ctx.shadowBlur = 12;
    ctx.shadowColor = "#9ecbff";

    landmarks.forEach((pt) => {
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.shadowBlur = 0;
  }, []);

  // ─── HELLO GESTURE DETECTION ───
  const detectHelloGesture = useCallback(
    (landmarks) => {
      if (helloDetected) return;

      const wrist = landmarks[0];
      const indexTip = landmarks[8];
      const middleTip = landmarks[12];
      const ringTip = landmarks[16];
      const pinkyTip = landmarks[20];
      const thumbTip = landmarks[4];

      // Check fingers extended (tips above their MCP joints)
      const fingersUp = [
        indexTip.y < landmarks[6].y,
        middleTip.y < landmarks[10].y,
        ringTip.y < landmarks[14].y,
        pinkyTip.y < landmarks[18].y,
      ].filter(Boolean).length;

      // Palm openness
      const palmWidth = Math.abs(indexTip.x - pinkyTip.x);
      const palmOpen = palmWidth > 0.12 && fingersUp >= 3;

      // Wave movement tracking
      waveHistory.current.push(wrist.x);
      if (waveHistory.current.length > 18) waveHistory.current.shift();

      const movement =
        waveHistory.current.length > 5
          ? Math.max(...waveHistory.current) - Math.min(...waveHistory.current)
          : 0;

      const waving = movement > 0.06;

      if (palmOpen && waving) {
        if (!helloStartRef.current) {
          helloStartRef.current = Date.now();
        }
        // Hold for 1.5 seconds
        if (Date.now() - helloStartRef.current > 1500) {
          triggerHelloSuccess();
        }
      } else {
        helloStartRef.current = null;
      }
    },
    [helloDetected],
  );

  const triggerHelloSuccess = useCallback(() => {
    setHelloDetected(true);
    setPhase("success");
    setShowHint(false);
    playSound("success");
    waveHistory.current = [];
  }, []);

  // ─── MEDIAPIPE RESULTS HANDLER (ref-pattern) ───
  heroResultsRef.current = (results) => {
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      const landmarks = results.multiHandLandmarks[0];
      drawBlueprintHand(landmarks);
      detectHelloGesture(landmarks);
    } else {
      const canvas = handCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
  };

  const stableHeroCallback = useCallback((results) => {
    heroResultsRef.current?.(results);
  }, []);

  const videoRef = useHandTracking(stableHeroCallback, cameraActive);

  // ─── PARTICLE SYSTEM ───
  const initParticles = useCallback((width, height) => {
    const particles = [];
    const count = 90;
    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.8,
        vy: (Math.random() - 0.5) * 0.8,
        radius: Math.random() * 2.5 + 0.8,
        opacity: Math.random() * 0.5 + 0.15,
        pulseSpeed: Math.random() * 0.02 + 0.005,
        pulseOffset: Math.random() * Math.PI * 2,
        // Random direction change timer
        dirTimer: Math.random() * 200 + 60,
        dirCount: 0,
        // Collision glow (fades out)
        glow: 0,
      });
    }
    particlesRef.current = particles;
  }, []);

  const drawParticles = useCallback((ctx, width, height, time) => {
    const particles = particlesRef.current;
    const mouse = mousePos.current;
    const mouseX = mouse.x * width;
    const mouseY = mouse.y * height;

    ctx.clearRect(0, 0, width, height);

    // ── Update positions with random wandering ──
    particles.forEach((p) => {
      // Random direction changes
      p.dirCount++;
      if (p.dirCount >= p.dirTimer) {
        p.vx += (Math.random() - 0.5) * 0.6;
        p.vy += (Math.random() - 0.5) * 0.6;
        // Clamp speed
        const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        if (speed > 1.2) {
          p.vx = (p.vx / speed) * 1.2;
          p.vy = (p.vy / speed) * 1.2;
        }
        p.dirCount = 0;
        p.dirTimer = Math.random() * 180 + 40;
      }

      // Light friction to keep things smooth
      p.vx *= 0.998;
      p.vy *= 0.998;

      // Mouse repulsion
      const dx = mouseX - p.x;
      const dy = mouseY - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 150 && dist > 0) {
        const force = (1 - dist / 150) * 0.3;
        p.vx -= (dx / dist) * force;
        p.vy -= (dy / dist) * force;
      }

      p.x += p.vx;
      p.y += p.vy;

      // Wrap around edges
      if (p.x < -10) p.x = width + 10;
      if (p.x > width + 10) p.x = -10;
      if (p.y < -10) p.y = height + 10;
      if (p.y > height + 10) p.y = -10;

      // Fade collision glow
      if (p.glow > 0) p.glow *= 0.96;
    });

    // ── Collision detection & bounce ──
    const collisionDist = 25;
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const a = particles[i];
        const b = particles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < collisionDist && dist > 0) {
          // Elastic bounce
          const nx = dx / dist;
          const ny = dy / dist;
          const relVx = a.vx - b.vx;
          const relVy = a.vy - b.vy;
          const dot = relVx * nx + relVy * ny;
          if (dot > 0) {
            a.vx -= dot * nx * 0.5;
            a.vy -= dot * ny * 0.5;
            b.vx += dot * nx * 0.5;
            b.vy += dot * ny * 0.5;
            // Collision glow burst
            a.glow = 1;
            b.glow = 1;
          }
          // Separate overlapping particles
          const overlap = (collisionDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
        }
      }
    }

    // ── Find clusters and form shapes ──
    const clusterDist = 100;
    const visited = new Set();
    const clusters = [];

    for (let i = 0; i < particles.length; i++) {
      if (visited.has(i)) continue;
      const cluster = [i];
      visited.add(i);
      // BFS to find nearby connected particles
      const queue = [i];
      while (queue.length > 0 && cluster.length < 8) {
        const cur = queue.shift();
        for (let j = 0; j < particles.length; j++) {
          if (visited.has(j)) continue;
          const dx = particles[cur].x - particles[j].x;
          const dy = particles[cur].y - particles[j].y;
          if (Math.sqrt(dx * dx + dy * dy) < clusterDist) {
            cluster.push(j);
            visited.add(j);
            queue.push(j);
            if (cluster.length >= 8) break;
          }
        }
      }
      if (cluster.length >= 3) {
        clusters.push(cluster);
      }
    }

    // Draw shapes for clusters
    clusters.forEach((cluster) => {
      const pts = cluster.map((idx) => particles[idx]);
      // Sort points by angle from centroid to form clean polygon
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      pts.sort(
        (a, b) =>
          Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
      );

      // Calculate how tight the cluster is (affects opacity)
      const avgDist =
        pts.reduce(
          (s, p) => s + Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2),
          0,
        ) / pts.length;
      const tightness = Math.max(0, 1 - avgDist / clusterDist);
      const shapeAlpha = tightness * 0.12;

      if (shapeAlpha < 0.01) return;

      // Draw filled shape
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k++) {
        ctx.lineTo(pts[k].x, pts[k].y);
      }
      ctx.closePath();

      // Gradient fill based on cluster size
      const hue = (cluster.length * 30 + time * 0.3) % 60;
      ctx.fillStyle = `hsla(${210 + hue}, 60%, 70%, ${shapeAlpha})`;
      ctx.fill();

      // Shape outline
      ctx.strokeStyle = `hsla(${210 + hue}, 70%, 75%, ${shapeAlpha * 2.5})`;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Glow at centroid
      const gradient = ctx.createRadialGradient(
        cx,
        cy,
        0,
        cx,
        cy,
        avgDist * 0.6,
      );
      gradient.addColorStop(
        0,
        `hsla(${210 + hue}, 60%, 70%, ${shapeAlpha * 0.8})`,
      );
      gradient.addColorStop(1, `hsla(${210 + hue}, 60%, 70%, 0)`);
      ctx.beginPath();
      ctx.arc(cx, cy, avgDist * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();
    });

    // ── Draw connection lines between nearby particles ──
    const connectionDist = 120;
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < connectionDist) {
          const alpha = (1 - dist / connectionDist) * 0.1;
          const midX = (particles[i].x + particles[j].x) / 2;
          const midY = (particles[i].y + particles[j].y) / 2;
          const mouseDist = Math.sqrt(
            (mouseX - midX) ** 2 + (mouseY - midY) ** 2,
          );
          const mouseBoost = mouseDist < 200 ? (1 - mouseDist / 200) * 0.12 : 0;

          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.strokeStyle = `rgba(180, 210, 255, ${alpha + mouseBoost})`;
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
    }

    // ── Draw particles on top ──
    particles.forEach((p) => {
      const pulse = Math.sin(time * p.pulseSpeed + p.pulseOffset) * 0.3 + 0.7;
      const mouseD = Math.sqrt((mouseX - p.x) ** 2 + (mouseY - p.y) ** 2);
      const mouseInfluence = mouseD < 200 ? (1 - mouseD / 200) * 0.3 : 0;
      const alpha = (p.opacity + mouseInfluence + p.glow * 0.3) * pulse;
      const r = p.radius + mouseInfluence * 2 + p.glow * 3;

      // Outer glow (collision burst or proximity)
      if (p.glow > 0.1 || alpha > 0.25) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2);
        const glowAlpha = p.glow > 0.1 ? p.glow * 0.25 : alpha * 0.1;
        ctx.fillStyle =
          p.glow > 0.1
            ? `rgba(100, 200, 255, ${glowAlpha})`
            : `rgba(180, 200, 255, ${glowAlpha})`;
        ctx.fill();
      }

      // Core dot
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      const brightness = p.glow > 0.1 ? 255 : 220;
      ctx.fillStyle = `rgba(${brightness}, ${brightness}, 255, ${alpha})`;
      ctx.fill();
    });
  }, []);

  // ─── PARTICLE ANIMATION LOOP ───
  useEffect(() => {
    const canvas = particleCanvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = window.innerWidth + "px";
      canvas.style.height = window.innerHeight + "px";
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);
      initParticles(window.innerWidth, window.innerHeight);
    };

    resize();
    window.addEventListener("resize", resize);

    let time = 0;
    const animate = () => {
      time++;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);
      drawParticles(ctx, window.innerWidth, window.innerHeight, time);
      animFrameRef.current = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      window.removeEventListener("resize", resize);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [initParticles, drawParticles]);

  // ─── MOUSE TRACKING ───
  useEffect(() => {
    const handleMove = (e) => {
      mousePos.current = {
        x: e.clientX / window.innerWidth,
        y: e.clientY / window.innerHeight,
      };
    };
    window.addEventListener("mousemove", handleMove);
    return () => window.removeEventListener("mousemove", handleMove);
  }, []);

  // ─── SEQUENTIAL ANIMATION STAGES ───
  // 0=hidden, 1=background, 2=navbar(handled by Navbar), 3=text, 4=button, 5=social
  const [animationStage, setAnimationStage] = useState(0);

  useEffect(() => {
    // Match Navbar's 4-second loading screen timing
    const loadingTimer = setTimeout(() => {
      setShowLoading(false);
      // Start sequential animations after loading screen ends
      setTimeout(() => setAnimationStage(1), 100); // Background fades in
      setTimeout(() => setAnimationStage(2), 500); // Navbar (handled separately)
      setTimeout(() => setAnimationStage(3), 900); // Text (ConnectVee + heading + subtitle)
      setTimeout(() => setAnimationStage(4), 1400); // Get Started button
      setTimeout(() => setAnimationStage(5), 1900); // Social icons
    }, 4000); // 4 seconds to match Navbar loading
    return () => clearTimeout(loadingTimer);
  }, []);

  return (
    <section
      ref={sectionRef}
      id="hero"
      className="relative bg-black"
      style={{
        minHeight: "100vh",
      }}
    >
      <div className="relative min-h-screen w-full flex flex-col items-center justify-center overflow-hidden">
        {/* ─── PARTICLE BACKGROUND ─── */}
        <canvas
          ref={particleCanvasRef}
          className="absolute inset-0 z-0 pointer-events-none transition-opacity duration-700"
          style={{ opacity: animationStage >= 1 ? 0.6 : 0 }}
        />

        {/* ─── SUBTLE GLOW CLOUDS ─── */}
        <div
          className="absolute inset-0 z-0 pointer-events-none overflow-hidden transition-opacity duration-700"
          style={{ opacity: animationStage >= 1 ? 1 : 0 }}
        >
          <div
            className="absolute w-[600px] h-[600px] rounded-full"
            style={{
              top: "10%",
              left: "5%",
              background:
                "radial-gradient(circle, rgba(60,80,160,0.06), transparent 70%)",
              filter: "blur(80px)",
              animation: "cloudFloat 20s ease-in-out infinite",
            }}
          />
          <div
            className="absolute w-[500px] h-[500px] rounded-full"
            style={{
              bottom: "10%",
              right: "10%",
              background:
                "radial-gradient(circle, rgba(80,60,160,0.05), transparent 70%)",
              filter: "blur(80px)",
              animation: "cloudFloat 25s ease-in-out infinite reverse",
            }}
          />
          {/* Extra glow — cyan accent top-right */}
          <div
            className="absolute w-[400px] h-[400px] rounded-full"
            style={{
              top: "-5%",
              right: "15%",
              background:
                "radial-gradient(circle, rgba(0,180,255,0.05), transparent 70%)",
              filter: "blur(90px)",
              animation: "cloudFloat 18s ease-in-out 3s infinite",
            }}
          />
          {/* Extra glow — purple accent bottom-left */}
          <div
            className="absolute w-[350px] h-[350px] rounded-full"
            style={{
              bottom: "5%",
              left: "20%",
              background:
                "radial-gradient(circle, rgba(130,80,220,0.05), transparent 70%)",
              filter: "blur(70px)",
              animation: "cloudFloat 22s ease-in-out 5s infinite reverse",
            }}
          />
          {/* Extra glow — warm accent center-right */}
          <div
            className="absolute w-[300px] h-[300px] rounded-full"
            style={{
              top: "40%",
              right: "5%",
              background:
                "radial-gradient(circle, rgba(100,60,200,0.04), transparent 70%)",
              filter: "blur(60px)",
              animation: "cloudFloat 28s ease-in-out 2s infinite",
            }}
          />
        </div>

        {/* ─── FLOATING RINGS ─── */}
        <div
          className="absolute inset-0 z-0 pointer-events-none overflow-hidden transition-opacity duration-700"
          style={{ opacity: animationStage >= 1 ? 1 : 0 }}
        >
          <div
            className="absolute rounded-full"
            style={{
              width: "300px",
              height: "300px",
              top: "15%",
              right: "8%",
              border: "1px solid rgba(100,160,255,0.06)",
              animation: "ringPulse 8s ease-in-out infinite",
            }}
          />
          <div
            className="absolute rounded-full"
            style={{
              width: "200px",
              height: "200px",
              bottom: "20%",
              left: "12%",
              border: "1px solid rgba(140,100,255,0.05)",
              animation: "ringPulse 10s ease-in-out 2s infinite",
            }}
          />
          <div
            className="absolute rounded-full"
            style={{
              width: "150px",
              height: "150px",
              top: "60%",
              right: "25%",
              border: "1px solid rgba(80,140,255,0.04)",
              animation: "ringPulse 12s ease-in-out 4s infinite",
            }}
          />
        </div>

        {/* ─── SUBTLE GRID OVERLAY ─── */}
        <div
          className="absolute inset-0 z-0 pointer-events-none transition-opacity duration-700"
          style={{
            opacity: animationStage >= 1 ? 1 : 0,
            backgroundImage:
              "linear-gradient(rgba(100,140,255,0.015) 1px, transparent 1px), linear-gradient(90deg, rgba(100,140,255,0.015) 1px, transparent 1px)",
            backgroundSize: "80px 80px",
            maskImage:
              "radial-gradient(ellipse 60% 50% at 50% 50%, black 20%, transparent 70%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 60% 50% at 50% 50%, black 20%, transparent 70%)",
          }}
        />

        {/* ─── LIGHT STREAKS ─── */}
        <div
          className="absolute inset-0 z-0 pointer-events-none overflow-hidden transition-opacity duration-700"
          style={{ opacity: animationStage >= 1 ? 1 : 0 }}
        >
          <div
            className="absolute"
            style={{
              width: "1px",
              height: "120%",
              top: "-10%",
              left: "20%",
              background:
                "linear-gradient(180deg, transparent, rgba(100,160,255,0.04) 30%, rgba(100,160,255,0.04) 70%, transparent)",
              transform: "rotate(15deg)",
              animation: "streakGlow 6s ease-in-out infinite",
            }}
          />
          <div
            className="absolute"
            style={{
              width: "1px",
              height: "120%",
              top: "-10%",
              right: "30%",
              background:
                "linear-gradient(180deg, transparent, rgba(130,100,255,0.03) 30%, rgba(130,100,255,0.03) 70%, transparent)",
              transform: "rotate(-10deg)",
              animation: "streakGlow 8s ease-in-out 3s infinite",
            }}
          />
          <div
            className="absolute"
            style={{
              width: "1px",
              height: "120%",
              top: "-10%",
              left: "55%",
              background:
                "linear-gradient(180deg, transparent, rgba(80,140,255,0.03) 30%, rgba(80,140,255,0.03) 70%, transparent)",
              transform: "rotate(8deg)",
              animation: "streakGlow 10s ease-in-out 1s infinite",
            }}
          />
        </div>
        {/* ═══════════════════════════════════════════ */}
        {/* ─── LANDING VIEW (default, no camera) ──── */}
        {/* ═══════════════════════════════════════════ */}
        <div
          className="relative z-10 flex flex-col items-center text-center transition-all duration-700"
          style={{
            opacity: signLanguageMode ? 0 : 1,
            transform: signLanguageMode
              ? "translateY(-30px) scale(0.96)"
              : "translateY(0) scale(1)",
            pointerEvents: signLanguageMode ? "none" : "auto",
            position: signLanguageMode ? "absolute" : "relative",
          }}
        >
          {/* Text Section - Stage 3 */}
          <div
            className="transition-all duration-700 ease-out"
            style={{
              opacity: animationStage >= 3 ? 1 : 0,
              transform:
                animationStage >= 3 ? "translateY(0)" : "translateY(20px)",
            }}
          >
            {/* ConnectVee Name — small, light, spaced */}
            <p
              className="text-sm md:text-base font-light text-white/60 tracking-[0.35em] uppercase mb-6"
              style={{ fontFamily: '"Inter", sans-serif' }}
            >
              CONNECTVEE
            </p>

            {/* Main heading — soft futuristic silver gradient with premium glow */}
            <h1
              className="text-4xl md:text-6xl lg:text-8xl text-center leading-[0.95] mb-6 max-w-5xl"
              style={{
                fontFamily: '"Inter", "Helvetica Neue", sans-serif',
                fontWeight: 700,
                letterSpacing: "-0.02em",
                background: "linear-gradient(180deg, #F5F7FA 0%, #C9D1D9 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
                filter:
                  "drop-shadow(0 4px 25px rgba(0, 0, 0, 0.4)) drop-shadow(0 0 80px rgba(150, 180, 220, 0.15))",
              }}
            >
              CONVERSATIONS BEYOND WORDS
            </h1>

            {/* Subtitle — small elegant */}
            <p
              className="text-white/50 text-base md:text-lg font-light tracking-wide mb-10 mx-auto whitespace-nowrap"
              style={{ fontFamily: '"Inter", sans-serif' }}
            >
              A NEW WAY TO SPEAK, LISTEN, AND UNDERSTAND THROUGH MOVEMENT
            </p>
          </div>

          {/* Buttons Row - Stage 4 */}
          <div
            className="flex items-center gap-4 transition-all duration-700 ease-out"
            style={{
              opacity: animationStage >= 4 ? 1 : 0,
              transform:
                animationStage >= 4 ? "translateY(0)" : "translateY(20px)",
            }}
          >
            <button
              onClick={() => {
                window.location.href = "/signin";
              }}
              className="group relative px-8 py-3.5 rounded-2xl text-white font-semibold text-base md:text-lg transition-all duration-300 hover:scale-105"
              style={{
                background: "#000000",
                boxShadow:
                  "0 4px 25px rgba(0,0,0,0.3), 0 0 60px rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.15)",
                fontFamily: '"Inter", sans-serif',
              }}
            >
              <span className="relative z-10">Get Started</span>
              <div
                className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                style={{
                  background: "rgba(255,255,255,0.1)",
                }}
              />
            </button>
          </div>

          {/* Social / Share Links - Stage 5 */}
          <div
            className="flex items-center gap-4 mt-8 transition-all duration-700 ease-out"
            style={{
              opacity: animationStage >= 5 ? 1 : 0,
              transform:
                animationStage >= 5 ? "translateY(0)" : "translateY(20px)",
            }}
          >
            {SOCIAL_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                title={link.label}
                className="group w-11 h-11 rounded-full flex items-center justify-center transition-all duration-300 hover:scale-110"
                style={{
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.1)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = `${link.color}25`;
                  e.currentTarget.style.borderColor = `${link.color}50`;
                  e.currentTarget.style.boxShadow = `0 0 20px ${link.color}20`;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "rgba(255,255,255,0.06)";
                  e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)";
                  e.currentTarget.style.boxShadow = "none";
                }}
              >
                <span className="text-white/70 group-hover:text-white transition-colors">
                  {link.svg}
                </span>
              </a>
            ))}
          </div>
        </div>

        {/* ═══════════════════════════════════════════ */}
        {/* ─── SIGN LANGUAGE VIEW (camera active) ─── */}
        {/* ═══════════════════════════════════════════ */}
        <div
          className="relative z-10 flex flex-col items-center transition-all duration-700"
          style={{
            opacity: signLanguageMode ? 1 : 0,
            transform: signLanguageMode
              ? "translateY(0) scale(1)"
              : "translateY(30px) scale(0.96)",
            pointerEvents: signLanguageMode ? "auto" : "none",
            position: signLanguageMode ? "relative" : "absolute",
          }}
        >
          {/* ─── TAGLINE ─── */}
          <h1
            className="text-white text-center leading-[1.1] mb-6 whitespace-nowrap w-full"
            style={{
              fontFamily: '"Inter", "DM Sans", -apple-system, sans-serif',
              fontWeight: 400,
              letterSpacing: "-0.02em",
              fontSize: "clamp(1.5rem, 5vw, 4.5rem)",
            }}
          >
            PARTICIPATION DOESN&apos;T HAVE LIMITS
          </h1>

          {/* ─── GLASS CARD (CENTER) ─── */}
          <div
            className={`relative w-[95vw] max-w-[950px] rounded-3xl overflow-hidden transition-all duration-500 mt-8 ${
              shakeCard ? "animate-shake" : ""
            }`}
            style={{
              background: "rgba(255, 255, 255, 0.04)",
              backdropFilter: "blur(40px) saturate(140%)",
              WebkitBackdropFilter: "blur(40px) saturate(140%)",
              border: `1px solid ${
                phase === "success"
                  ? "rgba(100, 180, 255, 0.3)"
                  : "rgba(255, 255, 255, 0.1)"
              }`,
              boxShadow:
                phase === "success"
                  ? "0 0 60px rgba(100,160,255,0.15), 0 20px 60px rgba(0,0,0,0.4)"
                  : "0 20px 60px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.1)",
              transition: "border 0.8s, box-shadow 0.8s",
            }}
          >
            {/* Top glass reflection */}
            <div
              className="absolute top-0 left-0 right-0 h-px"
              style={{
                background:
                  "linear-gradient(90deg, transparent, rgba(255,255,255,0.3) 50%, transparent)",
              }}
            />

            {/* ─── TYPING TEXT (TOP) ─── */}
            <div className="px-8 pt-8 pb-4">
              <div
                className="font-mono text-lg md:text-xl text-white/80 flex items-center"
                style={{
                  fontFamily: '"JetBrains Mono", "Fira Code", monospace',
                }}
              >
                <span className="text-white/40 mr-2">&gt;</span>
                <span>{phase === "success" ? successText : typedText}</span>
                {phase !== "success" && (
                  <span
                    className="inline-block w-[2px] h-5 bg-white/80 ml-1"
                    style={{ animation: "blink 1s step-end infinite" }}
                  />
                )}
              </div>
            </div>

            {/* ─── HAND DETECTION AREA ─── */}
            <div className="px-8 pb-6">
              <div
                className="relative w-full rounded-2xl overflow-hidden"
                style={{
                  aspectRatio: "3/1",
                  background: "rgba(0,0,0,0.4)",
                  border: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                {/* Blueprint hand canvas */}
                <canvas
                  ref={handCanvasRef}
                  width={640}
                  height={480}
                  className="absolute inset-0 w-full h-full"
                  style={{ transform: "scaleX(-1)" }}
                />

                {/* Scanning grid overlay */}
                {phase === "detecting" && !helloDetected && (
                  <div className="absolute inset-0 pointer-events-none overflow-hidden">
                    <div
                      className="absolute inset-0"
                      style={{
                        backgroundImage:
                          "linear-gradient(rgba(100,160,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(100,160,255,0.03) 1px, transparent 1px)",
                        backgroundSize: "40px 40px",
                      }}
                    />
                    {/* Scanning line */}
                    <div
                      className="absolute left-0 right-0 h-[2px]"
                      style={{
                        background:
                          "linear-gradient(90deg, transparent, rgba(100,180,255,0.3), transparent)",
                        animation: "scanLine 3s ease-in-out infinite",
                      }}
                    />
                  </div>
                )}

                {/* Center prompt when waiting for hand */}
                {phase === "detecting" && !helloDetected && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <svg
                      width="80"
                      height="80"
                      viewBox="0 0 80 80"
                      className="mb-4 opacity-30"
                      style={{ animation: "waveHand 2s ease-in-out infinite" }}
                    >
                      <path
                        d="M40 65c-10-5-20-15-20-28 0-8 4-13 9-13s6 4 6 4V16c0-3 3-5 5-5s5 3 5 5v8c0-3 3-4 4-4s4 2 4 4v5c0-3 3-4 4-4s4 2 4 4v22c0 10-8 15-21 13z"
                        fill="none"
                        stroke="rgba(200,220,255,0.6)"
                        strokeWidth="1.5"
                      />
                    </svg>
                    <p
                      className="text-white/30 text-sm tracking-widest uppercase"
                      style={{ fontFamily: '"Inter", sans-serif' }}
                    >
                      Wave your open palm
                    </p>
                  </div>
                )}

                {/* Success state */}
                {phase === "success" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <div
                      className="text-6xl mb-4"
                      style={{
                        animation:
                          "successPop 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
                      }}
                    >
                      👋
                    </div>
                  </div>
                )}
              </div>

              {/* ─── HINT ─── */}
              {showHint && phase === "detecting" && !helloDetected && (
                <div
                  className="mt-4 flex items-center gap-3 px-4 py-3 rounded-xl"
                  style={{
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(255,255,255,0.06)",
                    animation: "fadeInUp 0.5s ease-out",
                  }}
                >
                  <svg
                    width="32"
                    height="32"
                    viewBox="0 0 60 60"
                    style={{
                      animation: "waveHand 1.5s ease-in-out infinite",
                      flexShrink: 0,
                    }}
                  >
                    <path
                      d="M30 50c-8-4-15-12-15-22 0-6 3-10 7-10s5 3 5 3V12c0-2 2-4 4-4s4 2 4 4v6c0-2 2-3 3-3s3 1 3 3v4c0-2 2-3 3-3s3 1 3 3v18c0 8-6 12-17 10z"
                      fill="none"
                      stroke="rgba(200,220,255,0.6)"
                      strokeWidth="1.5"
                    />
                  </svg>
                  <p
                    className="text-white/50 text-sm"
                    style={{ fontFamily: '"Inter", sans-serif' }}
                  >
                    Try waving your open palm like this 👋 — keep your hand
                    visible to the camera
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ─── CSS ANIMATIONS ─── */}
      <style>{`
        @keyframes blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
        @keyframes scanLine {
          0% { top: 0%; }
          50% { top: 100%; }
          100% { top: 0%; }
        }
        @keyframes waveHand {
          0%, 100% { transform: rotate(-10deg); }
          25% { transform: rotate(15deg); }
          50% { transform: rotate(-10deg); }
          75% { transform: rotate(15deg); }
        }
        @keyframes cloudFloat {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33% { transform: translate(30px, -20px) scale(1.05); }
          66% { transform: translate(-20px, 15px) scale(0.95); }
        }
        @keyframes ringPulse {
          0%, 100% { transform: scale(1); opacity: 0.4; }
          50% { transform: scale(1.15); opacity: 1; }
        }
        @keyframes streakGlow {
          0%, 100% { opacity: 0.3; }
          50% { opacity: 1; }
        }
        @keyframes successPop {
          0% { transform: scale(0); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes fadeInUp {
          0% { transform: translateY(20px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(-4px); }
          20%, 40%, 60%, 80% { transform: translateX(4px); }
        }
        @keyframes bounce {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(8px); }
        }
        .animate-shake {
          animation: shake 0.5s ease-in-out;
        }
      `}</style>
    </section>
  );
};

export default Hero;
