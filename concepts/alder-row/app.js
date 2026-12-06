import * as THREE from 'three';

const root = document.documentElement;
const reduce = root.classList.contains('reduce');
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

gsap.registerPlugin(ScrollTrigger, SplitText);

/* ---------- smooth scroll ---------- */
let lenis = null;
if (!reduce) {
  lenis = new Lenis({ lerp: 0.1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

$$('a[href^="#"]').forEach(a => {
  a.addEventListener('click', e => {
    const id = a.getAttribute('href');
    if (!id || id.length < 2) return;
    const el = document.querySelector(id);
    if (!el) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(id === '#stage' ? 0 : el, { offset: id === '#stage' ? 0 : -84, duration: 1.5 });
    else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
    el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  });
});

/* ---------- the build: five photographs driven by scroll ---------- */
const N = 5;
const stage = $('#stage');
const fbImgs = $$('.fb img');
const rail = $$('.rail li');
let target = 0, cur = 0, active = -1;
let glDraw = null;

function applyFallback(P) {
  fbImgs.forEach((im, k) => {
    if (k === 0) return;
    const t = clamp(P - (k - 1), 0, 1);
    im.style.clipPath = `inset(${((1 - t) * 100).toFixed(2)}% 0 0 0)`;
    im.style.transform = `scale(${(1.06 - 0.06 * t).toFixed(4)})`;
  });
  const first = clamp(P, 0, 1);
  fbImgs[0].style.transform = `scale(${(1 + 0.06 * first).toFixed(4)})`;
}

function draw() {
  if (glDraw) glDraw(cur);
  else applyFallback(cur);
}

/* text stack */
const steps = $$('.st').map(el => {
  const h = $('.st-h', el);
  const rest = [...el.children].filter(c => c !== h);
  return { el, h, rest, split: null };
});

function show(i) {
  if (i === active) return;
  const prev = steps[active];
  const next = steps[i];
  active = i;
  rail.forEach((li, k) => li.classList.toggle('is-on', k === i));
  steps.forEach((s, k) => s.el.setAttribute('aria-hidden', k === i ? 'false' : 'true'));
  if (prev) {
    prev.el.classList.remove('is-on');
    gsap.to(prev.el, { autoAlpha: 0, y: -14, duration: 0.3, ease: 'power2.in', overwrite: true });
  }
  next.el.classList.add('is-on');
  gsap.set(next.el, { autoAlpha: 1, y: 0 });
  const lines = next.split ? next.split.lines : [next.h];
  gsap.fromTo(lines, { yPercent: 110 }, { yPercent: 0, duration: 1, stagger: 0.08, ease: 'expo.out', overwrite: true });
  gsap.fromTo(next.rest, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.8, delay: 0.22, stagger: 0.08, ease: 'power3.out', overwrite: true });
}

async function fontsReady() {
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1800))]); } catch (e) { /* ignore */ }
}

