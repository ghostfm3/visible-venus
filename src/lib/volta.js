import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const reactions = {
  pet:    { words: ['ごろごろ…', 'もっと〜', 'にゃふ♡'], time: 2.2, symbol: '♥' },
  wave:   { words: ['はーい！', 'ぷにっ', 'にゃっ！'], time: 1.65, symbol: '✦' },
  jump:   { words: ['ぴょん！', 'やっほー！'], time: 1.35, symbol: 'ϟ' },
  ear:    { words: ['ぴくっ！', 'にゃ？'], time: 1.25, symbol: '♪' },
  tickle: { words: ['くすぐったい！', 'にゃははっ'], time: 1.65, symbol: '✧' },
};
const clamp = (n, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const bell = (t, center, width) => Math.exp(-(((t - center) / width) ** 2));
const now = () => performance.now() / 1000;

export function startRoom() {
  const stage = document.querySelector('#stage');
  const canvas = stage.querySelector('canvas');
  const portrait = stage.querySelector('#portrait');
  const speech = stage.querySelector('#speech');
  const particles = stage.querySelector('#particles');
  const meter = stage.querySelector('.friendship');
  const sound = stage.querySelector('#sound');
  const controls = document.querySelectorAll('[data-action]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let audio, playing, pointer, clearSpeech, lastPet = -10;
  let score = 0;
  const gaze = new THREE.Vector2();
  const look = new THREE.Vector2();

  // Sound is opt-in, synthesized locally, and unlocked by a user gesture.
  function chirp(action) {
    if (!audio || sound.ariaPressed !== 'true') return;
    const t = audio.currentTime;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const pitch = action === 'pet' ? 330 : action === 'jump' ? 587 : 440;
    tone.frequency.setValueAtTime(pitch * .8, t);
    tone.frequency.exponentialRampToValueAtTime(pitch * 1.5, t + .095);
    tone.frequency.exponentialRampToValueAtTime(pitch, t + .27);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(.085, t + .043);
    gain.gain.exponentialRampToValueAtTime(.0001, t + .36);
    tone.connect(gain).connect(audio.destination);
    tone.start(t);
    tone.stop(t + .38);
  }
  if (!window.AudioContext) sound.hidden = true;
  sound.addEventListener('click', () => {
    audio ??= new AudioContext();
    sound.ariaPressed = String(sound.ariaPressed !== 'true');
    if (sound.ariaPressed === 'true') {
      audio.resume();
      chirp('wave');
    }
  });

  function burst(action, side) {
    if (reduced.matches) return;
    if (action === 'jump') {
      stage.querySelector('#electric').animate([
        { opacity: 0 }, { opacity: 1, offset: .25 },
        { opacity: .85, offset: .63 }, { opacity: 0 },
      ], { duration: 950, delay: 150 });
    }
    for (let i = 0; i < 6; i++) {
      const star = document.createElement('span');
      star.textContent = reactions[action].symbol;
      const x = (action === 'wave' ? side * .22 : (i % 2 ? 1 : -1) * .24);
      Object.assign(star.style, {
        position: 'absolute', left: 'calc(50% + ' + canvas.clientWidth * x + 'px)',
        top: (action === 'wave' ? 60 : 43) + '%', fontSize: 17 + Math.random() * 14 + 'px',
        color: action === 'pet' ? '#ff9dbe' : i % 2 ? '#ffdf86' : '#9fefff',
        textShadow: '0 0 9px currentColor', opacity: '0',
      });
      particles.append(star);
      const drift = Math.sign(x) * (12 + Math.random() * 64);
      const a = star.animate([
        { opacity: 0, transform: 'scale(.4)' },
        { opacity: 1, offset: .2 },
        { opacity: 0, transform: `translate(${drift}px,-${70 + Math.random() * 75}px) rotate(${drift / 2}deg)` },
      ], { duration: 970, delay: i * 78, easing: 'ease-out' });
      a.onfinish = () => star.remove();
    }
  }

  function react(action, side = 1) {
    const t = now();
    if (playing && t - playing.start < .22) return;
    if (action === 'pet') {
      lastPet = t;
      if (playing?.action === 'pet' && t - playing.start < 1.4) {
        playing.start = t - .95;
        burst(action, side);
        return;
      }
    }
    const { words, time } = reactions[action];
    playing = { action, start: t, side };
    score = Math.min(5, score + 1);
    meter.setAttribute('aria-valuenow', score);
    meter.querySelectorAll('svg').forEach((el, i) => el.classList.toggle('on', i < score));
    speech.textContent = words[Math.floor(Math.random() * words.length)];
    controls.forEach(btn => btn.classList.toggle('playing', btn.dataset.action === action));
    clearTimeout(clearSpeech);
    clearSpeech = setTimeout(() => {
      speech.textContent = '';
      controls.forEach(btn => btn.classList.remove('playing'));
    }, time * 1000);
    if (!portrait.hidden && !reduced.matches) {
      portrait.getAnimations().forEach(a => a.cancel());
      portrait.animate([{ translate: '0 0' }, { translate: action === 'jump' ? '0 -7%' : '0 -1%', rotate: side * 5 + 'deg' }, { translate: '0 0' }], { duration: 600 });
    }
    burst(action, side);
    chirp(action);
  }
  controls.forEach(btn => btn.addEventListener('click', () => react(btn.dataset.action)));

  // Coordinates are relative to the square orthographic view, independent of DPR.
  function target(event) {
    const r = canvas.getBoundingClientRect();
    const x = (event.clientX - r.left) / r.width - .5;
    const y = (event.clientY - r.top) / r.height;
    const dx = Math.abs(x);
    look.set(clamp(x * 2.6, -1, 1), clamp((.46 - y) * 2.6, -1, 1));
    let action;
    if (y > .03 && y < .36 && dx > .07 && dx < .34) action = 'ear';
    else if (dx < .22 && y >= .21 && y < .61) action = 'pet';
    else if (y > .52 && y < .8 && dx > .105 && dx < .26) action = 'wave';
    else if (y > .6 && y < .88 && dx < .2) action = 'tickle';
    else if ((y > .35 && y < .64 && dx < .46) || (y >= .8 && dx < .22)) action = 'jump';
    return { action, side: x < 0 ? -1 : 1 };
  }
  canvas.addEventListener('pointerdown', e => {
    if (pointer || !e.isPrimary || e.button !== 0) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0, stroked: false, ...target(e) };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!e.isPrimary) return;
    const { action } = target(e);
    if (pointer?.id !== e.pointerId) return;
    const d = Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y);
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (!action || !pointer.action) return;
    pointer.distance += d;
    if (pointer.distance > Math.max(15, canvas.clientWidth * .05)) {
      pointer.stroked = true;
      pointer.distance = 0;
      if (now() - lastPet > 1.15) react('pet', pointer.side);
      else if (playing?.action === 'pet') {
        // Sustain the happy pose until the last stroke eases off.
        playing.start = Math.max(playing.start, now() - 1.05);
      }
    }
  });
  canvas.addEventListener('pointerup', e => {
    if (pointer?.id !== e.pointerId) return;
    if (!pointer.stroked && pointer.action) react(pointer.action, pointer.side);
    pointer = null;
    if (e.pointerType !== 'mouse') look.set(0, 0);
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = null; });
  canvas.addEventListener('pointerleave', () => look.set(0, 0));

  async function showModel() {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, .1, 60);
    camera.position.set(0, 4.68, 22);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene: model } = await loader.loadAsync('/volta/azure.glb');
    scene.add(model);
    const nodes = new Map();
    model.traverse(o => {
      nodes.set(o.name, o);
      if (o.isSkinnedMesh) o.frustumCulled = false;
    });
    const mouth = nodes.get('Smile').morphTargetInfluences;
    const restY = nodes.get('Root').position.y;
    const head = nodes.get('Head');
    // Keep the drawn expression on the head while the rig turns and nods.
    const smile = new THREE.Group();
    head.add(smile);
    const eyelid = new THREE.MeshBasicMaterial({ color: 0x94efff });
    const blush = new THREE.MeshBasicMaterial({ color: 0xff92ae });
    for (const s of [-1, 1]) {
      const eye = nodes.get(s === 1 ? 'Eye_L' : 'Eye_R');
      const arc = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-.35, -.035, 0),
        new THREE.Vector3(0, .32, .075),
        new THREE.Vector3(.35, -.035, 0)
      );
      const lid = new THREE.Mesh(new THREE.TubeGeometry(arc, 16, .032, 6), eyelid);
      lid.position.copy(eye.position);
      lid.position.z += .136;
      lid.rotation.y = .44 * s - .1;
      smile.add(lid);
      for (let i = 0; i < 3; i++) {
        const line = new THREE.Mesh(new THREE.CapsuleGeometry(.019, .112, 3, 6), blush);
        line.position.copy(eye.position);
        line.position.x += s * (.066 + i * .099);
        line.position.y -= .313;
        line.position.z += .137 - i * .038;
        line.rotation.z = -.44;
        smile.add(line);
      }
    }
    function resize() {
      renderer.setPixelRatio(clamp(devicePixelRatio, 1.4, 2));
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    }
    new ResizeObserver(resize).observe(canvas);
    resize();
    let active = true;
    new IntersectionObserver(([e]) => { active = e.isIntersecting; }).observe(stage);
    let last = 0;
    const shadow = stage.querySelector('.shadow');
    function frame() {
      const t = now();
      if (!active || document.hidden || t - last < 1 / 45) return;
      const dt = Math.min(.1, t - last);
      last = t;
      const motion = reduced.matches ? .16 : 1;
      const idle = reduced.matches ? 0 : Math.sin(t * 2);
      const action = playing?.action;
      const u = action ? clamp((t - playing.start) / reactions[action].time) : 1;
      const pulse = Math.sin(Math.PI * u);
      const value = name => name === action ? pulse : 0;
      const pet = value('pet'), ear = value('ear'), wave = value('wave');
      const tickle = value('tickle'), jump = value('jump');
      const spin = Math.sin(u * Math.PI * 6);
      const air = jump * Math.max(0, Math.sin((u - .16) * Math.PI * 1.52));
      shadow.style.opacity = String(1 - motion * air * .65);
      const squash = jump * (bell(u,.14,.096) + bell(u,.82,.082));
      gaze.lerp(look, 1 - Math.exp(-dt * 6));
      nodes.get('Root').position.y = restY + motion * air * .65;
      // Tuck the legs and body so both horn tips stay in frame at the apex.
      nodes.get('Root').scale.y = 1 - motion * (.134 * squash + .042 * air + .067 * pet + .037 * tickle * spin);
      nodes.get('Root').rotation.z = motion * (.05 * tickle * spin - .048 * wave * (playing?.side || 1));
      nodes.get('Spine').rotation.x = idle * .018;
      head.rotation.y = motion * (.23 * gaze.x + .058 * idle + pet * spin * .106);
      head.rotation.x = motion * (-.14 * gaze.y - .23 * pet + .13 * tickle * spin - .13 * air);
      head.rotation.z = motion * (.028 * idle + .142 * pet - .15 * wave * (playing?.side || 1) + ear * .18 * (playing?.side || 1));
      const blink = Math.max(bell(t % 4.6, 3.2, .072), clamp(pet * 2), clamp(tickle * 1.6));
      smile.visible = blink > .85 && (pet > 0 || tickle > 0);
      for (const [suffix, s] of [['_L', 1], ['_R', -1]]) {
        const chosen = playing?.side === s;
        const shake = chosen ? ear : .25 * ear;
        nodes.get('Ear' + suffix).rotation.z = -s * motion * (.039 * idle + .32 * pet + shake * spin * .56 + .14 * jump);
        nodes.get('Wing' + suffix).rotation.z = s * motion * (.045 * idle + .2 * wave + .39 * air + jump * spin * .16);
        nodes.get('WingTip' + suffix).rotation.x = motion * (.052 * idle + .38 * air);
        const lift = chosen ? wave : 0;
        nodes.get('UpperArm' + suffix).rotation.z = s * motion * (.53 * lift + .44 * air + .14 * pet + tickle * .29 * spin);
        nodes.get('Forearm' + suffix).rotation.z = s * motion * (.49 * lift + .12 * pet + .23 * jump);
        nodes.get('Paw' + suffix).rotation.z = s * motion * (.07 * idle + lift * spin * .54 + .22 * pet);
        nodes.get('Paw' + suffix).rotation.x = -.5 * lift * motion;
        nodes.get('Thigh' + suffix).rotation.x = motion * .38 * air;
        nodes.get('Shin' + suffix).rotation.x = -motion * .55 * air;
        nodes.get('Eye' + suffix).scale.y = smile.visible ? .001 : 1 - .958 * blink;
        nodes.get('Brow' + suffix).rotation.z = s * motion * (-.18 * pet + .12 * ear);
      }
      nodes.get('Tail_01').rotation.z = motion * .12 * Math.sin(t * 2.6);
      nodes.get('Tail_02').rotation.z = motion * (.25 * Math.sin(t * 2.6 - .6) + .42 * pulse * spin);
      nodes.get('Tail_03').rotation.z = motion * (.29 * Math.sin(t * 2.6 - 1.2) + .37 * pet);
      const open = clamp(.47 + .025 * idle - .41 * pet + .3 * wave + .5 * jump + tickle * (.32 + .19 * spin) + .24 * ear);
      mouth[0] = clamp(Math.min(open / .25, (.56 - open) / .31));
      mouth[1] = clamp(Math.min((open - .25) / .31, (1 - open) / .44));
      mouth[2] = clamp((open - .56) / .44);
      renderer.render(scene, camera);
      if (!portrait.hidden && !renderer.getContext().isContextLost()) portrait.hidden = true;
    }
    frame();
    renderer.setAnimationLoop(frame);
    canvas.addEventListener('webglcontextlost', () => { portrait.hidden = false; });
  }
  showModel().catch(error => {
    console.warn('Volta 3D', error);
    document.querySelector('#notice').textContent = '3Dを読み込めないため、イラストで表示しています。';
  });
}
