// The scroll position and both arrow buttons share the same three stops.
(() => {
  const scrolly = document.getElementById("scrolly");
  const stage = document.querySelector(".stage");
  const city = stage.querySelector(".city");
  const photo = city.querySelector("img");
  const captions = [...stage.querySelectorAll(".caption")];
  const number = document.getElementById("scene-number");
  const spots = document.getElementById("spots");
  const canvas = document.getElementById("frames");
  const ctx = canvas.getContext("2d");
  const life = document.getElementById("life");
  const lctx = life.getContext("2d");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = x => Math.min(1, Math.max(0, x));
  let current = 0, dpr = 1, ticking = false;

  function move(direction) {
    const index = (current + direction + captions.length) % captions.length;
    const start = scrollY + scrolly.getBoundingClientRect().top;
    scrollTo({ top: start + (scrolly.offsetHeight - stage.offsetHeight) * index / 2,
      behavior: motion.matches ? "instant" : "smooth" });
  }
  document.getElementById("prev").addEventListener("click", () => move(-1));
  document.getElementById("next").addEventListener("click", () => move(1));

  // Frames 13-54 run forward to separate the parts, then in reverse to reassemble.
  const IMG_W = 816, IMG_H = 1080, PARKED = 12, OPEN = 53;
  const images = [];
  const scene = { r: null, pos: PARKED, mix: 0 };
  let drawn = -1;
  function loadFrames() {
    if (images[OPEN] && (motion.matches || images[PARKED + 1])) return;
    // Prioritize the stills at both ends so fast jumps have something to show.
    const order = [PARKED, OPEN];
    if (!motion.matches) {
      for (let i = PARKED + 1; i < OPEN; i++) order.push(i);
    }
    for (const i of order) {
      if (images[i]) continue;
      const img = images[i] = new Image();
      img.decoding = "async";
      img.fetchPriority = "low";
      img.onload = requestRender;
      img.src = "frames/frame_" + String(i + 1).padStart(4, "0") + ".webp";
    }
  }
  const ready = img => img && img.complete && img.naturalWidth;

  function nearestFrame(i) {
    for (let delta = 0; delta <= OPEN - PARKED; delta++) {
      if (ready(images[i - delta])) return images[i - delta];
      if (ready(images[i + delta])) return images[i + delta];
    }
  }

  function frameRect(u) {
    const box = city.getBoundingClientRect();
    const w = box.width, h = box.height;
    const stacked = city.offsetTop > 0;
    const width = Math.min(w * (stacked ? 0.93 : 0.50), h * (1.28 - u * 0.63));
    const height = width * IMG_H / IMG_W;
    return {
      x: (w * (stacked ? 0.5 : 0.716) - width / 2) * dpr,
      y: (city.offsetTop + h * (stacked ? 0.38 + u * 0.055 : 0.51) - height * (0.62 - u * 0.07)) * dpr,
      w: width * dpr, h: height * dpr
    };
  }

  function draw(pos) {
    if (pos === drawn) return;
    const i = Math.floor(pos);
    const a = nearestFrame(i);
    if (!a) return;
    const b = images[i + 1];
    const u = (pos - PARKED) / (OPEN - PARKED);
    const r = scene.r = frameRect(u);
    scene.pos = pos;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(a, r.x, r.y, r.w, r.h);
    if (a === images[i] && pos > i && ready(b)) {
      ctx.globalAlpha = pos - i;
      ctx.drawImage(b, r.x, r.y, r.w, r.h);
      ctx.globalAlpha = 1;
    }
    // Soften the cut edges against the dark background.
    const fade = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
    fade.addColorStop(0, "transparent");
    fade.addColorStop(0.03, "black");
    fade.addColorStop(0.97, "black");
    fade.addColorStop(1, "transparent");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const vertical = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    vertical.addColorStop(0, "transparent");
    vertical.addColorStop(0.11, "black");
    vertical.addColorStop(0.78 + u * 0.16, "black");
    vertical.addColorStop(1, "transparent");
    ctx.fillStyle = vertical;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
    drawn = a === images[i] && (pos === i || ready(b)) ? pos : -1;
    placeSpots();
  }

  function render() {
    ticking = false;
    const p = clamp(-scrolly.getBoundingClientRect().top / (scrolly.offsetHeight - stage.offsetHeight));
    const index = p < 0.19 ? 0 : p < 0.78 ? 1 : 2;
    if (index !== current) {
      current = index;
      captions.forEach((c, i) => {
        c.classList.toggle("active", i === index);
        c.inert = i !== index;
      });
      number.textContent = "0" + (index + 1);
      stage.style.setProperty("--step", index);
    }
    if (p > 0) loadFrames();
    const expanded = motion.matches ? Number(index === 1) :
      Math.min(clamp((p - 0.18) / 0.22), clamp((0.91 - p) / 0.26));
    if (scene.r || p > 0.05) draw(PARKED + expanded * (OPEN - PARKED));
    scene.mix = !scene.r ? 0 : motion.matches ? Number(index !== 0) : clamp((p - 0.06) / 0.15);
    city.style.opacity = 1 - scene.mix;
    canvas.style.opacity = scene.mix;
  }
  function requestRender() {
    if (!ticking) { ticking = true; requestAnimationFrame(render); }
  }

  // Rain, lights, and interactive parts
  const rand = (a, b) => a + Math.random() * (b - a);
  const mouse = { x: -1e4, y: -1e4 };
  let drops = [], ripples = [], last = 0, stageVisible = false, animation = 0;

  // source-frame pixel -> CSS pixel on screen
  const at = (sx, sy) => {
    const r = scene.r;
    return [(r.x + (sx / IMG_W) * r.w) / dpr, (r.y + (sy / IMG_H) * r.h) / dpr];
  };

  // The dots sit on the parts, so they only show once the SUV is fully apart.
  function placeSpots() {
    spots.classList.toggle("on", drawn === OPEN && scene.r.w / dpr >= 185);   // no room for labels on a tiny car
    for (const s of spots.children) {
      const [x, y] = at(+s.dataset.x, +s.dataset.y);
      s.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  function newDrop(anywhere) {
    const w = life.width / dpr, h = life.height / dpr, near = Math.random() < 0.18;
    return { x: rand(0, w * 1.15), y: anywhere ? rand(-h, h) : rand(-h * 0.3, 0),
             len: near ? rand(22, 38) : rand(9, 18), v: near ? rand(900, 1200) : rand(520, 760),
             a: near ? rand(0.1, 0.19) : rand(0.05, 0.11), wide: near ? 1.4 : 0.8,
             floor: rand(h * 0.76, h * 1.02) };
  }
  function seedRain() {
    const count = Math.round(Math.min(260, (life.width / dpr) * (life.height / dpr) / 3800));
    drops = Array.from({ length: count }, () => newDrop(true));
  }

  function glow(x, y, radius, colour, alpha, squash = 1) {
    if (alpha <= 0.01) return;
    lctx.save();
    lctx.translate(x, y);
    lctx.scale(1, squash);
    const g = lctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    g.addColorStop(0, `rgba(${colour},${alpha})`);
    g.addColorStop(1, `rgba(${colour},0)`);
    lctx.fillStyle = g;
    lctx.beginPath(); lctx.arc(0, 0, radius, 0, 7); lctx.fill();
    lctx.restore();
  }

  function animate(ms) {
    animation = requestAnimationFrame(animate);
    const t = ms / 1000, dt = Math.min(0.05, t - last || 0.016);
    last = t;
    const w = life.width / dpr, h = life.height / dpr;
    const k = scene.r ? scene.r.w / dpr / IMG_W : 1;   // on-screen scale of the car

    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.clearRect(0, 0, w, h);
    lctx.globalCompositeOperation = "lighter";

    const breathe = 0.82 + 0.18 * Math.sin(t * 2.2);
    if (scene.mix < 1) {
      const intensity = (1 - scene.mix) * breathe;
      const beam = photo.offsetWidth * 0.11;
      const y = photoY + photo.offsetHeight * 0.508;
      glow(photoX + photo.offsetWidth * 0.58, y, beam * 0.72, "168,205,255", 0.31 * intensity, 0.36);
      glow(photoX + photo.offsetWidth * 0.39, y, beam, "170,209,255", 0.21 * intensity, 0.19);
    }
    if (scene.mix > 0) {
      // head and tail lights breathe; they move up with the body as it lifts
      const u = Math.min(1, Math.max(0, (scene.pos - PARKED) / (OPEN - PARKED)));
      const together = Math.max(0, 1 - u * 5), apart = Math.max(0, (u - 0.9) * 10);
      for (const [show, headY, tailY] of [[together, 665, 650], [apart, 345, 335]]) {
        const [hx, hy] = at(40, headY), [tx, ty] = at(785, tailY);
        glow(hx, hy, 70 * k, "190,215,255", 0.5 * scene.mix * show * breathe);
        glow(hx - 60 * k, hy, 180 * k, "150,185,255", 0.16 * scene.mix * show * breathe, 0.16);
        glow(tx, ty, 55 * k, "255,40,30", 0.55 * scene.mix * show * (1.6 - breathe));
      }
    }

    // inspection torch that follows the cursor
    glow(mouse.x, mouse.y, 145, "255,190,110", 0.055);

    // rain, with ripples where drops reach the road
    lctx.lineCap = "round";
    for (let n = 0; n < drops.length; n++) {
      const d = drops[n];
      d.y += d.v * dt; d.x -= d.v * dt * 0.13;
      if (d.y > d.floor) {
        if (ripples.length < 70 && Math.random() < 0.5) ripples.push({ x: d.x, y: d.floor, age: 0 });
        drops[n] = newDrop(false);
        continue;
      }
      const lit = Math.max(0, 1 - Math.hypot(d.x - mouse.x, d.y - mouse.y) / 180);
      lctx.strokeStyle = lit > 0 ? `rgba(255,205,140,${d.a + lit * 0.18})` : `rgba(180,200,225,${d.a})`;
      lctx.lineWidth = d.wide;
      lctx.beginPath(); lctx.moveTo(d.x, d.y); lctx.lineTo(d.x + d.len * 0.13, d.y - d.len); lctx.stroke();
    }
    ripples = ripples.filter((r) => (r.age += dt) < 0.55);
    lctx.lineWidth = 1;
    for (const r of ripples) {
      const q = r.age / 0.55;
      lctx.strokeStyle = `rgba(230,190,140,${0.22 * (1 - q)})`;
      lctx.beginPath(); lctx.ellipse(r.x, r.y, 2 + 13 * q, 0.6 + 3.2 * q, 0, 0, 7); lctx.stroke();
    }
    lctx.globalCompositeOperation = "source-over";
  }

  stage.addEventListener("pointermove", e => {
    const b = stage.getBoundingClientRect();
    mouse.x = e.clientX - b.left;
    mouse.y = e.clientY - b.top;
  });
  stage.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1e4; });
  function updateAnimation() {
    cancelAnimationFrame(animation);
    if (stageVisible && !motion.matches) animation = requestAnimationFrame(animate);
  }
  new IntersectionObserver(([entry]) => {
    stageVisible = entry.isIntersecting;
    updateAnimation();
  }).observe(stage);

  let photoX, photoY;
  function resize() {
    const rect = photo.getBoundingClientRect();
    photoX = rect.left;
    photoY = rect.top - stage.getBoundingClientRect().top;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = life.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = life.height = Math.round(canvas.clientHeight * dpr);
    seedRain();
    drawn = -1;
    render();
  }

  window.addEventListener("scroll", requestRender, { passive: true });
  new ResizeObserver(resize).observe(city);
  motion.addEventListener("change", () => { resize(); updateAnimation(); });
  if (photo.complete) loadFrames();
  else photo.addEventListener("load", loadFrames);
  resize();
})();
