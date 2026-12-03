import { OriginalEffects, musicSettings, storeMusic } from "./audio.js";
import { coursePath } from "./course-route.js";
import { ratan2 } from "./fixed-math.js";
import { decodePmd, decodeAnimation, posedVertex } from "./rider.js";
import { makeAtlas } from "./texture.js";
import { u32 } from "./disc.js";
import { decodeTmd } from "./tmd.js";
const $ = (id) => document.getElementById(id),
  canvas = $("game"),
  gl = canvas.getContext("webgl", { antialias: false });
let atlas,
  rider = [],
  animation = [],
  riderBuffer,
  animationTime = 0;
let phase = "loading",
  countdown = 3,
  raceTime = 0,
  score = 0,
  airSpin = 0,
  airGrab = false,
  lastLanding = "",
  spinAngle = 0;
const music = new Audio("assets/music.mp3");
music.loop = true;
music.volume = musicSettings.volume;
music.muted = musicSettings.muted;
const effects = new OriginalEffects();
let track = [],
  route = [],
  meshCount = 0,
  ready = false,
  paused = false,
  last = 0,
  previousJump = false,
  previousStart = false,
  previousReset = false,
  terrain = [];
const actions = new Set();
const keys = new Set(),
  player = { x: 0, y: 0, z: 0, vy: 0, speed: 0, segment: 0, grounded: true };
const deadzone = (v) =>
  Math.abs(v) < 0.2 ? 0 : ((Math.abs(v) - 0.2) / 0.8) * Math.sign(v);
