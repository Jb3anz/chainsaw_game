// Lightweight custom WebGL 3D renderer for Chainsaw Cut
// Supports stylized hemisphere + wrapped diffuse + rim + specular lighting,
// sky dome gradient with sun halo, distance fog, procedural textures, and exact 3D->2D projection.

(function () {
  // ---------- Fast Matrix Math ----------
  const Mat4 = {
    create() {
      return new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1,
      ]);
    },
    identity(out) {
      out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0;
      out[4] = 0; out[5] = 1; out[6] = 0; out[7] = 0;
      out[8] = 0; out[9] = 0; out[10] = 1; out[11] = 0;
      out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
      return out;
    },
    perspective(out, fovy, aspect, near, far) {
      const f = 1.0 / Math.tan(fovy / 2);
      const nf = 1 / (near - far);
      out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
      out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
      out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
      out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
      return out;
    },
    lookAt(out, ex, ey, ez, cx, cy, cz, ux, uy, uz) {
      let zx = ex - cx, zy = ey - cy, zz = ez - cz;
      let zl = Math.hypot(zx, zy, zz) || 1;
      zx /= zl; zy /= zl; zz /= zl;

      let xx = uy * zz - uz * zy;
      let xy = uz * zx - ux * zz;
      let xz = ux * zy - uy * zx;
      let xl = Math.hypot(xx, xy, xz) || 1;
      xx /= xl; xy /= xl; xz /= xl;

      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;

      out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
      out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
      out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
      out[12] = -(xx * ex + xy * ey + xz * ez);
      out[13] = -(yx * ex + yy * ey + yz * ez);
      out[14] = -(zx * ex + zy * ey + zz * ez);
      out[15] = 1;
      return out;
    },
    multiply(out, a, b) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

      let b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
      out[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

      b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
      out[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

      b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
      out[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

      b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
      out[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[13] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      return out;
    },
    translate(out, a, x, y, z) {
      out.set(a);
      out[12] = a[0] * x + a[4] * y + a[8] * z + a[12];
      out[13] = a[1] * x + a[5] * y + a[9] * z + a[13];
      out[14] = a[2] * x + a[6] * y + a[10] * z + a[14];
      out[15] = a[3] * x + a[7] * y + a[11] * z + a[15];
      return out;
    },
    scale(out, a, x, y, z) {
      out[0] = a[0] * x; out[1] = a[1] * x; out[2] = a[2] * x; out[3] = a[3] * x;
      out[4] = a[4] * y; out[5] = a[5] * y; out[6] = a[6] * y; out[7] = a[7] * y;
      out[8] = a[8] * z; out[9] = a[9] * z; out[10] = a[10] * z; out[11] = a[11] * z;
      out[12] = a[12]; out[13] = a[13]; out[14] = a[14]; out[15] = a[15];
      return out;
    },
    rotateX(out, a, rad) {
      const s = Math.sin(rad), c = Math.cos(rad);
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      if (out !== a) out.set(a);
      out[4] = a10 * c + a20 * s;
      out[5] = a11 * c + a21 * s;
      out[6] = a12 * c + a22 * s;
      out[7] = a13 * c + a23 * s;
      out[8] = a20 * c - a10 * s;
      out[9] = a21 * c - a11 * s;
      out[10] = a22 * c - a12 * s;
      out[11] = a23 * c - a13 * s;
      return out;
    },
    rotateY(out, a, rad) {
      const s = Math.sin(rad), c = Math.cos(rad);
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      if (out !== a) out.set(a);
      out[0] = a00 * c - a20 * s;
      out[1] = a01 * c - a21 * s;
      out[2] = a02 * c - a22 * s;
      out[3] = a03 * c - a23 * s;
      out[8] = a00 * s + a20 * c;
      out[9] = a01 * s + a21 * c;
      out[10] = a02 * s + a22 * c;
      out[11] = a03 * s + a23 * c;
      return out;
    },
    rotateZ(out, a, rad) {
      const s = Math.sin(rad), c = Math.cos(rad);
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      if (out !== a) out.set(a);
      out[0] = a00 * c + a10 * s;
      out[1] = a01 * c + a11 * s;
      out[2] = a02 * c + a12 * s;
      out[3] = a03 * c + a13 * s;
      out[4] = a10 * c - a00 * s;
      out[5] = a11 * c - a01 * s;
      out[6] = a12 * c - a02 * s;
      out[7] = a13 * c - a03 * s;
      return out;
    },
    normalFromMat4(out3, m) {
      const a00 = m[0], a01 = m[1], a02 = m[2];
      const a10 = m[4], a11 = m[5], a12 = m[6];
      const a20 = m[8], a21 = m[9], a22 = m[10];
      const b01 = a22 * a11 - a12 * a21;
      const b11 = -a22 * a10 + a12 * a20;
      const b21 = a21 * a10 - a11 * a20;
      let det = a00 * b01 + a01 * b11 + a02 * b21;
      if (!det) {
        out3[0] = 1; out3[1] = 0; out3[2] = 0;
        out3[3] = 0; out3[4] = 1; out3[5] = 0;
        out3[6] = 0; out3[7] = 0; out3[8] = 1;
        return out3;
      }
      det = 1.0 / det;
      // inverse-transpose of the upper 3x3 (cofactor matrix / det), column-major
      out3[0] = b01 * det;
      out3[1] = b11 * det;
      out3[2] = b21 * det;
      out3[3] = (-a22 * a01 + a02 * a21) * det;
      out3[4] = (a22 * a00 - a02 * a20) * det;
      out3[5] = (-a21 * a00 + a01 * a20) * det;
      out3[6] = (a12 * a01 - a02 * a11) * det;
      out3[7] = (-a12 * a00 + a02 * a10) * det;
      out3[8] = (a11 * a00 - a01 * a10) * det;
      return out3;
    },
  };

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('Shader error:', gl.getShaderInfoLog(s), src);
      return null;
    }
    return s;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('Program link error:', gl.getProgramInfoLog(p));
      return null;
    }
    return p;
  }

  // ---------- Shaders ----------
  const SKY_VS = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.9999, 1.0);
    }
  `;
  const SKY_FS = `
    precision mediump float;
    varying vec2 vUv;
    uniform vec3 uSkyTop;
    uniform vec3 uSkyMid;
    uniform vec3 uSkyHorizon;
    uniform vec3 uSunColor;
    uniform vec2 uSunPos;
    uniform float uAspect;
    uniform float uTime;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * vnoise(p);
        p = p * 2.04 + vec2(17.1, 31.7);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      float h = clamp(vUv.y, 0.0, 1.0);
      float skyLum = dot(uSkyTop, vec3(0.299, 0.587, 0.114));
      float nightF = smoothstep(0.28, 0.08, skyLum);

      vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(0.26, 0.62, h));
      col = mix(col, uSkyTop, smoothstep(0.50, 1.0, h));

      // Rich warm atmospheric scattering band hugging the horizon
      float band = exp(-pow((h - 0.44) * 3.1, 2.0));
      col = mix(col, uSunColor * 0.98 + uSkyHorizon * 0.20, band * (0.56 - nightF * 0.30));

      // Twinkling stars + soft teal/violet aurora ribbon on night levels
      if (nightF > 0.01 && h > 0.36) {
        vec2 suv = vec2(vUv.x * uAspect * 58.0, vUv.y * 58.0);
        vec2 gid = floor(suv);
        vec2 gf = fract(suv) - 0.5;
        float rnd = hash21(gid);
        if (rnd > 0.925) {
          float tw = 0.45 + 0.55 * sin(uTime * (2.5 + rnd * 4.0) + rnd * 40.0);
          float star = smoothstep(0.18, 0.03, length(gf)) * tw * smoothstep(0.36, 0.66, h);
          col += vec3(0.86, 0.93, 1.0) * star * nightF * 0.95;
        }
        float wave = sin(vUv.x * 5.2 + uTime * 0.18) * 0.045 + sin(vUv.x * 11.4 - uTime * 0.11) * 0.022;
        float aurBand = exp(-pow((h - (0.72 + wave)) * 10.5, 2.0));
        float aurCurtain = 0.5 + 0.5 * fbm(vec2(vUv.x * 6.0 + uTime * 0.05, h * 3.0));
        vec3 aurCol = mix(vec3(0.18, 0.95, 0.72), vec3(0.55, 0.42, 1.0), smoothstep(0.3, 0.85, vUv.x));
        col += aurCol * aurBand * aurCurtain * nightF * 0.42;
      }

      // Soft painted high-altitude drifting clouds
      if (h > 0.40) {
        vec2 cuv = vec2((vUv.x - 0.5) * uAspect * 2.6 + uTime * 0.012, (h - 0.42) * 5.2);
        float cl = fbm(cuv * vec2(1.1, 1.7));
        float mask = smoothstep(0.54, 0.78, cl) * smoothstep(0.40, 0.56, h) * smoothstep(1.0, 0.76, h);
        vec3 clCol = mix(uSkyHorizon * 1.05, uSunColor * 1.06 + vec3(0.14), 0.50);
        col = mix(col, clCol, mask * (0.34 - nightF * 0.16));
      }

      // Blazing sun/moon disc + creamy multi-layer golden bloom + sweeping volumetric god rays!
      vec2 d = vUv - uSunPos;
      d.x *= uAspect;
      float dist = length(d);
      float ang = atan(d.y, d.x);
      float rayA = pow(0.5 + 0.5 * sin(ang * 12.0 + uTime * 0.12), 2.0);
      float rayB = pow(0.5 + 0.5 * cos(ang * 7.0 - uTime * 0.08 + 1.1), 3.0);
      float rays = rayA * 0.65 + rayB * 0.55;
      float rayFade = exp(-dist * 1.25) * smoothstep(0.02, 0.11, dist);
      float rayPower = mix(0.62, 0.22, nightF);
      // Soft diagonal crepuscular shafts fanning downward across the upper sky
      float diag = vUv.x - uSunPos.x + (vUv.y - uSunPos.y) * 0.42;
      float shafts = pow(0.5 + 0.5 * sin(diag * 19.0 + uTime * 0.18), 4.0) * smoothstep(0.28, 0.85, vUv.y) * exp(-abs(diag) * 2.1);
      float haloWide = exp(-dist * 2.4) * mix(0.56, 0.30, nightF);
      float haloCore = exp(-dist * 6.8) * mix(0.60, 0.42, nightF);
      float disc = smoothstep(0.085, 0.048, dist);
      col += uSunColor * (haloWide + haloCore + disc * 0.92 + rays * rayFade * rayPower + shafts * mix(0.24, 0.05, nightF));

      // Gentle horizon vignette glow (zero clipping)
      col = min(col, vec3(1.0));
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const MAIN_VS = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec2 aUv;
    uniform mat4 uProj;
    uniform mat4 uView;
    uniform mat4 uModel;
    uniform mat3 uNormalMat;
    uniform vec2 uUvScale;
    uniform vec2 uUvOffset;
    varying vec3 vNormal;
    varying vec3 vWorldPos;
    varying vec2 vUv;
    varying float vViewDist;
    void main() {
      vec4 world = uModel * vec4(aPos, 1.0);
      vec4 viewPos = uView * world;
      vWorldPos = world.xyz;
      vNormal = normalize(uNormalMat * aNormal);
      vUv = aUv * uUvScale + uUvOffset;
      vViewDist = -viewPos.z;
      gl_Position = uProj * viewPos;
    }
  `;

  const MAIN_FS = `
    precision mediump float;
    varying vec3 vNormal;
    varying vec3 vWorldPos;
    varying vec2 vUv;
    varying float vViewDist;

    uniform vec3 uColor;
    uniform vec3 uEmissive;
    uniform float uAlpha;
    uniform float uUnlit;
    uniform float uUseTex;
    uniform sampler2D uTex;

    uniform vec3 uLightDir;
    uniform vec3 uLightColor;
    uniform vec3 uSkyColor;
    uniform vec3 uGroundColor;
    uniform vec3 uCamPos;
    uniform float uSpecStrength;
    uniform float uShininess;
    uniform float uRimStrength;
    uniform vec3 uRimColor;

    uniform vec3 uFogColor;
    uniform float uFogStart;
    uniform float uFogEnd;

    void main() {
      vec4 texSample = uUseTex > 0.5 ? texture2D(uTex, vUv) : vec4(1.0);
      vec3 base = uColor * texSample.rgb;
      float alpha = uAlpha * texSample.a;
      if (alpha < 0.02) discard;

      vec3 col;
      if (uUnlit > 0.5) {
        col = base + uEmissive;
      } else {
        vec3 N = normalize(vNormal);
        vec3 L = normalize(uLightDir);
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 H = normalize(L + V);

        // Wrapped diffuse for crisp friendly stylized shading
        float ndl = dot(N, L);
        float diff = clamp((ndl + 0.32) / 1.32, 0.0, 1.0);
        // Subtle gentle toon step blend
        float toon = mix(diff, smoothstep(0.08, 0.92, diff) * 0.65 + diff * 0.35, 0.55);

        // Hemisphere ambient (bright sky top, soft warm bounce below)
        float hemi = N.y * 0.5 + 0.5;
        vec3 amb = mix(uGroundColor, uSkyColor, hemi);

        // Blinn-Phong specular
        float spec = pow(max(dot(N, H), 0.0), uShininess) * uSpecStrength;

        // Soft Fresnel rim pop + sky reflection sheen on glossy materials
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float rim = fresnel * uRimStrength;
        vec3 skySheen = uSkyColor * fresnel * uSpecStrength * 0.42;

        // Subtle world-space ground contact AO so props, stumps, and the hero sit solidly on earth
        float groundAO = mix(0.82, 1.0, smoothstep(-0.05, 1.35, vWorldPos.y));

        col = base * (amb * 0.60 + uLightColor * toon * 0.78) * groundAO
            + uLightColor * spec
            + skySheen
            + uRimColor * rim
            + uEmissive;

        // Vibrant filmic contrast + saturation punch so world & hero pop like a modern arcade hit!
        col = col / (col + vec3(0.76)) * 1.38;
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(lum), col, 1.28);
        col = max(col, vec3(0.0));
      }

      // Smooth aerial perspective + low-valley atmospheric height mist
      float fogF = clamp((vViewDist - uFogStart) / max(1.0, uFogEnd - uFogStart), 0.0, 1.0);
      fogF = fogF * fogF;
      float lowMist = clamp(1.0 - vWorldPos.y / 14.0, 0.0, 1.0) * smoothstep(18.0, uFogEnd * 0.75, vViewDist) * 0.28;
      col = mix(col, uFogColor, clamp(fogF * 0.94 + lowMist, 0.0, 0.96));

      gl_FragColor = vec4(col, alpha);
    }
  `;

  // ---------- Procedural Geometry Builders ----------
  function buildGeometry(gl, data) {
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.positions), gl.STATIC_DRAW);

    const nrmBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.normals), gl.STATIC_DRAW);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data.uvs), gl.STATIC_DRAW);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data.indices), gl.STATIC_DRAW);

    return { posBuf, nrmBuf, uvBuf, idxBuf, count: data.indices.length };
  }

  function makeBoxData() {
    const p = [
      // +Z
      -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
      // -Z
       0.5,-0.5,-0.5, -0.5,-0.5,-0.5, -0.5, 0.5,-0.5,  0.5, 0.5,-0.5,
      // +Y
      -0.5, 0.5, 0.5,  0.5, 0.5, 0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
      // -Y
      -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5,-0.5, 0.5, -0.5,-0.5, 0.5,
      // +X
       0.5,-0.5, 0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5,  0.5, 0.5, 0.5,
      // -X
      -0.5,-0.5,-0.5, -0.5,-0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5,-0.5,
    ];
    const n = [
      0,0,1, 0,0,1, 0,0,1, 0,0,1,
      0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
      0,1,0, 0,1,0, 0,1,0, 0,1,0,
      0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0,
      1,0,0, 1,0,0, 1,0,0, 1,0,0,
      -1,0,0, -1,0,0, -1,0,0, -1,0,0,
    ];
    const u = [];
    const idx = [];
    for (let i = 0; i < 6; i++) {
      u.push(0,0, 1,0, 1,1, 0,1);
      const o = i * 4;
      idx.push(o, o+1, o+2, o, o+2, o+3);
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  function makePlaneData() {
    // XZ plane facing +Y, centered at origin, unit 1x1
    return {
      positions: [-0.5,0,0.5, 0.5,0,0.5, 0.5,0,-0.5, -0.5,0,-0.5],
      normals: [0,1,0, 0,1,0, 0,1,0, 0,1,0],
      uvs: [0,1, 1,1, 1,0, 0,0],
      indices: [0,1,2, 0,2,3],
    };
  }

  function makeQuadData() {
    // XY plane facing +Z, centered at origin, unit 1x1
    return {
      positions: [-0.5,-0.5,0, 0.5,-0.5,0, 0.5,0.5,0, -0.5,0.5,0],
      normals: [0,0,1, 0,0,1, 0,0,1, 0,0,1],
      uvs: [0,1, 1,1, 1,0, 0,0],
      indices: [0,1,2, 0,2,3],
    };
  }

  function makeCylinderSideData(rTop = 0.5, rBot = 0.5, segs = 20) {
    const p = [], n = [], u = [], idx = [];
    const slope = rBot - rTop;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = t * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ny = slope;
      const nl = Math.hypot(ca, ny, sa) || 1;
      // bottom
      p.push(ca * rBot, -0.5, sa * rBot);
      n.push(ca / nl, ny / nl, sa / nl);
      u.push(t, 1);
      // top
      p.push(ca * rTop, 0.5, sa * rTop);
      n.push(ca / nl, ny / nl, sa / nl);
      u.push(t, 0);
    }
    for (let i = 0; i < segs; i++) {
      const o = i * 2;
      // CCW outward winding for cylinder side
      idx.push(o, o+1, o+2, o+1, o+3, o+2);
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  function makeDiscPairData(rTop = 0.5, rBot = 0.5, segs = 20) {
    const p = [], n = [], u = [], idx = [];
    // Top cap (+Y)
    p.push(0, 0.5, 0); n.push(0, 1, 0); u.push(0.5, 0.5);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      p.push(ca * rTop, 0.5, sa * rTop);
      n.push(0, 1, 0);
      u.push(0.5 + ca * 0.49, 0.5 + sa * 0.49);
    }
    for (let i = 1; i <= segs; i++) {
      idx.push(0, i + 1, i);
    }
    // Bottom cap (-Y)
    const b0 = p.length / 3;
    p.push(0, -0.5, 0); n.push(0, -1, 0); u.push(0.5, 0.5);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      p.push(ca * rBot, -0.5, sa * rBot);
      n.push(0, -1, 0);
      u.push(0.5 + ca * 0.49, 0.5 + sa * 0.49);
    }
    for (let i = 1; i <= segs; i++) {
      idx.push(b0, b0 + i, b0 + i + 1);
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  function makeCylinderFullData(rTop = 0.5, rBot = 0.5, segs = 16) {
    const side = makeCylinderSideData(rTop, rBot, segs);
    const caps = makeDiscPairData(rTop, rBot, segs);
    const offset = side.positions.length / 3;
    return {
      positions: side.positions.concat(caps.positions),
      normals: side.normals.concat(caps.normals),
      uvs: side.uvs.concat(caps.uvs),
      indices: side.indices.concat(caps.indices.map(i => i + offset)),
    };
  }

  function makeSphereData(lat = 12, lon = 16) {
    const p = [], n = [], u = [], idx = [];
    for (let y = 0; y <= lat; y++) {
      const v = y / lat;
      const theta = v * Math.PI;
      const st = Math.sin(theta), ct = Math.cos(theta);
      for (let x = 0; x <= lon; x++) {
        const s = x / lon;
        const phi = s * Math.PI * 2;
        const cp = Math.cos(phi), sp = Math.sin(phi);
        const nx = cp * st, ny = ct, nz = sp * st;
        p.push(nx * 0.5, ny * 0.5, nz * 0.5);
        n.push(nx, ny, nz);
        u.push(s, v);
      }
    }
    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < lon; x++) {
        const a = y * (lon + 1) + x;
        const b = a + lon + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Scalloped fluted pine bough tier — sculpted low-poly stylized spruce like Pixar/handcrafted art!
  function makeScallopedPineData(lobes = 9, segs = 27) {
    const p = [], n = [], u = [], idx = [];
    // Rings from top apex down to drooping scalloped skirt
    const rings = 4;
    for (let ir = 0; ir <= rings; ir++) {
      const v = ir / rings; // 0 = top, 1 = skirt rim
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const a = t * Math.PI * 2;
        const flute = Math.cos(a * lobes);
        const flare = Math.pow(v, 0.88) * 0.52;
        const r = v === 0 ? 0.015 : flare * (0.76 + 0.24 * (flute * 0.5 + 0.5));
        const droop = v === 0 ? 0 : (flute * 0.5 + 0.5) * -0.095 * v * v;
        const y = 0.5 - v * 0.96 + droop;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        p.push(x, y, z);

        // Rich outward + fluted side normal for crisp ridge shading
        const nx = Math.cos(a) * 0.78 - Math.sin(a) * Math.sin(a * lobes) * 0.22;
        const nz = Math.sin(a) * 0.78 + Math.cos(a) * Math.sin(a * lobes) * 0.22;
        const ny = 0.44 - v * 0.14;
        const nl = Math.hypot(nx, ny, nz) || 1;
        n.push(nx / nl, ny / nl, nz / nl);
        u.push(t, v);
      }
    }
    const stride = segs + 1;
    for (let ir = 0; ir < rings; ir++) {
      for (let i = 0; i < segs; i++) {
        const a = ir * stride + i;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        // CCW outward winding for fluted pine skirt!
        idx.push(a, b, c, b, d, c);
      }
    }
    // Dark shaded underside cap cleanly tucked inside the fluted drooping skirt!
    const bCenter = p.length / 3;
    p.push(0, -0.52, 0); n.push(0, -1, 0); u.push(0.5, 0.5);
    const rimStart = rings * stride;
    for (let i = 0; i < segs; i++) {
      idx.push(bCenter, rimStart + i, rimStart + i + 1);
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Faceted organic boulder/rock geometry
  function makeRockData(seed = 1, o = {}) {
    const base = makeSphereData(o.lat || 6, o.lon || 9);
    const R = o.rough || 1;
    const p = base.positions.slice();
    const n = new Array(p.length).fill(0);
    for (let i = 0; i < p.length; i += 3) {
      let x = p[i], y = p[i + 1], z = p[i + 2];
      const disp = 0.82
        + R * 0.18 * Math.sin(x * 5.2 + seed)
        + R * 0.14 * Math.cos(y * 4.7 + seed * 1.7)
        + R * 0.12 * Math.sin(z * 6.1 - seed * 0.8);
      x *= disp * 1.18 * (o.w || 1);
      y *= disp * (y < 0 ? 0.55 : 0.88) * (o.h || 1);
      z *= disp * 1.05 * (o.d || 1);
      if (o.flatTop && y > 0.26 * (o.h || 1)) y = 0.26 * (o.h || 1) + (y - 0.26 * (o.h || 1)) * 0.18;
      p[i] = x; p[i + 1] = y; p[i + 2] = z;
    }
    // Compute crisp flat-shaded facet-blended vertex normals
    for (let i = 0; i < base.indices.length; i += 3) {
      const i0 = base.indices[i] * 3, i1 = base.indices[i + 1] * 3, i2 = base.indices[i + 2] * 3;
      const ax = p[i1] - p[i0], ay = p[i1 + 1] - p[i0 + 1], az = p[i1 + 2] - p[i0 + 2];
      const bx = p[i2] - p[i0], by = p[i2 + 1] - p[i0 + 1], bz = p[i2 + 2] - p[i0 + 2];
      const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
      for (const idx3 of [i0, i1, i2]) {
        n[idx3] += fx; n[idx3 + 1] += fy; n[idx3 + 2] += fz;
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
      n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
    }
    return { positions: p, normals: n, uvs: base.uvs, indices: base.indices };
  }

  // Tufted leafy rosette bush geometry
  function makeTuftBushData(lobes = 10) {
    const base = makeSphereData(6, 12);
    const p = base.positions.slice();
    const n = base.normals.slice();
    for (let i = 0; i < p.length; i += 3) {
      let x = p[i], y = p[i + 1], z = p[i + 2];
      const ang = Math.atan2(z, x);
      const r2 = Math.hypot(x, z);
      const spike = 0.8 + 0.28 * Math.pow(Math.abs(Math.cos(ang * lobes * 0.5 + y * 5.0)), 1.4);
      x *= spike * 1.15;
      z *= spike * 1.15;
      y = (y < 0 ? y * 0.35 : y * (0.86 + 0.16 * (1 - r2)));
      p[i] = x; p[i + 1] = y; p[i + 2] = z;
      const nl = Math.hypot(x, y * 1.3 + 0.3, z) || 1;
      n[i] = x / nl; n[i + 1] = (y * 1.3 + 0.3) / nl; n[i + 2] = z / nl;
    }
    return { positions: p, normals: n, uvs: base.uvs, indices: base.indices };
  }

  // Crisp triangle pennant flag for finish arch bunting
  function makeFlagData() {
    return {
      positions: [-0.5, 0.5, 0,  0.5, 0.5, 0,  0, -0.5, 0],
      normals: [0, 0, 1,  0, 0, 1,  0, 0, 1],
      uvs: [0, 0, 1, 0, 0.5, 1],
      indices: [0, 2, 1],
    };
  }

  // Distant soft mountain ridge silhouettes
  function makeMountainRangeData(width = 160, segs = 28, heightScale = 1.0, phase = 0) {
    const p = [], n = [], u = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = (t - 0.5) * width;
      const ridge = (14 + Math.sin(t * Math.PI * 5.2 + phase) * 8 + Math.cos(t * Math.PI * 11.3 - phase * 0.7) * 4.5
        - Math.exp(-Math.pow((t - 0.5) * 4.2, 2)) * 12) * heightScale; // dip gracefully in the center for the glowing sun!
      p.push(x, -6, 0); n.push(0, 0.5, 0.86); u.push(t, 1);
      p.push(x, Math.max(2, ridge), 0); n.push(0, 0.7, 0.7); u.push(t, 0);
    }
    for (let i = 0; i < segs; i++) {
      const o = i * 2;
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Faceted diamond crystal gem for floating mid-air collectibles
  function makeGemData() {
    const p = [], n = [], u = [], idx = [];
    const top = [0, 0.62, 0], bot = [0, -0.62, 0];
    const ring = [];
    const sides = 6;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.42, 0.06, Math.sin(a) * 0.42]);
    }
    const pushTri = (a, b, c) => {
      const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
      const bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = p.length / 3;
      p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      u.push(0.5, 0, 0, 1, 1, 1);
      idx.push(base, base + 1, base + 2);
    };
    for (let i = 0; i < sides; i++) {
      const a = ring[i], b = ring[(i + 1) % sides];
      pushTri(top, b, a);
      pushTri(bot, a, b);
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Aggressive angled shark-fin razor tooth for the chainsaw blade
  function makeSharkToothData() {
    const p = [], n = [], u = [], idx = [];
    const pushQuad = (a, b, c, d) => {
      const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
      const bx = d[0] - a[0], by = d[1] - a[1], bz = d[2] - a[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = p.length / 3;
      p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      u.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const pushTri = (a, b, c) => {
      const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
      const bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = p.length / 3;
      p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      u.push(0, 0, 1, 0, 0.5, 1);
      idx.push(base, base + 1, base + 2);
    };
    const hw = 0.095, htw = 0.025;
    // Swept razor profile: flat base, aggressive forward-raking tip pointing -Z/+Y
    const l0 = [-hw, -0.05, 0.10], l1 = [-hw, -0.05, -0.10], l2 = [-htw, 0.13, -0.15], l3 = [-htw, 0.05, 0.05];
    const r0 = [hw, -0.05, 0.10],  r1 = [hw, -0.05, -0.10],  r2 = [htw, 0.13, -0.15],  r3 = [htw, 0.05, 0.05];
    pushQuad(l0, l1, l2, l3); // left bevel
    pushQuad(r1, r0, r3, r2); // right bevel
    pushQuad(l3, l2, r2, r3); // top rake
    pushQuad(l1, l0, r0, r1); // base
    pushQuad(l2, l1, r1, r2); // cutting edge
    pushQuad(l0, l3, r3, r0); // rear slope
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Sleek beveled wedge/armor cowl for chainsaw body & bucking spikes
  function makeWedgeData() {
    const p = [], n = [], u = [], idx = [];
    const pushQuad = (a, b, c, d) => {
      const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
      const bx = d[0] - a[0], by = d[1] - a[1], bz = d[2] - a[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = p.length / 3;
      p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      u.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const pushTri = (a, b, c) => {
      const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
      const bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = p.length / 3;
      p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      u.push(0, 0, 1, 0, 0.5, 1);
      idx.push(base, base + 1, base + 2);
    };
    const bl = [-0.5, -0.5, 0.5], br = [0.5, -0.5, 0.5], tr = [0.5, 0.5, 0.5], tl = [-0.5, 0.5, 0.5];
    const fl = [-0.5, -0.5, -0.5], fr = [0.5, -0.5, -0.5];
    pushQuad(bl, br, tr, tl); // back (+Z)
    pushQuad(fr, fl, bl, br); // bottom (-Y)
    pushQuad(tl, tr, fr, fl); // slope
    pushTri(fl, bl, tl);      // left (-X)
    pushTri(br, fr, tr);      // right (+X)
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Tapered directional chevron arrowhead for aiming arc
  function makeChevronData() {
    const p = [
      0, 0, -0.5,   0.46, 0, 0.25,   0, 0, 0.02,
      0, 0, -0.5,   0, 0, 0.02,     -0.46, 0, 0.25,
      0, -0.09, -0.5, 0.46, -0.09, 0.25, 0, -0.09, 0.02,
      0, -0.09, -0.5, 0, -0.09, 0.02, -0.46, -0.09, 0.25,
    ];
    const n = [
      0,1,0, 0,1,0, 0,1,0,
      0,1,0, 0,1,0, 0,1,0,
      0,-1,0, 0,-1,0, 0,-1,0,
      0,-1,0, 0,-1,0, 0,-1,0,
    ];
    const u = [0.5,0, 1,1, 0.5,0.6, 0.5,0, 0.5,0.6, 0,1, 0.5,0, 1,1, 0.5,0.6, 0.5,0, 0.5,0.6, 0,1];
    const idx = [0,1,2, 3,4,5, 6,8,7, 9,11,10];
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Rounded box with a true bevel radius (toy-plastic look). w,h,d are full sizes.
  function makeRoundBoxData(w, h, d, r, k = 3) {
    const H = [w / 2, h / 2, d / 2];
    r = Math.min(r, H[0], H[1], H[2]) * 0.999;
    const coords = (hh) => {
      const out = [];
      for (let i = 0; i <= k; i++) out.push(-hh + r * i / k);
      for (let i = 0; i <= k; i++) out.push(hh - r + r * i / k);
      return out;
    };
    const faces = [
      { n: [1, 0, 0],  t1: [0, 0, -1], t2: [0, 1, 0] },
      { n: [-1, 0, 0], t1: [0, 0, 1],  t2: [0, 1, 0] },
      { n: [0, 1, 0],  t1: [1, 0, 0],  t2: [0, 0, -1] },
      { n: [0, -1, 0], t1: [1, 0, 0],  t2: [0, 0, 1] },
      { n: [0, 0, 1],  t1: [1, 0, 0],  t2: [0, 1, 0] },
      { n: [0, 0, -1], t1: [-1, 0, 0], t2: [0, 1, 0] },
    ];
    const p = [], n = [], u = [], idx = [];
    for (const f of faces) {
      const ax = (v) => (v[0] !== 0 ? 0 : v[1] !== 0 ? 1 : 2);
      const an = ax(f.n), a1 = ax(f.t1), a2 = ax(f.t2);
      const U = coords(H[a1]), V = coords(H[a2]);
      const base = p.length / 3;
      for (let j = 0; j < V.length; j++) {
        for (let i = 0; i < U.length; i++) {
          const q = [0, 0, 0];
          for (let c = 0; c < 3; c++) q[c] = f.n[c] * H[an] + f.t1[c] * U[i] + f.t2[c] * V[j];
          const inner = q.map((val, c) => Math.max(-(H[c] - r), Math.min(H[c] - r, val)));
          const dir = [q[0] - inner[0], q[1] - inner[1], q[2] - inner[2]];
          const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
          const nn = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
          p.push(inner[0] + nn[0] * r, inner[1] + nn[1] * r, inner[2] + nn[2] * r);
          n.push(nn[0], nn[1], nn[2]);
          u.push(U[i] / (2 * H[a1]) + 0.5, V[j] / (2 * H[a2]) + 0.5);
        }
      }
      const nu = U.length;
      for (let j = 0; j < V.length - 1; j++) {
        for (let i = 0; i < nu - 1; i++) {
          const a = base + j * nu + i, b = a + 1, c = a + nu, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Smooth tube through points that lie in the x=0 plane (Catmull-Rom path, round cross-section)
  function makeTubeData(pts, radius, radial = 12, perSeg = 7) {
    const path = [];
    const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
    for (let s = 0; s < pts.length - 1; s++) {
      const p0 = P(s - 1), p1 = P(s), p2 = P(s + 1), p3 = P(s + 2);
      for (let t = 0; t < perSeg; t++) {
        const f = t / perSeg, f2 = f * f, f3 = f2 * f;
        path.push([0, 1, 2].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * f + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * f2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * f3)));
      }
    }
    path.push(pts[pts.length - 1].slice());
    const p = [], n = [], u = [], idx = [];
    for (let i = 0; i < path.length; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      let T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const tl = Math.hypot(T[0], T[1], T[2]) || 1;
      T = [T[0] / tl, T[1] / tl, T[2] / tl];
      const N1 = [1, 0, 0];
      let N2 = [T[1] * N1[2] - T[2] * N1[1], T[2] * N1[0] - T[0] * N1[2], T[0] * N1[1] - T[1] * N1[0]]; // T x N1
      const nl = Math.hypot(N2[0], N2[1], N2[2]) || 1;
      N2 = [N2[0] / nl, N2[1] / nl, N2[2] / nl];
      for (let k = 0; k <= radial; k++) {
        const phi = (k / radial) * Math.PI * 2;
        const cx = Math.cos(phi), sy = Math.sin(phi);
        const dx = N1[0] * cx + N2[0] * sy, dy = N1[1] * cx + N2[1] * sy, dz = N1[2] * cx + N2[2] * sy;
        p.push(path[i][0] + dx * radius, path[i][1] + dy * radius, path[i][2] + dz * radius);
        n.push(dx, dy, dz);
        u.push(k / radial, i / (path.length - 1));
      }
    }
    const stride = radial + 1;
    for (let i = 0; i < path.length - 1; i++) {
      for (let k = 0; k < radial; k++) {
        const a = i * stride + k, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  // Beveled X-extrusion of a 2D side silhouette [[z, y], ...] (star-shaped around centroid)
  function makeExtrudedProfileData(pts2D, halfWidth = 0.30, bevelW = 0.06, bevelScale = 0.86) {
    const N = pts2D.length;
    let cz = 0, cy = 0;
    for (let i = 0; i < N; i++) { cz += pts2D[i][0]; cy += pts2D[i][1]; }
    cz /= N; cy /= N;
    // Ensure consistent CCW winding in (z, y) plane so outward normals point cleanly outside
    let area = 0;
    for (let i = 0; i < N; i++) {
      const a = pts2D[i], b = pts2D[(i + 1) % N];
      area += (a[0] - cz) * (b[1] - cy) - (b[0] - cz) * (a[1] - cy);
    }
    const pts = area >= 0 ? pts2D.slice() : pts2D.slice().reverse();

    const minZ = Math.min(...pts.map((q) => q[0])), maxZ = Math.max(...pts.map((q) => q[0]));
    const minY = Math.min(...pts.map((q) => q[1])), maxY = Math.max(...pts.map((q) => q[1]));
    const spanZ = Math.max(0.01, maxZ - minZ), spanY = Math.max(0.01, maxY - minY);

    const p = [], n = [], u = [], idx = [];
    const pushV = (x, y, z, nx, ny, nz, uu, vv) => {
      p.push(x, y, z);
      const l = Math.hypot(nx, ny, nz) || 1;
      n.push(nx / l, ny / l, nz / l);
      u.push(uu, vv);
      return (p.length / 3) - 1;
    };
    const pushTri = (a, b, c) => {
      const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
      const ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az;
      const vx = p[c * 3] - ax, vy = p[c * 3 + 1] - ay, vz = p[c * 3 + 2] - az;
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const nx = n[a * 3] + n[b * 3] + n[c * 3];
      const ny = n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1];
      const nz = n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2];
      if (fx * nx + fy * ny + fz * nz >= 0) idx.push(a, b, c);
      else idx.push(a, c, b);
    };

    const bevelInset = Math.min(spanZ, spanY) * (1 - bevelScale) * 0.5;
    const ringPt = (pt, k, x) => {
      const dz = pt[0] - cz, dy = pt[1] - cy;
      const dl = Math.hypot(dz, dy) || 1;
      const shift = Math.min(bevelInset * k, dl * 0.45);
      const sc = 1 - shift / dl;
      return [x, cy + dy * sc, cz + dz * sc];
    };
    const outerX = halfWidth + bevelW;

    // 4 rings: -outer (bevel cap), -inner, +inner, +outer (bevel cap)
    const rings = [
      { x: -outerX, sc: 1.0 },
      { x: -halfWidth, sc: 0.0 },
      { x: halfWidth, sc: 0.0 },
      { x: outerX, sc: 1.0 },
    ];

    // Perimeter strips (hard-edged per edge facet for crisp machined bevels!)
    for (let i = 0; i < N; i++) {
      const a = pts[i], b = pts[(i + 1) % N];
      const dz = b[0] - a[0], dy = b[1] - a[1];
      const el = Math.hypot(dz, dy) || 1;
      // Outward 2D normal for CCW ring in (z, y): (dy, -dz)
      const ny0 = -dz / el, nz0 = dy / el;
      const u0 = i / N, u1 = (i + 1) / N;
      for (let r = 0; r < 3; r++) {
        const ra = rings[r], rb = rings[r + 1];
        const bevelSide = r === 0 ? -0.58 : r === 2 ? 0.58 : 0.0;
        const v0 = ringPt(a, ra.sc, ra.x), v1 = ringPt(b, ra.sc, ra.x);
        const v2 = ringPt(b, rb.sc, rb.x), v3 = ringPt(a, rb.sc, rb.x);
        const i0 = pushV(v0[0], v0[1], v0[2], bevelSide, ny0, nz0, u0, r / 3);
        const i1 = pushV(v1[0], v1[1], v1[2], bevelSide, ny0, nz0, u1, r / 3);
        const i2 = pushV(v2[0], v2[1], v2[2], bevelSide, ny0, nz0, u1, (r + 1) / 3);
        const i3 = pushV(v3[0], v3[1], v3[2], bevelSide, ny0, nz0, u0, (r + 1) / 3);
        pushTri(i0, i1, i2);
        pushTri(i0, i2, i3);
      }
    }

    // Left & right flat beveled caps (+X and -X)
    for (const sgn of [-1, 1]) {
      const cxV = pushV(sgn * outerX, cy, cz, sgn, 0, 0, 0.5, 0.5);
      const capIds = pts.map((pt) => {
        const q = ringPt(pt, 1.0, sgn * outerX);
        return pushV(q[0], q[1], q[2], sgn, 0, 0, (q[2] - minZ) / spanZ, (q[1] - minY) / spanY);
      });
      for (let i = 0; i < N; i++) {
        pushTri(cxV, capIds[i], capIds[(i + 1) % N]);
      }
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  function sampleHillHeight(wx, wz, side, width = 66) {
    const dist = Math.max(0, Math.abs(wx) - 4.15);
    const t = Math.min(1, dist / width);
    const rise = Math.pow(t, 0.72) * 14.5;
    const swell = Math.sin(wz * 0.085 + side * 1.3) * 3.8 + Math.cos(wz * 0.042 + dist * 0.09) * 3.2;
    const roll = Math.sin(dist * 0.14 + wz * 0.05) * 1.7;
    return -0.25 + rise + (swell + roll) * Math.min(1, dist / 9.0);
  }

  function makeHillData(width = 66, depth = 220, segX = 20, segZ = 52, side = 1, zOffset = 0) {
    const p = [], n = [], u = [], idx = [];
    const heightAt = (lx, lz) => sampleHillHeight(side * (4.15 + lx), lz, side, width);

    for (let iz = 0; iz <= segZ; iz++) {
      const tz = iz / segZ;
      const lz = 28 - tz * depth + zOffset;
      for (let ix = 0; ix <= segX; ix++) {
        const tx = ix / segX;
        const lx = tx * width;
        const wx = side * (4.15 + lx);
        const wy = heightAt(lx, lz);
        p.push(wx, wy, lz - zOffset);

        const eps = 0.6;
        const hL = heightAt(Math.max(0, lx - eps), lz);
        const hR = heightAt(lx + eps, lz);
        const hB = heightAt(lx, lz - eps);
        const hF = heightAt(lx, lz + eps);
        let nx = (hL - hR) * side;
        let ny = 2 * eps;
        let nz = hB - hF;
        const nl = Math.hypot(nx, ny, nz) || 1;
        n.push(nx / nl, ny / nl, nz / nl);
        u.push(tx * 4, tz * 8);
      }
    }
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * (segX + 1) + ix;
        const b = a + 1;
        const c = a + segX + 1;
        const d = c + 1;
        if (side > 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    }
    return { positions: p, normals: n, uvs: u, indices: idx };
  }

  class Engine3D {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL not supported');
      this.gl = gl;

      this.skyProg = createProgram(gl, SKY_VS, SKY_FS);
      this.mainProg = createProgram(gl, MAIN_VS, MAIN_FS);

      // Sky fullscreen triangle buffer
      this.skyBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

      this.skyLocs = {
        aPos: gl.getAttribLocation(this.skyProg, 'aPos'),
        uSkyTop: gl.getUniformLocation(this.skyProg, 'uSkyTop'),
        uSkyMid: gl.getUniformLocation(this.skyProg, 'uSkyMid'),
        uSkyHorizon: gl.getUniformLocation(this.skyProg, 'uSkyHorizon'),
        uSunColor: gl.getUniformLocation(this.skyProg, 'uSunColor'),
        uSunPos: gl.getUniformLocation(this.skyProg, 'uSunPos'),
        uAspect: gl.getUniformLocation(this.skyProg, 'uAspect'),
        uTime: gl.getUniformLocation(this.skyProg, 'uTime'),
      };

      this.locs = {
        aPos: gl.getAttribLocation(this.mainProg, 'aPos'),
        aNormal: gl.getAttribLocation(this.mainProg, 'aNormal'),
        aUv: gl.getAttribLocation(this.mainProg, 'aUv'),
        uProj: gl.getUniformLocation(this.mainProg, 'uProj'),
        uView: gl.getUniformLocation(this.mainProg, 'uView'),
        uModel: gl.getUniformLocation(this.mainProg, 'uModel'),
        uNormalMat: gl.getUniformLocation(this.mainProg, 'uNormalMat'),
        uUvScale: gl.getUniformLocation(this.mainProg, 'uUvScale'),
        uUvOffset: gl.getUniformLocation(this.mainProg, 'uUvOffset'),
        uColor: gl.getUniformLocation(this.mainProg, 'uColor'),
        uEmissive: gl.getUniformLocation(this.mainProg, 'uEmissive'),
        uAlpha: gl.getUniformLocation(this.mainProg, 'uAlpha'),
        uUnlit: gl.getUniformLocation(this.mainProg, 'uUnlit'),
        uUseTex: gl.getUniformLocation(this.mainProg, 'uUseTex'),
        uTex: gl.getUniformLocation(this.mainProg, 'uTex'),
        uLightDir: gl.getUniformLocation(this.mainProg, 'uLightDir'),
        uLightColor: gl.getUniformLocation(this.mainProg, 'uLightColor'),
        uSkyColor: gl.getUniformLocation(this.mainProg, 'uSkyColor'),
        uGroundColor: gl.getUniformLocation(this.mainProg, 'uGroundColor'),
        uCamPos: gl.getUniformLocation(this.mainProg, 'uCamPos'),
        uSpecStrength: gl.getUniformLocation(this.mainProg, 'uSpecStrength'),
        uShininess: gl.getUniformLocation(this.mainProg, 'uShininess'),
        uRimStrength: gl.getUniformLocation(this.mainProg, 'uRimStrength'),
        uRimColor: gl.getUniformLocation(this.mainProg, 'uRimColor'),
        uFogColor: gl.getUniformLocation(this.mainProg, 'uFogColor'),
        uFogStart: gl.getUniformLocation(this.mainProg, 'uFogStart'),
        uFogEnd: gl.getUniformLocation(this.mainProg, 'uFogEnd'),
      };

      // Shared geometries
      this.geo = {
        box: buildGeometry(gl, makeBoxData()),
        plane: buildGeometry(gl, makePlaneData()),
        quad: buildGeometry(gl, makeQuadData()),
        cylSide: buildGeometry(gl, makeCylinderSideData(0.5, 0.5, 20)),
        cylCaps: buildGeometry(gl, makeDiscPairData(0.5, 0.5, 20)),
        cylFull: buildGeometry(gl, makeCylinderFullData(0.5, 0.5, 16)),
        stumpSide: buildGeometry(gl, makeCylinderSideData(0.42, 0.58, 16)),
        stumpCaps: buildGeometry(gl, makeDiscPairData(0.42, 0.58, 16)),
        pineTier: buildGeometry(gl, makeScallopedPineData(9, 27)),
        rock: buildGeometry(gl, makeRockData(2.3)),
        rocks: [
          buildGeometry(gl, makeRockData(2.3)),
          buildGeometry(gl, makeRockData(5.1, { w: 0.82, h: 1.5, d: 0.9, rough: 1.25 })),                 // tall chunk
          buildGeometry(gl, makeRockData(7.7, { w: 1.4, h: 0.62, d: 1.2, flatTop: true, rough: 0.9 })),   // flat slab
          buildGeometry(gl, makeRockData(11.3, { lat: 4, lon: 6, rough: 1.5, h: 1.1 })),                  // angular boulder
          buildGeometry(gl, makeRockData(3.9, { lat: 5, lon: 7, w: 1.1, h: 0.8, rough: 1.3 })),           // lumpy mid-size
        ],
        bushTuft: buildGeometry(gl, makeTuftBushData(10)),
        flag: buildGeometry(gl, makeFlagData()),
        mountains: buildGeometry(gl, makeMountainRangeData(180, 32, 1.0, 0)),
        mountainsFar: buildGeometry(gl, makeMountainRangeData(230, 38, 1.48, 1.9)),
        gem: buildGeometry(gl, makeGemData()),
        sharkTooth: buildGeometry(gl, makeSharkToothData()),
        wedge: buildGeometry(gl, makeWedgeData()),
        chevron: buildGeometry(gl, makeChevronData()),
        sphere: buildGeometry(gl, makeSphereData(10, 14)),
        hillR: buildGeometry(gl, makeHillData(66, 220, 18, 54, 1)),
        hillL: buildGeometry(gl, makeHillData(66, 220, 18, 54, -1)),
      };

      this.projMat = Mat4.create();
      this.viewMat = Mat4.create();
      this.vpMat = Mat4.create();
      this.modelMat = Mat4.create();
      this.normalMat = new Float32Array(9);
      this.camPos = [0, 7, 12];
      this.fov = 52 * Math.PI / 180;
      this.width = 1;
      this.height = 1;

      this.env = {
        skyTop: [0.14, 0.64, 0.98],
        skyMid: [0.46, 0.85, 1.0],
        skyHorizon: [0.85, 0.96, 1.0],
        sunColor: [1.0, 0.96, 0.78],
        sunPos: [0.76, 0.84],
        lightDir: [0.42, 0.82, 0.4],
        lightColor: [1.0, 0.97, 0.88],
        skyColor: [0.72, 0.88, 1.0],
        groundColor: [0.46, 0.56, 0.32],
        fogColor: [0.82, 0.95, 1.0],
        fogStart: 42,
        fogEnd: 138,
      };

      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      this.resize();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr || 2);
      const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.width = w;
      this.height = h;
      this.gl.viewport(0, 0, w, h);
    }

    makeRoundBox(w, h, d, r) { return buildGeometry(this.gl, makeRoundBoxData(w, h, d, r)); }
    makeTube(pts, radius) { return buildGeometry(this.gl, makeTubeData(pts, radius)); }
    makeExtrude(pts, halfW, bevelW, bevelScale) { return buildGeometry(this.gl, makeExtrudedProfileData(pts, halfW, bevelW, bevelScale)); }

    createTexture(canvas, repeat = false) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      if (repeat) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      return tex;
    }

    setCamera(ex, ey, ez, cx, cy, cz, fovDeg = 52, rollRad = 0) {
      this.camPos[0] = ex; this.camPos[1] = ey; this.camPos[2] = ez;
      this.fov = fovDeg * Math.PI / 180;
      const aspect = this.width / Math.max(1, this.height);
      Mat4.perspective(this.projMat, this.fov, aspect, 0.35, 240);
      const ux = Math.sin(rollRad), uy = Math.cos(rollRad);
      Mat4.lookAt(this.viewMat, ex, ey, ez, cx, cy, cz, ux, uy, 0);
      Mat4.multiply(this.vpMat, this.projMat, this.viewMat);
    }

    projectToScreen(x, y, z) {
      const m = this.vpMat;
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw <= 0.05) return null;
      const nx = cx / cw;
      const ny = cy / cw;
      return {
        x: (nx * 0.5 + 0.5) * this.canvas.clientWidth,
        y: (0.5 - ny * 0.5) * this.canvas.clientHeight,
        w: cw,
      };
    }

    beginFrame(timeSec = 0) {
      const gl = this.gl;
      this.lastDrawCount = this.drawCount || 0; this.drawCount = 0;
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Draw sky dome first without depth write
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.useProgram(this.skyProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
      gl.enableVertexAttribArray(this.skyLocs.aPos);
      gl.vertexAttribPointer(this.skyLocs.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform3fv(this.skyLocs.uSkyTop, this.env.skyTop);
      gl.uniform3fv(this.skyLocs.uSkyMid, this.env.skyMid);
      gl.uniform3fv(this.skyLocs.uSkyHorizon, this.env.skyHorizon);
      gl.uniform3fv(this.skyLocs.uSunColor, this.env.sunColor);
      gl.uniform2fv(this.skyLocs.uSunPos, this.env.sunPos);
      gl.uniform1f(this.skyLocs.uAspect, this.width / Math.max(1, this.height));
      gl.uniform1f(this.skyLocs.uTime, timeSec);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);

      // Switch to main shader & set frame uniforms
      gl.useProgram(this.mainProg);
      gl.uniformMatrix4fv(this.locs.uProj, false, this.projMat);
      gl.uniformMatrix4fv(this.locs.uView, false, this.viewMat);
      gl.uniform3fv(this.locs.uLightDir, this.env.lightDir);
      gl.uniform3fv(this.locs.uLightColor, this.env.lightColor);
      gl.uniform3fv(this.locs.uSkyColor, this.env.skyColor);
      gl.uniform3fv(this.locs.uGroundColor, this.env.groundColor);
      gl.uniform3fv(this.locs.uCamPos, this.camPos);
      gl.uniform3fv(this.locs.uFogColor, this.env.fogColor);
      gl.uniform1f(this.locs.uFogStart, this.env.fogStart);
      gl.uniform1f(this.locs.uFogEnd, this.env.fogEnd);
      gl.uniform1i(this.locs.uTex, 0);
      gl.enable(gl.CULL_FACE);
      this._boundGeo = null;
      this._blendMode = 'opaque';
    }

    setBlend(mode) {
      if (this._blendMode === mode) return;
      const gl = this.gl;
      this._blendMode = mode;
      if (mode === 'opaque') {
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      } else if (mode === 'alpha') {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
      } else if (mode === 'add') {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
      }
    }

    draw(geo, opts) {
      const gl = this.gl;
      this.drawCount = (this.drawCount || 0) + 1;
      const m = opts.matrix || this.buildMatrix(opts);
      if (!opts.unlit) Mat4.normalFromMat4(this.normalMat, m);

      if (this._boundGeo !== geo) {
        this._boundGeo = geo;
        gl.bindBuffer(gl.ARRAY_BUFFER, geo.posBuf);
        gl.enableVertexAttribArray(this.locs.aPos);
        gl.vertexAttribPointer(this.locs.aPos, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, geo.nrmBuf);
        gl.enableVertexAttribArray(this.locs.aNormal);
        gl.vertexAttribPointer(this.locs.aNormal, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, geo.uvBuf);
        gl.enableVertexAttribArray(this.locs.aUv);
        gl.vertexAttribPointer(this.locs.aUv, 2, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geo.idxBuf);
      }

      if (opts.doubleSided) gl.disable(gl.CULL_FACE);
      else gl.enable(gl.CULL_FACE);

      gl.uniformMatrix4fv(this.locs.uModel, false, m);
      gl.uniformMatrix3fv(this.locs.uNormalMat, false, this.normalMat);

      const c = opts.color || [1, 1, 1];
      gl.uniform3f(this.locs.uColor, c[0], c[1], c[2]);
      const e = opts.emissive || [0, 0, 0];
      gl.uniform3f(this.locs.uEmissive, e[0], e[1], e[2]);
      gl.uniform1f(this.locs.uAlpha, opts.alpha !== undefined ? opts.alpha : 1.0);
      gl.uniform1f(this.locs.uUnlit, opts.unlit ? 1.0 : 0.0);
      gl.uniform1f(this.locs.uSpecStrength, opts.spec !== undefined ? opts.spec : 0.16);
      gl.uniform1f(this.locs.uShininess, opts.shininess !== undefined ? opts.shininess : 22.0);
      gl.uniform1f(this.locs.uRimStrength, opts.rim !== undefined ? opts.rim : 0.18);
      const rc = opts.rimColor || this.env.skyColor;
      gl.uniform3f(this.locs.uRimColor, rc[0], rc[1], rc[2]);

      const uvs = opts.uvScale || [1, 1];
      const uvo = opts.uvOffset || [0, 0];
      gl.uniform2f(this.locs.uUvScale, uvs[0], uvs[1]);
      gl.uniform2f(this.locs.uUvOffset, uvo[0], uvo[1]);

      if (opts.tex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, opts.tex);
        gl.uniform1f(this.locs.uUseTex, 1.0);
      } else {
        gl.uniform1f(this.locs.uUseTex, 0.0);
      }

      gl.drawElements(gl.TRIANGLES, geo.count, gl.UNSIGNED_SHORT, 0);
    }

    buildMatrix(opts, target) {
      const m = target || this.modelMat;
      Mat4.identity(m);
      if (opts.pos) Mat4.translate(m, m, opts.pos[0], opts.pos[1], opts.pos[2]);
      if (opts.ry) Mat4.rotateY(m, m, opts.ry);
      if (opts.rx) Mat4.rotateX(m, m, opts.rx);
      if (opts.rz) Mat4.rotateZ(m, m, opts.rz);
      if (opts.scale) Mat4.scale(m, m, opts.scale[0], opts.scale[1], opts.scale[2]);
      return m;
    }

    drawBillboard(x, y, z, sx, sy, opts) {
      // Face camera cleanly using inverse view upper 3x3
      const m = this.modelMat;
      const v = this.viewMat;
      m[0] = v[0] * sx; m[1] = v[4] * sx; m[2] = v[8] * sx; m[3] = 0;
      m[4] = v[1] * sy; m[5] = v[5] * sy; m[6] = v[9] * sy; m[7] = 0;
      m[8] = v[2];      m[9] = v[6];      m[10] = v[10];     m[11] = 0;
      m[12] = x;        m[13] = y;        m[14] = z;         m[15] = 1;
      if (opts.rot) Mat4.rotateZ(m, m, opts.rot);
      opts.matrix = m;
      opts.doubleSided = true;
      opts.unlit = opts.unlit !== undefined ? opts.unlit : true;
      this.draw(this.geo.quad, opts);
    }

    // Dynamic continuous camera-facing tapered 3D blade slash ribbon (triangle strip!)
    drawRibbon(pts, color, tex, alpha = 0.9, maxWidth = 1.0) {
      if (!pts || pts.length < 2) return;
      const gl = this.gl;
      const n = Math.min(pts.length, 48);
      if (!this._ribbonBuf) {
        this._ribbonBuf = gl.createBuffer();
        this._ribbonNrmBuf = gl.createBuffer();
        this._ribbonUvBuf = gl.createBuffer();
        this._ribbonData = new Float32Array(48 * 2 * 3);
        this._ribbonNrm = new Float32Array(48 * 2 * 3);
        this._ribbonUv = new Float32Array(48 * 2 * 2);
        this._ribbonNrm.fill(0);
      }
      const posArr = this._ribbonData;
      const uvArr = this._ribbonUv;
      const start = pts.length - n;
      const cx = this.camPos[0], cy = this.camPos[1], cz = this.camPos[2];
      let vi = 0, ui = 0;
      for (let i = 0; i < n; i++) {
        const p = pts[start + i];
        const prev = pts[Math.max(start, start + i - 1)];
        const next = pts[Math.min(pts.length - 1, start + i + 1)];
        let tx = next.x - prev.x, ty = next.y - prev.y, tz = next.z - prev.z;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;
        // View vector from point to camera
        let vx = cx - p.x, vy = cy - p.y, vz = cz - p.z;
        const vl = Math.hypot(vx, vy, vz) || 1;
        vx /= vl; vy /= vl; vz /= vl;
        // Side perpendicular = tangent x view
        let sx = ty * vz - tz * vy;
        let sy = tz * vx - tx * vz;
        let sz = tx * vy - ty * vx;
        const sl = Math.hypot(sx, sy, sz) || 1;
        sx /= sl; sy /= sl; sz /= sl;

        const lifeK = p.maxLife ? Math.max(0, Math.min(1, p.life / p.maxLife)) : 1;
        const u = i / Math.max(1, n - 1);
        // Taper sharply to a needle at the tail and flare cleanly toward the spinning blade!
        const w = maxWidth * Math.pow(u, 0.72) * (0.35 + 0.65 * lifeK) * 0.5;
        posArr[vi]     = p.x + sx * w; posArr[vi + 1] = p.y + sy * w; posArr[vi + 2] = p.z + sz * w;
        posArr[vi + 3] = p.x - sx * w; posArr[vi + 4] = p.y - sy * w; posArr[vi + 5] = p.z - sz * w;
        uvArr[ui]     = u; uvArr[ui + 1] = 0;
        uvArr[ui + 2] = u; uvArr[ui + 3] = 1;
        vi += 6; ui += 4;
      }

      this._boundGeo = null;
      gl.disable(gl.CULL_FACE);
      Mat4.identity(this.modelMat);
      gl.uniformMatrix4fv(this.locs.uModel, false, this.modelMat);
      gl.uniform3f(this.locs.uColor, color[0], color[1], color[2]);
      gl.uniform3f(this.locs.uEmissive, 0, 0, 0);
      gl.uniform1f(this.locs.uAlpha, alpha);
      gl.uniform1f(this.locs.uUnlit, 1.0);
      gl.uniform2f(this.locs.uUvScale, 1, 1);
      gl.uniform2f(this.locs.uUvOffset, 0, 0);
      if (tex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1f(this.locs.uUseTex, 1.0);
      } else {
        gl.uniform1f(this.locs.uUseTex, 0.0);
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this._ribbonBuf);
      gl.bufferData(gl.ARRAY_BUFFER, posArr.subarray(0, n * 6), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.locs.aPos);
      gl.vertexAttribPointer(this.locs.aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this._ribbonNrmBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this._ribbonNrm.subarray(0, n * 6), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.locs.aNormal);
      gl.vertexAttribPointer(this.locs.aNormal, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this._ribbonUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, uvArr.subarray(0, n * 4), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.locs.aUv);
      gl.vertexAttribPointer(this.locs.aUv, 2, gl.FLOAT, false, 0, 0);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2);
      gl.enable(gl.CULL_FACE);
    }
  }

  window.Mat4 = Mat4;
  window.Engine3D = Engine3D;
  window.sampleHillHeight = sampleHillHeight;
})();
