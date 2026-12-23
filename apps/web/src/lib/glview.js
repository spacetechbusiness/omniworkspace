/**
 * A small WebGL viewer for one textured mesh (the photo -> 3D element). WebGL 2 where available,
 * WebGL 1 otherwise; no library. Lit with a key and a fill light, a soft rim, and a contact shadow;
 * "hologram" draws it as additive scan-lined light. draw() takes explicit matrices so the same
 * code renders the window view, the camera-passthrough AR view and each eye of a WebXR session.
 */

// ---------------------------------------------------------------- column-major mat4

export const mat4 = {
  identity: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  },
  perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  },
  translate: (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
  scale: (s) => new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]),
  rotX(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  },
  rotY(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  },
};

const chain = (...ms) => ms.reduce((a, b) => mat4.mul(a, b));

// ---------------------------------------------------------------- shaders

const VS = `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv;
uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel; uniform float uZs;
varying vec3 vN; varying vec3 vNm; varying vec2 vUv; varying vec3 vW;
void main() {
  vec3 p = vec3(aPos.xy, aPos.z * uZs);
  vec3 n = normalize(vec3(aNrm.xy, aNrm.z / max(uZs, 0.01)));
  vNm = n;
  vN = mat3(uModel) * n;
  vec4 w = uModel * vec4(p, 1.0);
  vW = w.xyz;
  vUv = aUv;
  gl_Position = uProj * uView * w;
}`;

const FS = `
precision mediump float;
uniform sampler2D uTex; uniform float uHasTex; uniform float uHolo; uniform float uTime; uniform vec3 uEye;
uniform float uAlpha;
varying vec3 vN; varying vec3 vNm; varying vec2 vUv; varying vec3 vW;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(uEye - vW);
  vec3 base = uHasTex > 0.5 ? texture2D(uTex, vUv).rgb : vec3(0.55, 0.85, 1.0);
  // back and sides: the photo is on the front; behind it is the same image, darker
  base *= mix(0.5, 1.0, smoothstep(-0.35, 0.35, vNm.z));
  vec3 L1 = normalize(vec3(0.45, 0.65, 0.9));
  vec3 L2 = normalize(vec3(-0.7, 0.15, 0.5));
  float diff = max(dot(n, L1), 0.0) * 0.72 + max(dot(n, L2), 0.0) * 0.22 + 0.3;
  float spec = pow(max(dot(reflect(-L1, n), v), 0.0), 28.0) * 0.22;
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  if (uHolo > 0.5) {
    float l = dot(base, vec3(0.3, 0.59, 0.11));
    float scan = 0.7 + 0.3 * sin(vW.y * 140.0 - uTime * 3.5);
    float flick = 0.93 + 0.07 * sin(uTime * 17.0);
    vec3 h = vec3(0.25, 0.85, 1.0) * (0.3 + 1.1 * l) * scan * flick + fres * vec3(0.55, 1.0, 1.0) * 1.3;
    gl_FragColor = vec4(h, (0.5 + 0.5 * fres) * uAlpha);
  } else {
    vec3 col = base * diff + spec + fres * 0.12 * vec3(0.7, 0.9, 1.0);
    gl_FragColor = vec4(col, uAlpha);
  }
}`;

const SVS = `
attribute vec2 aQ; uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel; uniform vec3 uBox;
varying vec2 vQ;
void main() { vQ = aQ; gl_Position = uProj * uView * uModel * vec4(aQ.x * uBox.x, uBox.y, aQ.y * uBox.z, 1.0); }`;

const SFS = `
precision mediump float; varying vec2 vQ; uniform float uStrength;
void main() { float d = length(vQ); gl_FragColor = vec4(0.0, 0.0, 0.0, uStrength * (1.0 - smoothstep(0.15, 1.0, d))); }`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i).name;
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u, a: (name) => gl.getAttribLocation(p, name) };
}