function inputs() {
  const pad = Array.from(navigator.getGamepads?.() || []).find(Boolean),
    pressed = (i) => !!pad?.buttons[i]?.pressed;
  return {
    steer: Math.max(
      -1,
      Math.min(
        1,
        (keys.has("ArrowRight") || keys.has("KeyD") ? 1 : 0) -
          (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0) +
          (pad ? deadzone(pad.axes[0] || 0) : 0) +
          (pressed(15) ? 1 : 0) -
          (pressed(14) ? 1 : 0),
      ),
    ),
    spin:
      (pad?.buttons[5]?.pressed || keys.has("KeyE") ? 1 : 0) -
      (pad?.buttons[4]?.pressed || keys.has("KeyQ") ? 1 : 0),
    grab: !!pad?.buttons[2]?.pressed || keys.has("KeyX"),
    brake: keys.has("ArrowDown") || pressed(13),
    jump: keys.has("Space") || actions.has("Space") || pressed(0),
    start: keys.has("Enter") || actions.has("Enter") || pressed(9),
    reset: keys.has("KeyR") || actions.has("KeyR") || pressed(8),
    pad: pad?.id,
  };
}
addEventListener("keydown", (e) => {
  if (
    [
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Space",
      "Enter",
    ].includes(e.code)
  )
    e.preventDefault();
  if (!e.repeat) actions.add(e.code);
  keys.add(e.code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => {
  keys.clear();
  actions.clear();
  if (ready) paused = true;
});
addEventListener("gamepaddisconnected", () => {
  keys.clear();
  actions.clear();
  paused = true;
  previousJump = false;
  previousStart = false;
  previousReset = false;
});
const shader = (type, src) => {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    throw Error(gl.getShaderInfoLog(s));
  return s;
};
let program, buffer;
if (gl) {
  program = gl.createProgram();
  gl.attachShader(
    program,
    shader(
      gl.VERTEX_SHADER,
      `attribute vec3 position;attribute vec3 color;attribute vec2 texcoord;varying vec2 uv;uniform vec3 eye;uniform vec3 right;uniform vec3 up;uniform vec3 forward;uniform float aspect;varying vec3 c;void main(){vec3 q=position-eye;float z=dot(q,forward);gl_Position=vec4(dot(q,right)*1.5/aspect,dot(q,up)*1.5,z*1.0001-.2,z);c=color;uv=texcoord;}`,
    ),
  );
  gl.attachShader(
    program,
    shader(
      gl.FRAGMENT_SHADER,
      `precision mediump float;varying vec3 c;varying vec2 uv;uniform sampler2D image;void main(){gl_FragColor=vec4(texture2D(image,uv).rgb*c,1.);}`,
    ),
  );
  gl.linkProgram(program);
  gl.useProgram(program);
  buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, offset] of [
    ["position", 0],
    ["color", 12],
    ["texcoord", 24],
  ]) {
    const loc = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(
      loc,
      name === "texcoord" ? 2 : 3,
      gl.FLOAT,
      false,
      32,
      offset,
    );
  }
  gl.enable(gl.DEPTH_TEST);
}
const norm = (a) => {
    const n = Math.hypot(...a) || 1;
    return a.map((v) => v / n);
  },
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  sub = (a, b) => a.map((v, k) => v - b[k]);
function heightAt(x, z) {
  let best = -Infinity;
  for (const t of terrain) {
    if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
    const [a, b, c] = t.p,
      den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(den) < 1e-9) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den,
      v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den;
    if (u >= -0.001 && v >= -0.001 && u + v <= 1.001)
      best = Math.max(best, u * a[1] + v * b[1] + (1 - u - v) * c[1]);
  }
  return best;
}
function reset() {
  if (!route.length) return;
  Object.assign(player, {
    x: route[0][0],
    y: route[0][1] + 2,
    z: route[0][2],
    vy: 0,
    speed: 0,
    segment: 0,
    grounded: false,
  });
  paused = false;
  phase = "countdown";
  countdown = 3;
  raceTime = 0;
  score = 0;
  airSpin = 0;
  spinAngle = 0;
  lastLanding = "";
}
function buildCourse(data, fbd) {
  const objects = decodeTmd(data),
    view = new DataView(data.buffer, data.byteOffset, data.byteLength),
    cj = u32(data, 8) * 4;
  if (u32(data, cj) !== 0x14a43) throw Error("Unknown course placement block");
  atlas = makeAtlas(fbd, [...objects, ...rider]);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    atlas.size,
    atlas.size,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    atlas.pixels,
  );
  const count = u32(data, cj + 4);
  if (count > 1000 || cj + 8 + count * 56 > data.length)
    throw Error("Invalid route table");
  track = [];
  route = [];
  terrain = [];
  const neighbors = [];
  for (let i = 0; i < count; i++) {
    const p = cj + 8 + i * 56,
      center = [
        view.getInt32(p, true) / 1000,
        -view.getInt32(p + 4, true) / 1000,
        -view.getInt32(p + 8, true) / 1000,
      ];
    route.push(center);
    neighbors.push([view.getInt16(p + 12, true), view.getInt16(p + 14, true)]);
    // Main route references are 1..220 in AS1; 1-based interpretation remains a hypothesis.
    for (const layer of [32, 36]) {
      const reference = view.getInt32(p + layer, true);
      if (!reference) continue;
      const id = reference - 1,
        o = objects[id];
      if (!o) throw Error("Course object reference outside model");
      for (let ti = 0; ti < o.triangles.length; ti++) {
        const tri = o.triangles[ti],
          material = o.materials[ti],
          slot = atlas.slots.get(`${material.clut}:${material.page}`);
        const pts = tri.map((id) =>
            o.vertices[id].map(
              (v, k) => center[k] + (v / 1000) * (k === 0 ? 1 : -1),
            ),
          ),
          n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))),
          shade = 0.58 + 0.42 * Math.abs(n[1]);
        if (layer === 32 || layer === 36)
          terrain.push({
            p: pts,
            minX: Math.min(...pts.map((v) => v[0])),
            maxX: Math.max(...pts.map((v) => v[0])),
            minZ: Math.min(...pts.map((v) => v[2])),
            maxZ: Math.max(...pts.map((v) => v[2])),
          });
        for (let k = 0; k < 3; k++)
          track.push(
            ...pts[k],
            shade,
            shade,
            shade,
            (slot[0] + material.uv[k][0] + 0.5) / atlas.size,
            (slot[1] + material.uv[k][1] + 0.5) / atlas.size,
          );
      }
    }
  }
  const path = coursePath(route, neighbors);
  route = path.map((i) => route[i]);
  meshCount = track.length / 8;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(track), gl.STATIC_DRAW);
  reset();
  return {
    objects: objects.length,
    segments: count,
    routeNodes: route.length,
    triangles: terrain.length,
    textureMaterials: atlas.count,
  };
}
function update(dt, input) {
  if (input.start && !previousStart) {
    paused = !paused;
    if (!paused && phase === "riding") music.play().catch(() => {});
  }
  if (input.reset && !previousReset) reset();
  previousStart = input.start;
  previousReset = input.reset;
  if (paused) {
    music.pause();
    effects.stop();
    return;
  }
  if (phase === "countdown") {
    countdown -= dt;
    if (countdown <= 0) phase = "riding";
    return;
  }
  if (phase !== "riding") return;
  raceTime += dt;
  animationTime += dt;
  const i = player.segment,
    here = route[i],
    next = route[Math.min(i + 1, route.length - 1)],
    direction = norm([next[0] - here[0], 0, next[2] - here[2]]),
    side = [direction[2], 0, -direction[0]];
  player.speed = Math.max(
    0,
    Math.min(14, player.speed + (input.brake ? -12 : 2.5) * dt),
  );
  const travel = player.speed * dt;
  player.x += (direction[0] + side[0] * input.steer * 0.8) * travel;
  player.z += (direction[2] + side[2] * input.steer * 0.8) * travel;
  if (
    Math.hypot(player.x - next[0], player.z - next[2]) <
      Math.hypot(player.x - here[0], player.z - here[2]) &&
    i < route.length - 2
  )
    player.segment++;
  if (input.jump && !previousJump && player.grounded) {
    effects.play("jump");
    player.vy = 6;
    player.grounded = false;
  }
  previousJump = input.jump;
  if (!player.grounded) {
    const spin = input.spin * dt * Math.PI * 1.8;
    airSpin += spin;
    spinAngle += spin;
    airGrab ||= input.grab;
  }
  const wasGrounded = player.grounded;
  player.vy -= 9.8 * dt;
  player.y += player.vy * dt;
  const h = heightAt(player.x, player.z);
  if (
    Number.isFinite(h) &&
    player.vy <= 0 &&
    (player.y <= h + 0.6 || (wasGrounded && player.y - h < 1.2))
  ) {
    player.y = h + 0.6;
    player.vy = 0;
    player.grounded = true;
    if (!wasGrounded) effects.play("land");
    if (!wasGrounded && (Math.abs(airSpin) > 0.5 || airGrab)) {
      const halfTurns = Math.floor(Math.abs(airSpin) / Math.PI + 0.2);
      const earned = halfTurns * 180 + (airGrab ? 100 : 0);
      score += earned;
      effects.play("trick");
      lastLanding = `${halfTurns ? halfTurns * 180 + "- " : ""}${airGrab ? "grab " : ""}+${earned}`;
      airSpin = 0;
      airGrab = false;
      spinAngle = 0;
    }
  } else player.grounded = false;
  if (player.y < route[player.segment][1] - 20) {
    effects.play("crash");
    const c = route[Math.max(0, player.segment - 1)];
    player.segment = Math.max(0, player.segment - 1);
    player.x = c[0];
    player.z = c[2];
    player.y = c[1] + 2;
    player.vy = 0;
    player.speed = 0;
    spinAngle = 0;
    airSpin = 0;
  }
  if (
    player.segment >= route.length - 2 &&
    Math.hypot(player.x - next[0], player.z - next[2]) < 2
  ) {
    phase = "finished";
    effects.play("finish");
    player.speed = 0;
    music.pause();
  }
}
function draw() {
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, width, height);
  gl.clearColor(0.22, 0.38, 0.53, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const i = player.segment,
    a = route[i],
    b = route[Math.min(i + 1, route.length - 1)],
    dir = norm([b[0] - a[0], 0, b[2] - a[2]]),
    eye = [player.x - dir[0] * 5, player.y + 3, player.z - dir[2] * 5],
    target = [player.x + dir[0] * 8, player.y - 2, player.z + dir[2] * 8],
    forward = norm(sub(target, eye)),
    right = norm(cross(forward, [0, 1, 0])),
    up = cross(right, forward);
  for (const [n, v] of Object.entries({ eye, right, up, forward }))
    gl.uniform3fv(gl.getUniformLocation(program, n), v);
  gl.uniform1f(gl.getUniformLocation(program, "aspect"), width / height);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  attributes();
  gl.drawArrays(gl.TRIANGLES, 0, meshCount);
  drawRider(dir);
}
let lastHud = 0;
let physicsAccumulator = 0;
function frame(time) {
  requestAnimationFrame(frame);
  const dt = Math.min((time - last) / 1000, 0.25);
  last = time;
  if (!ready) return;
  const input = inputs();
  if (phase === "ready" && (input.start || input.jump)) {
    $("start").click();
    previousStart = true;
  }
  if (phase === "ready") {
    draw();
    return;
  }
  physicsAccumulator += dt;
  while (physicsAccumulator >= 1 / 60) {
    update(1 / 60, input);
    physicsAccumulator -= 1 / 60;
  }
  actions.clear();
  draw();
  if (time - lastHud > 200) {
    $("hud").textContent =
      `${paused ? "PAUSED - Start resumes" : phase === "countdown" ? `READY ${Math.ceil(countdown)}` : phase === "finished" ? `FINISH - ${raceTime.toFixed(2)}s - ${score} points - Back/R restarts` : `${Math.round(player.speed * 3.6)} km/h - ${raceTime.toFixed(1)}s - ${score} points - route ${player.segment + 1}/${route.length} ${lastLanding}`} - ${input.pad ? "Pad connected" : "Keyboard"} - Handling/trick scoring provisional`;
    lastHud = time;
  }
}
requestAnimationFrame(frame);

