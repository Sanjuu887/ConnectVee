import React, { useEffect, useRef, useCallback } from "react";
import Logo from "../../logo/Frame 3.svg";

const FuturisticBackground = () => {
  const particleCanvasRef = useRef(null);
  const particlesRef = useRef([]);
  const animFrameRef = useRef(null);
  const mousePos = useRef({ x: 0.5, y: 0.5 });

  // ─── PARTICLE SYSTEM ───
  const initParticles = useCallback((width, height) => {
    const particles = [];
    const count = 60; // Slightly fewer for the half-screen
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
        dirTimer: Math.random() * 200 + 60,
        dirCount: 0,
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
      p.dirCount++;
      if (p.dirCount >= p.dirTimer) {
        p.vx += (Math.random() - 0.5) * 0.6;
        p.vy += (Math.random() - 0.5) * 0.6;
        const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        if (speed > 1.2) {
          p.vx = (p.vx / speed) * 1.2;
          p.vy = (p.vy / speed) * 1.2;
        }
        p.dirCount = 0;
        p.dirTimer = Math.random() * 180 + 40;
      }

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
            a.glow = 1;
            b.glow = 1;
          }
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
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      pts.sort(
        (a, b) =>
          Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
      );

      const avgDist =
        pts.reduce(
          (s, p) => s + Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2),
          0,
        ) / pts.length;
      const tightness = Math.max(0, 1 - avgDist / clusterDist);
      const shapeAlpha = tightness * 0.12;

      if (shapeAlpha < 0.01) return;

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k++) {
        ctx.lineTo(pts[k].x, pts[k].y);
      }
      ctx.closePath();

      const hue = (cluster.length * 30 + time * 0.3) % 60;
      ctx.fillStyle = `hsla(${210 + hue}, 60%, 70%, ${shapeAlpha})`;
      ctx.fill();

      ctx.strokeStyle = `hsla(${210 + hue}, 70%, 75%, ${shapeAlpha * 2.5})`;
      ctx.lineWidth = 0.8;
      ctx.stroke();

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

    // ── Draw connection lines ──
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

    // ── Draw particles ──
    particles.forEach((p) => {
      const pulse = Math.sin(time * p.pulseSpeed + p.pulseOffset) * 0.3 + 0.7;
      const mouseD = Math.sqrt((mouseX - p.x) ** 2 + (mouseY - p.y) ** 2);
      const mouseInfluence = mouseD < 200 ? (1 - mouseD / 200) * 0.3 : 0;
      const alpha = (p.opacity + mouseInfluence + p.glow * 0.3) * pulse;
      const r = p.radius + mouseInfluence * 2 + p.glow * 3;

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
    const container = canvas.parentElement;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      canvas.style.width = rect.width + "px";
      canvas.style.height = rect.height + "px";
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);
      initParticles(rect.width, rect.height);
    };

    resize();
    window.addEventListener("resize", resize);

    let time = 0;
    const animate = () => {
      time++;
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);
      drawParticles(ctx, rect.width, rect.height, time);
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
      const canvas = particleCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      mousePos.current = {
        x: (e.clientX - rect.left) / rect.width,
        y: (e.clientY - rect.top) / rect.height,
      };
    };
    window.addEventListener("mousemove", handleMove);
    return () => window.removeEventListener("mousemove", handleMove);
  }, []);

  return (
    <div
      className="auth-dark-panel"
      style={{ borderRight: "1px solid rgba(255,255,255,0.1)" }}
    >
      {/* Particle Canvas */}
      <canvas
        ref={particleCanvasRef}
        className="absolute inset-0 z-0 pointer-events-none"
        style={{ opacity: 0.7 }}
      />

      {/* Centered Logo */}
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          zIndex: 5,
          pointerEvents: "none",
        }}
      >
        <img
          src={Logo}
          alt="ConnectVee Logo"
          style={{
            width: "180px",
            height: "auto",
            opacity: 0.9,
            filter: "drop-shadow(0 0 30px rgba(100, 140, 255, 0.3))",
          }}
        />
      </div>

      {/* Subtle glow clouds - no blur */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
        <div
          className="absolute w-[400px] h-[400px] rounded-full"
          style={{
            top: "10%",
            left: "5%",
            background:
              "radial-gradient(circle, rgba(60,80,160,0.1), transparent 70%)",
            animation: "cloudFloat 20s ease-in-out infinite",
          }}
        />
        <div
          className="absolute w-[350px] h-[350px] rounded-full"
          style={{
            bottom: "10%",
            right: "10%",
            background:
              "radial-gradient(circle, rgba(0,180,255,0.08), transparent 70%)",
            animation: "cloudFloat 25s ease-in-out infinite reverse",
          }}
        />
        <div
          className="absolute w-[300px] h-[300px] rounded-full"
          style={{
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            background:
              "radial-gradient(circle, rgba(130,80,220,0.07), transparent 70%)",
            animation: "cloudFloat 18s ease-in-out 3s infinite",
          }}
        />
      </div>

      {/* Floating rings */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
        <div
          className="absolute rounded-full"
          style={{
            width: "200px",
            height: "200px",
            top: "15%",
            right: "8%",
            border: "1px solid rgba(100,160,255,0.08)",
            animation: "ringPulse 8s ease-in-out infinite",
          }}
        />
        <div
          className="absolute rounded-full"
          style={{
            width: "150px",
            height: "150px",
            bottom: "20%",
            left: "12%",
            border: "1px solid rgba(140,100,255,0.06)",
            animation: "ringPulse 10s ease-in-out 2s infinite",
          }}
        />
      </div>

      {/* Subtle grid overlay */}
      <div
        className="absolute inset-0 z-0 pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(rgba(100,140,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(100,140,255,0.02) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          maskImage:
            "radial-gradient(ellipse 80% 60% at 50% 50%, black 20%, transparent 70%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 80% 60% at 50% 50%, black 20%, transparent 70%)",
        }}
      />

      {/* CSS Animations */}
      <style>{`
        @keyframes cloudFloat {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33% { transform: translate(20px, -15px) scale(1.05); }
          66% { transform: translate(-15px, 10px) scale(0.95); }
        }
        @keyframes ringPulse {
          0%, 100% { transform: scale(1); opacity: 0.4; }
          50% { transform: scale(1.15); opacity: 1; }
        }
      `}</style>
    </div>
  );
};

export default FuturisticBackground;
