// Logo de ASTRIX en 3D de verdad: piezas con volumen y canto biselado, en WebGL y sin librerías.
// Se mueve solo, sigue al ratón y se puede girar arrastrando. Si el navegador no puede, se queda la imagen.
(() => {
  'use strict';
  // Contornos del logo (medidos sobre assets/brand-logo.png, 512×512)
  const A = [
    [[257, 99], [328, 216.5], [291, 230], [258, 181], [210, 254], [180, 269.5], [156, 285], [134, 307]],
    [[158, 297], [205, 279], [256, 264], [224, 300], [188, 339], [168, 352], [92, 400], [125, 346]],
    [[343, 243], [439, 394], [408, 379], [374, 366], [342, 357], [299, 306], [342, 325], [383, 348], [354, 321], [322, 296], [291, 281], [261, 277.5], [300, 260]],
  ];
  // Estelas: x, y, profundidad, ancho
  const SWOOSH = [
    [[322, 167, -86, .6], [366, 152, -62, 4], [408, 146, -32, 8], [438, 150, -4, 15], [444, 167, 22, 22], [416, 191, 44, 22], [366, 214, 56, 19], [308, 238, 60, 16], [250, 260, 56, 13], [200, 279, 48, 7], [157, 298, 40, .8]],
    [[162, 253, -80, .6], [122, 273, -58, 5], [88, 296, -32, 9], [67, 320, -4, 14], [70, 344, 22, 19], [104, 355, 42, 16], [156, 347, 54, 12], [212, 335, 56, 6], [272, 321, 52, .6]],
  ];
  const K = 1 / 200;
  const pt = (x, y) => [(x - 254) * K, (250 - y) * K];

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

  /** Triángulos de un polígono cualquiera (recorte de orejas). */
  function ears(p) {
    const idx = p.map((_, i) => i), out = [];
    const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 500;
    while (idx.length > 3 && guard--) {
      for (let i = 0; i < idx.length; i++) {
        const [a, b, c] = [idx[(i + idx.length - 1) % idx.length], idx[i], idx[(i + 1) % idx.length]];
        if (area(p[a], p[b], p[c]) <= 1e-9) continue;
        if (idx.some((k) => k !== a && k !== b && k !== c && area(p[a], p[b], p[k]) >= 0 && area(p[b], p[c], p[k]) >= 0 && area(p[c], p[a], p[k]) >= 0)) continue;
        out.push([a, b, c]); idx.splice(i, 1); break;
      }
    }
    if (idx.length === 3) out.push([...idx]);
    return out;
  }

  /** El mismo contorno metido hacia dentro (para el bisel). */
  function inset(p, d) {
    const n = p.length;
    return p.map((v, i) => {
      const a = p[(i + n - 1) % n], b = p[(i + 1) % n];
      const e1 = norm([v[0] - a[0], v[1] - a[1], 0]), e2 = norm([b[0] - v[0], b[1] - v[1], 0]);
      const n1 = [-e1[1], e1[0]], n2 = [-e2[1], e2[0]];
      const m = [n1[0] + n2[0], n1[1] + n2[1]], q = m[0] * n1[0] + m[1] * n1[1];
      const k = Math.min(d / Math.max(q, .12), d * 4.2);
      return [v[0] + m[0] * k, v[1] + m[1] * k];
    });
  }

  function build() {
    const pos = [], nor = [], glow = []; // glow: 0 cara, 1 canto con luz, 2+ estela
    const tri = (a, b, c, na, nb, nc, g) => { pos.push(...a, ...b, ...c); nor.push(...na, ...nb, ...nc); glow.push(...g); };
    const flat = (a, b, c, d, g) => { const n = norm(cross(sub(b, a), sub(c, a))); tri(a, b, c, n, n, n, [g[0], g[1], g[2]]); tri(a, c, d, n, n, n, [g[0], g[2], g[3]]); };
    const D = .105, B = .026;
    for (const raw of A) {
      let p = raw.map(([x, y]) => pt(x, y));
      const area = p.reduce((s, v, i) => { const w = p[(i + 1) % p.length]; return s + v[0] * w[1] - w[0] * v[1]; }, 0);
      if (area < 0) p = p.reverse();
      const q = inset(p, B), t = ears(q), n = p.length;
      for (const s of [1, -1]) {
        for (const [a, b, c] of t) { const v = (i) => [q[i][0], q[i][1], s * D]; const N = [0, 0, s]; s > 0 ? tri(v(a), v(b), v(c), N, N, N, [0, 0, 0]) : tri(v(a), v(c), v(b), N, N, N, [0, 0, 0]); }
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, z = s * (D - B);
          const o1 = [p[i][0], p[i][1], z], o2 = [p[j][0], p[j][1], z], i2 = [q[j][0], q[j][1], s * D], i1 = [q[i][0], q[i][1], s * D];
          s > 0 ? flat(o1, o2, i2, i1, [1, 1, .35, .35]) : flat(o2, o1, i1, i2, [1, 1, .35, .35]);
        }
      }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, z = D - B; flat([p[i][0], p[i][1], -z], [p[j][0], p[j][1], -z], [p[j][0], p[j][1], z], [p[i][0], p[i][1], z], [.5, .5, .8, .8]); }
    }
    // Estelas: tubo aplastado que sigue la curva
    const SEG = 14, SIDE = 10;
    for (const c of SWOOSH) {
      const at = (i) => c[Math.max(0, Math.min(c.length - 1, i))];
      const line = [];
      for (let i = 0; i < c.length - 1; i++) for (let k = 0; k < SEG; k++) {
        const t = k / SEG, [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        line.push([0, 1, 2, 3].map((d) => .5 * (2 * p1[d] + (p2[d] - p0[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t * t * t)));
      }
      line.push(at(c.length - 1));
      const P = line.map(([x, y, z]) => [...pt(x, y), z * K]);
      const rings = P.map((v, i) => {
        const T = norm(sub(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]));
        const S = norm(cross([0, 0, 1], T)), U = norm(cross(T, S)), w = Math.max(.2, line[i][3]) * K * .5;
        return Array.from({ length: SIDE }, (_, k) => {
          const a = (k / SIDE) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
          return { v: [0, 1, 2].map((d) => v[d] + S[d] * x * w + U[d] * y * w * .5), n: norm([0, 1, 2].map((d) => S[d] * x * .5 + U[d] * y)), g: 2 + Math.abs(y) };
        });
      });
      for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < SIDE; k++) {
        const [a, b, c1, d] = [rings[i][k], rings[i + 1][k], rings[i + 1][(k + 1) % SIDE], rings[i][(k + 1) % SIDE]];
        tri(a.v, b.v, c1.v, a.n, b.n, c1.n, [a.g, b.g, c1.g]); tri(a.v, c1.v, d.v, a.n, c1.n, d.n, [a.g, c1.g, d.g]);
      }
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), glow: new Float32Array(glow), n: glow.length };
  }

  const VS = `attribute vec3 p;attribute vec3 n;attribute float g;uniform mat3 R;uniform vec4 C;varying vec3 N;varying vec3 W;varying vec3 O;varying float G;
void main(){W=R*p*C.z;N=R*n;O=p;G=g;float z=C.w-W.z;gl_Position=vec4(W.x*C.x,(W.y+C.y)*C.x,((z-2.)/C.w-.5)*z,z);}`;
  const FS = `precision highp float;varying vec3 N;varying vec3 W;varying vec3 O;varying float G;uniform float T;uniform float B;uniform float Z;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
vec3 env(vec3 r){vec3 c=mix(vec3(.012,.02,.06),vec3(.05,.11,.34),smoothstep(-.9,.9,r.y));
 c+=vec3(.95,.98,1.)*smoothstep(.62,.93,dot(r,normalize(vec3(-.55,.62,.56))))*1.25;
 c+=vec3(.16,.42,1.)*smoothstep(.35,.95,dot(r,normalize(vec3(.85,.1,.5))))*1.1;
 c+=vec3(.25,.24,1.)*smoothstep(.5,1.,dot(r,normalize(vec3(-.2,-.85,.45))))*.8;
 c+=vec3(.75,.88,1.)*smoothstep(.1,.0,abs(r.x*.8+r.y-.28-sin(T*.5)*.55))*.32;
 return c;}
void main(){vec3 n=normalize(N);vec3 v=normalize(vec3(0.,0.,Z)-W);vec3 c;vec3 e;
 if(G>1.5){vec3 r=reflect(-v,n);float k=clamp(G-2.,0.,1.);float run=smoothstep(.5,1.,sin(O.x*2.6+O.y*1.1-T*2.2));
  e=mix(vec3(.05,.2,1.),vec3(.9,.96,1.),smoothstep(.35,1.05,k));c=e*(.95+.5*run)+env(r)*.2;e*=.55+.55*run;}
 else{float cara=1.-smoothstep(0.,.3,G);
  n=normalize(n+vec3(W.x*.34,W.y*.30,0.)*cara);vec3 r=reflect(-v,n);float f=pow(1.-max(dot(n,v),0.),3.);
  float up=smoothstep(-.8,.7,O.y);vec3 base=mix(vec3(.05,.12,.55),vec3(1.,1.,1.),smoothstep(.12,.95,up));
  float gr=h(floor(O.xy*230.))-.5;float d=max(dot(n,normalize(vec3(-.42,.62,.66))),0.);
  vec3 metal=base*(.20+1.75*d*d)+dot(env(r),vec3(.4,.4,.2))*mix(vec3(.2,.45,1.),vec3(.92,.96,1.),up)*.55+gr*.05*(.4+up);
  vec3 lado=vec3(.012,.03,.12)+env(r)*vec3(.35,.5,.9)*.55;
  c=mix(lado,metal,max(cara,smoothstep(.95,.3,G)*.55))+f*vec3(.08,.28,1.)*.7;
  float edge=smoothstep(.55,1.,G);c+=vec3(.16,.42,1.)*edge*.8+vec3(.6,.75,1.)*edge*edge*.35;e=vec3(.06,.24,1.)*edge*.8+c*c*.10;}
 c=mix(1.-exp(-c*1.7),e,B);c=vec3(pow(dot(c,vec3(.36,.44,.26)),.92));gl_FragColor=vec4(c,1.);}`;
  const QV = 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  const BLUR = `precision mediump float;varying vec2 u;uniform sampler2D s;uniform vec2 d;void main(){vec4 c=texture2D(s,u)*.1964;
 for(int i=1;i<5;i++){float o=float(i);float w=i==1?.1747:i==2?.1210:i==3?.0655:.0276;c+=(texture2D(s,u+d*o*1.4)+texture2D(s,u-d*o*1.4))*w;}gl_FragColor=c;}`;
  const MIX = `precision mediump float;varying vec2 u;uniform sampler2D s;uniform vec2 d;void main(){vec2 q=u-.5;vec3 c=texture2D(s,u).rgb*d.x*smoothstep(.5,.36,length(q));gl_FragColor=vec4(c,0.);}`;
  const DV = 'attribute vec4 p;uniform mat3 R;uniform vec4 C;uniform float T;uniform float S;varying float a;void main(){float w=p.x+T*p.w;vec3 q=vec3(cos(w)*p.y,p.z,sin(w)*p.y);q=vec3(q.x*.906-q.y*.423,q.x*.423+q.y*.906,q.z);q=R*q;float z=C.w-q.z;gl_Position=vec4(q.x*C.x,(q.y+C.y)*C.x,((z-2.)/C.w-.5)*z,z);a=.35+.65*fract(p.x*7.3);gl_PointSize=S*(2.4+5.*fract(p.x*3.7))/z*4.;}';
  const DF = 'precision mediump float;varying float a;void main(){float d=length(gl_PointCoord-.5);float k=smoothstep(.5,.0,d);k*=k*a;gl_FragColor=vec4(vec3(.88)*k,k);}';

  // Si el equipo no llega a dibujarlo fluido, baja solo: [definición, 1 de cada N fotogramas]. Se recuerda entre páginas.
  const LEVELS = [[1, 1], [.72, 1], [.6, 2], [.5, 3]];
  let level = 0;

  function mount(box, { still = false } = {}) {
    const cv = document.createElement('canvas');
    cv.className = 's-canvas';
    const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return null;
    const prog = (vs, fs, names) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
      names.forEach((n, i) => gl.bindAttribLocation(p, i, n));
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; return { p, u: (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))) };
    };
    let main, blur, mix, dots, geo, buf, targets;
    try {
      geo = build();
      main = prog(VS, FS, ['p', 'n', 'g']); blur = prog(QV, BLUR, ['p']); mix = prog(QV, MIX, ['p']); dots = prog(DV, DF, ['p']);
      const mk = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; };
      const DOTS = 90, dp = new Float32Array(DOTS * 4);
      let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < DOTS; i++) dp.set([rnd() * 6.283, 1.0 + rnd() * .34, (rnd() - .5) * .16, .16 + rnd() * .22], i * 4);
      buf = { pos: mk(geo.pos), nor: mk(geo.nor), glow: mk(geo.glow), quad: mk(new Float32Array([-1, -1, 3, -1, -1, 3])), dots: mk(dp), nd: DOTS };
      const N = 256;
      targets = [0, 1].map((i) => {
        const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx, 0);
        if (!i) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, N, N); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); }
        return { tx, f, N };
      });
    } catch (e) { console.warn('[logo3d]', e.message); return null; }

    const DIST = 6.2, ZOOM = 5.0;
    const attr = (i, b, size) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0); };
    const rot = (yaw, pitch, roll) => {
      const [cy, sy, cx, sx, cz, sz] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
      const m = [cy * cz, sx * sy * cz + cx * sz, -cx * sy * cz + sx * sz, -cy * sz, -sx * sy * sz + cx * cz, cx * sy * sz + sx * cz, sy, -sx * cy, cx * cy];
      return new Float32Array(m);
    };
    const scene = (R, t, bright, scale) => {
      gl.useProgram(main.p); gl.uniformMatrix3fv(main.u('R'), false, R); gl.uniform4f(main.u('C'), ZOOM, .02, scale, DIST);
      gl.uniform1f(main.u('T'), t); gl.uniform1f(main.u('B'), bright); gl.uniform1f(main.u('Z'), DIST);
      attr(0, buf.pos, 3); attr(1, buf.nor, 3); attr(2, buf.glow, 1);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, geo.n);
      gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
    };
    const quad = (pr, tx, x, y) => { gl.useProgram(pr.p); gl.bindTexture(gl.TEXTURE_2D, tx); gl.uniform1i(pr.u('s'), 0); gl.uniform2f(pr.u('d'), x, y); attr(0, buf.quad, 2); gl.drawArrays(gl.TRIANGLES, 0, 3); };

    let W = 0;
    const size = () => { const px = Math.round(Math.min(cv.clientWidth || 400, 640) * Math.min(window.devicePixelRatio || 1, 2) * (still ? 1 : LEVELS[level][0])); if (px !== W) { W = px; cv.width = px; cv.height = px; } };
    const st = { yaw: 0, pitch: 0, mx: 0, my: 0, drag: null, spin: 0, vel: 0, on: true, seen: true, dead: false, t0: performance.now() };
    const draw = (now) => {
      size();
      const t = (now - st.t0) / 1000;
      const intro = still ? 1 : Math.min(1, t / 1.7), e = 1 - (1 - intro) ** 4;
      // Una vuelta entera de vez en cuando; entre medias, balanceo suave
      const cyc = ((t - 5) % 11) / 2.6, turn = still || t < 5 || cyc > 1 ? 0 : (cyc < .5 ? 4 * cyc ** 3 : 1 - (-2 * cyc + 2) ** 3 / 2) * Math.PI * 2;
      st.yaw += (st.mx * .55 - st.yaw) * .07; st.pitch += (st.my * .32 - st.pitch) * .07;
      if (!st.drag) { st.spin += st.vel; st.vel *= .95; st.spin += (Math.round(st.spin / (Math.PI * 2)) * Math.PI * 2 - st.spin) * .025; }
      const R = rot((still ? -.42 : Math.sin(t * .6) * .4 - (1 - e) * 5) + turn + st.yaw + st.spin, (still ? .1 : .08 + Math.sin(t * .45) * .07) + st.pitch, 0);
      const s = .72 + .28 * e;
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].f); gl.viewport(0, 0, 256, 256); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      scene(R, t, 1, s); gl.disable(gl.DEPTH_TEST);
      for (const k of [1, 2.6]) { gl.bindFramebuffer(gl.FRAMEBUFFER, targets[1].f); quad(blur, targets[0].tx, k / 256, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].f); quad(blur, targets[1].tx, 0, k / 256); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, W); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      scene(R, t, 0, s);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.useProgram(dots.p); gl.uniformMatrix3fv(dots.u('R'), false, R); gl.uniform4f(dots.u('C'), ZOOM, .02, s, DIST); gl.uniform1f(dots.u('T'), t); gl.uniform1f(dots.u('S'), W / 340);
      attr(0, buf.dots, 4); gl.drawArrays(gl.POINTS, 0, buf.nd);
      gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      quad(mix, targets[0].tx, 1.75 * e, 0);
    };

    let raf = 0, prev = 0, skip = 0, sum = -1400, count = 0;
    const pace = (now) => { // mide el ritmo de la página cada 0,8 s (pasada la entrada) y, si no llega a 48 por segundo, baja
      const dt = now - prev; prev = now;
      if (dt <= 0 || dt > 250) { count = 0; sum = Math.min(sum, 0); return; } // venía de estar parado
      if ((sum += dt) <= 0) return;
      count++;
      if (sum < 800) return;
      const fps = (count * 1000) / sum;
      if (fps < 48 && level < LEVELS.length - 1) {
        level = Math.min(LEVELS.length - 1, level + (fps < 32 ? 2 : 1));
        if (level > 1) document.documentElement.classList.add('lite'); // los fondos de la portada se quedan quietos
      }
      count = 0; sum = -150;
    };
    const loop = (now) => {
      raf = 0;
      if (!cv.isConnected) { destroy(); return; }
      if (st.dead || !st.on || !st.seen) return;
      if (still) { draw(now); return; }
      pace(now);
      if (++skip >= LEVELS[level][1]) { skip = 0; draw(now); }
      raf = requestAnimationFrame(loop);
    };
    const wake = () => { if (!raf && !st.dead) raf = requestAnimationFrame(loop); };
    const move = (ev) => { if (st.drag) return; const r = cv.getBoundingClientRect(); st.mx = Math.max(-1, Math.min(1, (ev.clientX - r.left - r.width / 2) / (innerWidth / 2))); st.my = Math.max(-1, Math.min(1, (ev.clientY - r.top - r.height / 2) / (innerHeight / 2))); };
    const vis = () => { st.on = !document.hidden; if (st.on) wake(); };
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((l) => { st.seen = l.at(-1).isIntersecting; if (st.seen) wake(); }) : null;
    function destroy() { st.dead = true; removeEventListener('pointermove', move); document.removeEventListener('visibilitychange', vis); removeEventListener('resize', wake); io?.disconnect(); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); st.dead = true; box.classList.remove('is-3d'); cv.remove(); });
    if (!still) {
      if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', move, { passive: true });
      cv.addEventListener('pointerdown', (e) => { st.drag = e.clientX; st.vel = 0; try { cv.setPointerCapture(e.pointerId); } catch { /* ratón sintético */ } });
      cv.addEventListener('pointermove', (e) => { if (st.drag === null) return; st.vel = (e.clientX - st.drag) * .011; st.spin += st.vel; st.drag = e.clientX; });
      for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { st.drag = null; });
    }
    document.addEventListener('visibilitychange', vis); addEventListener('resize', wake);
    box.append(cv); box.classList.add('is-3d'); io?.observe(cv); wake();
    return { destroy, draw: (ms) => draw(st.t0 + ms), state: st, get level() { return level; } };
  }
  window.AstrixLogo3D = { mount };
})();