function attributes() {
  for (const [name, offset] of [
    ["position", 0],
    ["color", 12],
    ["texcoord", 24],
  ]) {
    const loc = gl.getAttribLocation(program, name);
    gl.vertexAttribPointer(
      loc,
      name === "texcoord" ? 2 : 3,
      gl.FLOAT,
      false,
      32,
      offset,
    );
    gl.enableVertexAttribArray(loc);
  }
}
function drawRider(dir) {
  const data = [],
    angle =
      (ratan2(Math.round(dir[0] * 4096), Math.round(dir[2] * 4096)) * Math.PI) /
        2048 +
      spinAngle,
    c = Math.cos(angle),
    sn = Math.sin(angle);
  for (let o = 0; o < rider.length; o++) {
    const obj = rider[o];
    for (let t = 0; t < obj.triangles.length; t++) {
      const mat = obj.materials[t],
        slot = atlas.slots.get(`${mat.clut}:${mat.page}`);
      for (let k = 0; k < 3; k++) {
        let [x, y, z] = posedVertex(
          obj.vertices[obj.triangles[t][k]],
          o,
          animation,
          animationTime,
        );
        x /= 1000;
        y /= 1000;
        z /= 1000;
        data.push(
          player.x + x * c + z * sn,
          player.y + 0.5 - y,
          player.z + z * c - x * sn,
          0.95,
          0.95,
          0.95,
          (slot[0] + mat.uv[k][0] + 0.5) / atlas.size,
          (slot[1] + mat.uv[k][1] + 0.5) / atlas.size,
        );
      }
    }
  }
  riderBuffer ||= gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, riderBuffer);
  attributes();
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
  gl.drawArrays(gl.TRIANGLES, 0, data.length / 8);
}
async function asset(name) {
  const r = await fetch("assets/" + name);
  if (!r.ok) throw Error("Could not load " + name);
  return new Uint8Array(await r.arrayBuffer());
}
async function loadGame() {
  try {
    if (!gl) throw Error("WebGL unavailable");
    $("hud").textContent = "Loading AS1 terrain, rider and original textures-";
    const [course, fbd, pmd, riderFbd, tod, boardFbd] = await Promise.all(
      [
        "as1.dat",
        "as1.fbd",
        "rider.pmd",
        "rider.fbd",
        "rider-animation.dat",
        "board.fbd",
      ].map(asset),
    );
    await effects.load();
    rider = decodePmd(pmd);
    animation = decodeAnimation(tod);
    const stats = buildCourse(course, [fbd, riderFbd, boardFbd]);
    Object.assign(stats, {
      riderObjects: rider.length,
      riderTriangles: rider.reduce((n, o) => n + o.triangles.length, 0),
      animationFrames: animation.length,
    });
    window.nativeStats = stats;
    window.nativePlayer = player;
    window.nativeDebug = {
      get phase() {
        return phase;
      },
      get raceTime() {
        return raceTime;
      },
      get score() {
        return score;
      },
      get audio() {
        return {
          time: music.currentTime,
          duration: music.duration,
          paused: music.paused,
          ready: music.readyState,
          error: music.error?.code || 0,
          effects: effects.status,
        };
      },
      get route() {
        return route;
      },
      heightAt,
      step(dt, overrides = {}) {
        update(dt, {
          steer: 0,
          brake: false,
          jump: false,
          start: false,
          reset: false,
          spin: 0,
          grab: false,
          ...overrides,
        });
      },
    };
    ready = true;
    phase = "ready";
    $("start").disabled = false;
    $("hud").textContent = "Ready - press Start on your pad or click Ride AS1.";
  } catch (e) {
    $("hud").textContent = e.message;
    console.error(e);
  }
}
$("start").onclick = () => {
  effects
    .unlock()
    .then(() => effects.play("start"))
    .catch(console.error);
  reset();
  $("setup").hidden = true;
  canvas.focus();
  music.play().catch(() => {});
};
$("sound").onclick = () => {
  music.muted = !music.muted;
  $("sound").textContent = music.muted ? "Music off" : "Music on";
  storeMusic(music);
  if (!music.muted && phase === "riding" && !paused)
    music.play().catch(() => {});
};
loadGame();

$("effects").textContent = effects.enabled ? "Effects on" : "Effects off";
$("effects").onclick = () => {
  $("effects").textContent = effects.toggle() ? "Effects on" : "Effects off";
  if (effects.enabled) effects.unlock().catch(console.error);
};
$("effectsVolume").value = effects.volume * 100;
$("effectsVolume").oninput = (e) =>
  effects.setVolume(Number(e.target.value) / 100);
$("musicVolume").value = music.volume * 100;
$("musicVolume").oninput = (e) => {
  music.volume = Number(e.target.value) / 100;
  storeMusic(music);
};
$("sound").textContent = music.muted ? "Music off" : "Music on";