/** null when the device has no WebGL. */
export function createViewer(canvas, { xr = false } = {}) {
  const opts = { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true, ...(xr ? { xrCompatible: true } : {}) };
  const gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
  if (!gl) return null;
  const uint32 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? true : !!gl.getExtension('OES_element_index_uint');
  const prog = compile(gl, VS, FS);
  const shadow = compile(gl, SVS, SFS);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const buf = { pos: gl.createBuffer(), nrm: gl.createBuffer(), uv: gl.createBuffer(), idx: gl.createBuffer() };
  let count = 0;
  let idxType = gl.UNSIGNED_SHORT;
  let bounds = { min: [-1, -1, -0.1], max: [1, 1, 0.1] };
  const tex = gl.createTexture();
  let hasTex = false;

  return {
    gl,
    setMesh(mesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.nrm);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.uv);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx);
      if (mesh.vertexCount <= 65535) {
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(mesh.indices), gl.STATIC_DRAW);
        idxType = gl.UNSIGNED_SHORT;
      } else if (uint32) {
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
        idxType = gl.UNSIGNED_INT;
      } else throw new Error('mesh too large for this device');
      count = mesh.indices.length;
      bounds = mesh.bounds;
    },
    setTexture(source) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      hasTex = true;
    },
    get bounds() {
      return bounds;
    },
    /** Draw into the bound framebuffer and current viewport. */
    draw({ proj, view, model, eye, zScale = 1, holo = false, time = 0, alpha = 1, shadowStrength = 0.35, clear = true }) {
      if (clear) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      }
      if (!count) return;
      gl.enable(gl.DEPTH_TEST);
      // contact shadow on the floor under the element
      if (shadowStrength > 0 && !holo) {
        gl.useProgram(shadow.p);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        const w = (bounds.max[0] - bounds.min[0]) * 0.62;
        const d = Math.max(0.25, (bounds.max[2] - bounds.min[2]) * zScale * 1.6);
        gl.uniformMatrix4fv(shadow.u.uProj, false, proj);
        gl.uniformMatrix4fv(shadow.u.uView, false, view);
        gl.uniformMatrix4fv(shadow.u.uModel, false, model);
        gl.uniform3f(shadow.u.uBox, w, bounds.min[1] - 0.01, d);
        gl.uniform1f(shadow.u.uStrength, shadowStrength * alpha);
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        const aq = shadow.a('aQ');
        gl.enableVertexAttribArray(aq);
        gl.vertexAttribPointer(aq, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disableVertexAttribArray(aq);
        gl.depthMask(true);
      }
      gl.useProgram(prog.p);
      if (holo) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
      } else if (alpha < 1) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      } else gl.disable(gl.BLEND);
      gl.uniformMatrix4fv(prog.u.uProj, false, proj);
      gl.uniformMatrix4fv(prog.u.uView, false, view);
      gl.uniformMatrix4fv(prog.u.uModel, false, model);
      gl.uniform1f(prog.u.uZs, zScale);
      gl.uniform1f(prog.u.uHolo, holo ? 1 : 0);
      gl.uniform1f(prog.u.uTime, time);
      gl.uniform1f(prog.u.uAlpha, alpha);
      gl.uniform1f(prog.u.uHasTex, hasTex ? 1 : 0);
      gl.uniform3f(prog.u.uEye, eye[0], eye[1], eye[2]);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(prog.u.uTex, 0);
      const attrs = [
        [prog.a('aPos'), buf.pos, 3],
        [prog.a('aNrm'), buf.nrm, 3],
        [prog.a('aUv'), buf.uv, 2],
      ];
      for (const [loc, b, size] of attrs) {
        if (loc < 0) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx);
      gl.drawElements(gl.TRIANGLES, count, idxType, 0);
      for (const [loc] of attrs) if (loc >= 0) gl.disableVertexAttribArray(loc);
      gl.depthMask(true);
    },
    /** The window / passthrough view: camera on +z looking at the origin. */
    drawOrbit({ width, height, yaw, pitch, dist, pan = [0, 0], scale = 1, ...rest }) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      const proj = mat4.perspective(0.75, width / Math.max(1, height), 0.05, 50);
      const view = mat4.translate(0, 0, -dist);
      const model = chain(mat4.translate(pan[0], pan[1], 0), mat4.scale(scale), mat4.rotX(pitch), mat4.rotY(yaw));
      this.draw({ proj, view, model, eye: [0, 0, dist], ...rest });
    },
    dispose() {
      for (const b of Object.values(buf)) gl.deleteBuffer(b);
      gl.deleteBuffer(quad);
      gl.deleteTexture(tex);
      gl.deleteProgram(prog.p);
      gl.deleteProgram(shadow.p);
    },
  };
}

export { chain };