/* WebGL stage (progressive: the stacked <img> fallback always works underneath) */
function initGL() {
  const canvas = $('#gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (e) { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, innerWidth < 760 ? 1.5 : 2));

  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uA: { value: null }, uB: { value: null }, uMix: { value: 0 },
      uRes: { value: 1 }, uAa: { value: 1 }, uBa: { value: 1 }, uZa: { value: 1 }, uZb: { value: 1 }
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uA, uB;
      uniform float uMix, uRes, uAa, uBa, uZa, uZb;
      vec2 cover(vec2 uv, float ca, float ia, float z){
        vec2 s = ca > ia ? vec2(1., ia / ca) : vec2(ca / ia, 1.);
        return (uv - .5) * s / z + .5;
      }
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y);
      }
      void main(){
        float n = noise(vUv * vec2(5., 3.) + 3.) * .6 + noise(vUv * vec2(14., 9.)) * .4;
        float s = vUv.y * .86 + n * .14;
        float m = smoothstep(0., .07, uMix * 1.14 - s);
        float e = m * (1. - m) * 4.;
        vec3 a = texture2D(uA, cover(vUv + vec2(0., e * .012), uRes, uAa, uZa)).rgb;
        vec3 b = texture2D(uB, cover(vUv - vec2(0., e * .012), uRes, uBa, uZb)).rgb;
        vec3 col = mix(a, b, m) + e * .05;
        gl_FragColor = vec4(col, 1.);
      }`
  });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));

  const media = $('.stage-media');
  const size = () => {
    const w = Math.max(1, media.clientWidth), hgt = Math.max(1, media.clientHeight);
    renderer.setSize(w, hgt, false);
    mat.uniforms.uRes.value = w / hgt;
    if (glDraw) glDraw(cur);
  };
  new ResizeObserver(size).observe(media);

  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const urls = fbImgs.map(i => i.getAttribute('src'));
  Promise.all(urls.map(u => new Promise((res, rej) => {
    loader.load(u, t => {
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      res(t);
    }, undefined, rej);
  }))).then(tex => {
    const ar = tex.map(t => t.image.width / t.image.height);
    glDraw = P => {
      const i = Math.min(N - 2, Math.floor(P));
      const f = P >= N - 1 ? 1 : P - i;
      const u = mat.uniforms;
      u.uA.value = tex[i]; u.uB.value = tex[i + 1];
      u.uAa.value = ar[i]; u.uBa.value = ar[i + 1];
      u.uMix.value = f;
      u.uZa.value = 1 + 0.06 * f;
      u.uZb.value = 1.06 - 0.06 * f;
      renderer.render(scene, cam);
    };
    size();
    glDraw(cur);
    canvas.classList.add('on');
  }).catch(() => { /* keep the <img> fallback */ });

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); glDraw = null; canvas.classList.remove('on'); });
}

/* ---------- init ---------- */
(async function init() {
  await fontsReady();

  // headline masks for the stage copy and section headings
  if (!reduce) {
    steps.forEach(s => { s.split = SplitText.create(s.h, { type: 'lines', mask: 'lines', autoSplit: true }); });
  }

  if (!reduce) {
    initGL();
    applyFallback(0);

    ScrollTrigger.create({
      trigger: stage,
      start: 'top top',
      end: () => '+=' + Math.round(innerHeight * (innerWidth < 760 ? 3.4 : 4.4)),
      pin: true,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: self => {
        target = self.progress * (N - 1);
        show(clamp(Math.floor(target + 0.5), 0, N - 1));
      }
    });

    gsap.ticker.add(() => {
      const d = target - cur;
      if (Math.abs(d) < 0.0004) {
        if (cur !== target) { cur = target; draw(); }
        return;
      }
      cur += d * Math.min(1, 0.14 * gsap.ticker.deltaRatio());
      draw();
    });
  }

  if (!reduce) show(0);
  root.classList.add('ready');

  if (!reduce) {
    $$('.split').forEach(el => {
      SplitText.create(el, {
        type: 'lines', mask: 'lines', autoSplit: true,
        onSplit: s => gsap.from(s.lines, { yPercent: 105, duration: 1, stagger: 0.08, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 86%', once: true } })
      });
    });

    // location photo opens like a window as it enters
    gsap.fromTo('.loc-media img',
      { clipPath: 'inset(9% 12% 9% 12%)', scale: 1.14 },
      { clipPath: 'inset(0% 0% 0% 0%)', scale: 1, ease: 'none', scrollTrigger: { trigger: '.loc-media', start: 'top 92%', end: 'top 28%', scrub: true } });

    // residences slide sideways on desktop, native snap-scroll elsewhere
    const homes = $('.homes');
    const track = $('.track');
    gsap.matchMedia().add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
      homes.classList.add('is-h');
      const dist = () => Math.max(0, track.scrollWidth - innerWidth);
      gsap.to(track, {
        x: () => -dist(), ease: 'none',
        scrollTrigger: { trigger: '.homes-pin', start: 'top top', end: () => '+=' + dist(), pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true }
      });
      return () => { homes.classList.remove('is-h'); };
    });
  }

  // header turns solid once we leave the stage
  ScrollTrigger.create({
    trigger: '#building', start: 'top 100', endTrigger: '.foot', end: 'bottom top',
    toggleClass: { targets: '#top', className: 'solid' }
  });

  addEventListener('load', () => ScrollTrigger.refresh());
})();

/* ---------- form (demo only, nothing is sent) ---------- */
const form = $('#form');
form.addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#n'), mail = $('#e');
  const set = (input, msg) => {
    $('#' + input.id + '-e').textContent = msg;
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  };
  const nameOk = name.value.trim().length > 1;
  const mailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail.value.trim());
  set(name, nameOk ? '' : 'Please enter your name.');
  set(mail, mailOk ? '' : 'Please enter a valid email address.');
  if (!nameOk) return name.focus();
  if (!mailOk) return mail.focus();
  $('#ok').hidden = false;
  form.querySelector('button').disabled = true;
  form.querySelector('button').textContent = 'Plans requested';
});
['#n', '#e'].forEach(s => $(s).addEventListener('input', ev => {
  if (ev.target.getAttribute('aria-invalid') === 'true') { ev.target.setAttribute('aria-invalid', 'false'); $('#' + ev.target.id + '-e').textContent = ''; }
}));
