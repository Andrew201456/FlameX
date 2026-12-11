// A small, self-contained filament animation. Paint only while the welcome screen is visible.
export function lightFlame(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const tau = Math.PI * 2;
  let frame = 0, visible = false, previous = -100, time = 0;
  let scale = 2;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    scale = Math.min(2, window.devicePixelRatio || 1) * rect.height / 157;
    canvas.width = Math.round(310 * scale);
    canvas.height = Math.round(157 * scale);
    paint(time);
  }

  function paint(clock) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, 310, 157);
    const bloom = ctx.createRadialGradient(151, 92, 3, 151, 92, 83);
    bloom.addColorStop(0, "rgba(255,131,58,.21)");
    bloom.addColorStop(.44, "rgba(232,88,31,.095)");
    bloom.addColorStop(1, "rgba(183,64,16,0)");
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, 310, 157);
    ctx.globalCompositeOperation = "lighter";
    for (let layer = 0; layer < 2; layer++) {
      const count = layer ? 39 : 75;
      const gradient = ctx.createLinearGradient(128, 24, 167, 146);
      gradient.addColorStop(0, layer ? "#ffd79d" : "#fc8f5c");
      gradient.addColorStop(.45, layer ? "#ffb25f" : "#ff6634");
      gradient.addColorStop(.78, layer ? "#fff0a5" : "#ffab55");
      gradient.addColorStop(1, "#e65d30");
      ctx.strokeStyle = gradient;
      for (let i = 0; i < count; i++) {
        const angle = tau * i / count;
        const seed = Math.sin(i * 42.39 + 1.7) * .5 + .5;
        ctx.globalAlpha = (layer ? .25 : .16) + seed * .46;
        ctx.lineWidth = .32 + seed * .35;
        ctx.beginPath();
        for (let j = 0; j <= 56; j++) {
          const t = j / 56;
          const twist = angle + 4.7 * t + .75 * Math.sin(t * 5 + clock * .45) + clock * .17;
          const profile = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, .75))), .73) * (1 - .58 * t);
          const folds = 1 + .21 * Math.sin(3 * twist + t * 5 + clock * .38);
          const radius = (layer ? 27 : 45) * profile * folds;
          const lean = 18 * Math.sin(t * 5.7 - .3 + Math.sin(clock * .36) * .16) * t;
          const x = 151 - lean + (layer ? -8 * t : 19 * t * t) + radius * Math.cos(twist);
          const y = 142 - (layer ? 93 : 133) * t + radius * .34 * Math.sin(twist) - 6 * Math.sin(t * Math.PI);
          if (!j) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    for (let i = 0; i < 16; i++) {
      const age = (i * .618 + clock * (.025 + i % 3 * .004)) % 1;
      const x = 151 + Math.sin(i * 29.6) * (30 + age * 37) + 10 * age;
      const y = 130 - 120 * age;
      ctx.globalAlpha = Math.sin(age * Math.PI) * .48;
      ctx.fillStyle = i % 3 ? "#eb8552" : "#ffd794";
      ctx.beginPath(); ctx.arc(x, y, i % 4 === 0 ? 1 : .65, 0, tau); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
  function tick(now) {
    if (now - previous >= 32) {
      time += Math.min(Math.max(0, now - previous), 50) / 1000;
      previous = now;
      paint(time);
    }
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden) return;
    previous = performance.now();
    paint(time);
    if (!motion.matches) frame = requestAnimationFrame(tick);
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
  motion.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
}
