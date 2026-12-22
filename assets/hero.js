(() => {
  // 54 frames from the video: the SUV parked in the rain (1-13, every 2nd frame), lifting
  // apart into body, interior and chassis (14-47), settling (48-54, every 2nd frame).
  // Upscaled to 816x1080 with light sharpening.
  const FRAME_COUNT = 54;
  const IMG_W = 816, IMG_H = 1080;
  const BG = "#000";
  const framePath = (i) => `frames/frame_${String(i).padStart(4, "0")}.webp`;

  // Intro: rain falls on the parked SUV on page load (frames 1-13).
  const INTRO_END = 12;
  const INTRO_DURATION = 1800;  // ms

  // Scroll progress -> frame position, after the intro.
  const KEYS = [
    [0.00, INTRO_END],   // parked
    [0.12, INTRO_END],
    [0.50, 53],          // fully apart
    [0.66, 53],          // hold while "every part" is read
    [0.86, INTRO_END],   // the same frames in reverse: back together
    [1.00, INTRO_END],
  ];

  const canvas = document.getElementById("frames");
  const ctx = canvas.getContext("2d");
  const scrolly = document.getElementById("scrolly");
  const stage = document.querySelector(".stage");
  const loader = document.getElementById("loader");
  const hint = document.getElementById("scroll-hint");
  const nav = document.querySelector(".nav");
  const life = document.getElementById("life");
  const lctx = life.getContext("2d");
  const spots = document.getElementById("spots");
  const captions = [...document.querySelectorAll(".caption")];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const images = new Array(FRAME_COUNT);
  let loaded = 0, introLoaded = 0, introStarted = false;
  let introPos = 0;           // frame position during the intro; null once it is over
  let drawnPos = -1, drawnComplete = false, ticking = false, dpr = 1;

  for (let i = 0; i < FRAME_COUNT; i++) {
    const img = new Image();
    img.decoding = "async";
    img.onload = img.onerror = () => {
      loaded++;
      loader.textContent = `Loading ${Math.round((loaded / FRAME_COUNT) * 100)}%`;
      if (loaded === FRAME_COUNT) loader.classList.add("done");
      if (i <= INTRO_END && ++introLoaded === INTRO_END + 1) startIntro();
      drawnPos = -1; requestRender();
    };
    img.src = framePath(i + 1);
    images[i] = img;
  }
  const ready = (img) => img && img.complete && img.naturalWidth > 0;

  function progress() {
    const rect = scrolly.getBoundingClientRect();
    const total = scrolly.offsetHeight - window.innerHeight;
    return Math.min(1, Math.max(0, -rect.top / total));
  }
  function scrollPos(p) {
    for (let k = 1; k < KEYS.length; k++) {
      const [p0, f0] = KEYS[k - 1], [p1, f1] = KEYS[k];
      if (p <= p1) return f0 + (f1 - f0) * ((p - p0) / (p1 - p0));
    }
    return KEYS[KEYS.length - 1][1];
  }
  const targetPos = () => (introPos !== null ? introPos : scrollPos(progress()));
  function nearestLoaded(idx) {
    for (let d = 0; d < FRAME_COUNT; d++)
      for (const j of [idx - d, idx + d]) if (ready(images[j])) return images[j];
    return null;
  }

  // Portrait (phones): frame full width under the nav, caption directly below it.
  const NAV_H = 64, GAP = 8;
  const CROP_TOP = 0.03, CROP_BOTTOM = 0.02;
  let portraitRect = null;
  function layoutPortrait(cw, ch) {
    const sy = IMG_H * CROP_TOP, sh = IMG_H * (1 - CROP_TOP - CROP_BOTTOM);
    const gap = GAP * dpr, top = NAV_H * dpr * 0.6, avail = ch - top;
    const capH = Math.max(...captions.map((c) => c.offsetHeight)) * dpr;
    let w = cw, h = w * sh / IMG_W;
    if (h + gap + capH > avail) { h = Math.max(avail - gap - capH, ch * 0.3); w = h * IMG_W / sh; }
    const y = top + Math.max(0, (avail - (h + gap + capH)) / 2);
    stage.style.setProperty("--cap-top", `${(y + h + gap) / dpr}px`);
    portraitRect = { x: (cw - w) / 2, y, w, h, sy, sh, fade: [0.06, 0.04, 0.1, 0.04] };
  }

  // Where the frame goes on screen; fade = [top, right, bottom, left] as fractions.
  function frameRect(cw, ch) {
    if (cw / ch >= 1) {
      // Landscape: full-height frame in the right half, text on the left.
      const h = ch, w = h * IMG_W / IMG_H;
      const x = Math.max(cw * 0.42, cw - w - cw * 0.04);
      return { x, y: 0, w, h, sy: 0, sh: IMG_H, fade: [0.08, 0.06, 0.06, 0.12] };
    }
    if (!portraitRect) layoutPortrait(cw, ch);
    return portraitRect;
  }

  const buf = document.createElement("canvas");
  const bctx = buf.getContext("2d");

  function fadeEdge(x0, y0, x1, y1, f) {
    const g = bctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(f, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,1)");
    bctx.fillStyle = g;
    bctx.fillRect(0, 0, buf.width, buf.height);
  }

  function draw(pos) {
    const cw = canvas.width, ch = canvas.height;
    const i = Math.floor(pos), frac = pos - i;
    let a = images[i], b = images[i + 1];
    if (!ready(a)) a = nearestLoaded(i);
    if (!a) return false;
    const blend = frac > 0.01 && ready(b) && a === images[i];

    const r = frameRect(cw, ch);
    buf.width = Math.round(r.w); buf.height = Math.round(r.h);
    bctx.imageSmoothingEnabled = true; bctx.imageSmoothingQuality = "high";
    bctx.globalCompositeOperation = "source-over"; bctx.globalAlpha = 1;
    bctx.drawImage(a, 0, r.sy, IMG_W, r.sh, 0, 0, buf.width, buf.height);
    if (blend) {           // crossfade to the next frame for smooth motion
      bctx.globalAlpha = frac;
      bctx.drawImage(b, 0, r.sy, IMG_W, r.sh, 0, 0, buf.width, buf.height);
      bctx.globalAlpha = 1;
    }
    // Feather the edges into the black page.
    const [ft, fr, fb, fl] = r.fade, W = buf.width, H = buf.height;
    bctx.globalCompositeOperation = "destination-in";
    fadeEdge(0, 0, 0, H, ft); fadeEdge(0, H, 0, 0, fb);
    fadeEdge(0, 0, W, 0, fl); fadeEdge(W, 0, 0, 0, fr);
    bctx.globalCompositeOperation = "source-over";

    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(buf, Math.round(r.x), Math.round(r.y));
    scene.r = r; scene.pos = pos;
    placeSpots();
    return a === images[i] && (frac <= 0.01 || blend);
  }

  function render() {
    ticking = false;
    const p = progress(), pos = targetPos();
    if (Math.abs(pos - drawnPos) > 0.005 || !drawnComplete) {
      drawnComplete = draw(pos);
      drawnPos = pos;
    }
    nav.classList.toggle("solid", scrolly.getBoundingClientRect().bottom <= nav.offsetHeight);
    hint.style.opacity = p > 0.02 ? 0 : 1;
    for (const c of captions) c.classList.toggle("active", p >= +c.dataset.from && p < +c.dataset.to);
  }
  function requestRender() {
    if (!ticking) { ticking = true; requestAnimationFrame(render); }
  }

  function startIntro() {
    if (introStarted || introPos === null) return;
    introStarted = true;
    if (reduceMotion) { introPos = null; return requestRender(); }
    let t0 = null;
    const step = (now) => {
      if (introPos === null) return;            // cancelled by scrolling
      if (t0 === null) t0 = now;
      const t = Math.min(1, (now - t0) / INTRO_DURATION);
      introPos = t * INTRO_END;   // steady: only the rain moves
      render();
      if (t < 1) requestAnimationFrame(step); else { introPos = null; render(); }
    };
    requestAnimationFrame(step);
  }

  // ---------- Life: rain, splashes, car lights, inspection torch and part hotspots ----------
  const scene = { r: null, pos: 0 };
  const rand = (a, b) => a + Math.random() * (b - a);
  const mouse = { x: -1e4, y: -1e4 };
  let drops = [], ripples = [], last = 0, stageVisible = true, nextStrike = 7, strike = -10;

  // source-frame pixel -> CSS pixel on screen
  const at = (sx, sy) => {
    const r = scene.r;
    return [(r.x + (sx / IMG_W) * r.w) / dpr, (r.y + ((sy - r.sy) / r.sh) * r.h) / dpr];
  };

  // The dots sit on the parts, so they only show once the SUV is fully apart.
  function placeSpots() {
    spots.classList.toggle("on", scene.pos > 52.4 && scene.r.w / dpr >= 250);   // no room for labels on a tiny car
    for (const s of spots.children) {
      const [x, y] = at(+s.dataset.x, +s.dataset.y);
      s.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  function newDrop(anywhere) {
    const w = life.width / dpr, h = life.height / dpr, near = Math.random() < 0.18;
    return { x: rand(0, w * 1.15), y: anywhere ? rand(-h, h) : rand(-h * 0.3, 0),
             len: near ? rand(22, 38) : rand(9, 18), v: near ? rand(900, 1200) : rand(520, 760),
             a: near ? rand(0.22, 0.34) : rand(0.08, 0.18), wide: near ? 1.4 : 0.8,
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
    requestAnimationFrame(animate);
    if (!stageVisible || !scene.r) return;
    const t = ms / 1000, dt = Math.min(0.05, t - last || 0.016);
    last = t;
    const w = life.width / dpr, h = life.height / dpr;
    const k = scene.r.w / dpr / IMG_W;   // on-screen scale of the car

    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.clearRect(0, 0, w, h);
    lctx.globalCompositeOperation = "lighter";

    // distant lightning, soft and rare
    if (t > nextStrike) { strike = t; nextStrike = t + rand(11, 22); }
    const s = t - strike;
    if (s < 0.6) glow(w * 0.75, 0, w * 0.6, "150,175,215", 0.11 * Math.max(0, 1 - s / 0.6) * (s > 0.1 && s < 0.18 ? 0.2 : 1));

    // head and tail lights breathe; they move up with the body as it lifts
    const u = Math.min(1, Math.max(0, (scene.pos - INTRO_END) / (53 - INTRO_END)));
    const together = Math.max(0, 1 - u * 5), apart = Math.max(0, (u - 0.9) * 10);
    const breathe = 0.82 + 0.18 * Math.sin(t * 2.2);
    for (const [show, headY, tailY] of [[together, 665, 650], [apart, 345, 335]]) {
      const [hx, hy] = at(40, headY), [tx, ty] = at(785, tailY);
      glow(hx, hy, 70 * k, "190,215,255", 0.5 * show * breathe);
      glow(hx - 60 * k, hy, 180 * k, "150,185,255", 0.16 * show * breathe, 0.16);
      glow(tx, ty, 55 * k, "255,40,30", 0.55 * show * (1.6 - breathe));
    }

    // inspection torch that follows the cursor
    glow(mouse.x, mouse.y, 190, "255,190,110", 0.13);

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
      lctx.strokeStyle = lit > 0 ? `rgba(255,205,140,${d.a + lit * 0.45})` : `rgba(180,200,225,${d.a})`;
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

  if (!reduceMotion) {
    stage.addEventListener("pointermove", (e) => {
      const b = stage.getBoundingClientRect();
      mouse.x = e.clientX - b.left; mouse.y = e.clientY - b.top;
    });
    stage.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1e4; });
    new IntersectionObserver(([entry]) => { stageVisible = entry.isIntersecting; }).observe(stage);
    requestAnimationFrame(animate);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    life.width = canvas.width;
    life.height = canvas.height;
    seedRain();
    portraitRect = null;
    if (canvas.width / canvas.height < 1) layoutPortrait(canvas.width, canvas.height);
    else stage.style.removeProperty("--cap-top");
    drawnPos = -1;
    render();
  }

  window.addEventListener("scroll", () => {
    if (introPos !== null && progress() > 0) introPos = null;   // scrolling takes over
    requestRender();
  }, { passive: true });
  window.addEventListener("resize", resize);
  if (progress() > 0) introPos = null;     // opened part-way down: skip the intro
  resize();
})();
