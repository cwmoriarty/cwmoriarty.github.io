// WebGL2 Multi-Era Renderer: 1990 EGA 16 (32^3 CIE-Lab 3D-LUT) | 1995 DOS VGA Mode 13h | HD Remaster
import { TEX_SIZE, TEX_COUNT, generateTextureAtlasArrays } from './textures.js';

const SKY_VS = `#version 300 es
precision highp float;
out vec2 vNdc;
void main() {
  vec2 pos[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  gl_Position = vec4(pos[gl_VertexID], 0.9999, 1.0);
  vNdc = pos[gl_VertexID];
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec4 uCameraPos;
uniform vec4 uCameraDir;   // xyz, mode (0=EGA,1=VGA,2=HD)
uniform vec4 uCameraRight; // xyz, aspect
uniform vec4 uCameraUp;    // xyz, tanHalfFov
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  int mode = int(uCameraDir.w + 0.5);
  bool isEGA = (mode == 0);
  bool isVGA = (mode == 1);
  vec3 ray = normalize(
    uCameraDir.xyz
    + uCameraRight.xyz * (vNdc.x * uCameraRight.w * uCameraUp.w)
    + uCameraUp.xyz * (vNdc.y * uCameraUp.w)
  );
  float h = clamp(ray.y, -0.35, 1.0);
  float time = uCameraPos.w;

  vec3 zenith = isEGA ? vec3(0.0, 0.0, 0.35) : (isVGA ? vec3(0.02, 0.02, 0.19) : vec3(0.03, 0.02, 0.11));
  vec3 midSky = isEGA ? vec3(0.28, 0.06, 0.45) : (isVGA ? vec3(0.18, 0.06, 0.34) : vec3(0.14, 0.05, 0.28));
  vec3 horizon = isEGA ? vec3(0.85, 0.25, 0.35) : (isVGA ? vec3(0.92, 0.35, 0.24) : vec3(0.88, 0.32, 0.22));
  vec3 col = mix(midSky, zenith, smoothstep(0.05, 0.65, h));
  col = mix(horizon, col, smoothstep(-0.04, 0.22, h));

  if (h > 0.06) {
    float az = atan(ray.x, -ray.z);
    vec2 starUV = vec2(az * 24.0, ray.y * 56.0);
    vec2 cell = floor(starUV);
    vec2 f = fract(starUV) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.965) {
      float twinkle = 0.72 + 0.28 * sin(time * (2.5 + rnd * 6.0) + rnd * 40.0);
      col += vec3(0.85, 0.92, 1.0) * smoothstep(0.16, 0.02, length(f)) * smoothstep(0.06, 0.22, h) * twinkle;
    }
  }

  vec3 planetDir = normalize(vec3(0.18, 0.22, -0.96));
  float pDot = dot(ray, planetDir);
  if (pDot > 0.0) {
    vec3 pRight = normalize(cross(planetDir, vec3(0.0, 1.0, 0.0)));
    vec3 pUp = cross(pRight, planetDir);
    vec3 rel = ray - planetDir * pDot;
    vec2 pCoord = vec2(dot(rel, pRight), dot(rel, pUp));
    float cR = 0.9135, sR = 0.4067;
    vec2 rCoord = vec2(pCoord.x * cR - pCoord.y * sR, (pCoord.x * sR + pCoord.y * cR) * 3.4);
    float ringDist = length(rCoord);
    float planetRad = 0.145;
    float pDist = length(pCoord);
    bool behind = pDist < planetRad;
    if (!behind && ringDist > planetRad * 1.25 && ringDist < planetRad * 2.35 && rCoord.y > 0.0) {
      float bands = 0.55 + 0.45 * sin(ringDist * 140.0);
      float mask = smoothstep(planetRad * 1.25, planetRad * 1.38, ringDist) * smoothstep(planetRad * 2.35, planetRad * 2.18, ringDist);
      col = mix(col, vec3(0.95, 0.72, 0.48) * bands, mask * 0.65);
    }
    if (behind) {
      vec2 pn = pCoord / planetRad;
      float pz = sqrt(max(0.0, 1.0 - dot(pn, pn)));
      vec3 surfN = normalize(vec3(pn.x, pn.y, pz));
      float ndl = max(0.0, dot(surfN, normalize(vec3(-0.55, 0.48, 0.68))));
      float bands = 0.5 + 0.5 * sin(pn.y * 16.0 + sin(pn.x * 4.0) * 0.6);
      vec3 gasCol = mix(vec3(0.42, 0.16, 0.48), vec3(0.96, 0.54, 0.28), bands);
      col = gasCol * (0.12 + 0.92 * ndl) + vec3(0.35, 0.72, 1.0) * pow(1.0 - pz, 2.8) * 0.55;
    }
    if (ringDist > planetRad * 1.25 && ringDist < planetRad * 2.35 && rCoord.y <= 0.0) {
      float bands = 0.58 + 0.42 * sin(ringDist * 140.0);
      float mask = smoothstep(planetRad * 1.25, planetRad * 1.38, ringDist) * smoothstep(planetRad * 2.35, planetRad * 2.18, ringDist);
      col = mix(col, vec3(1.0, 0.78, 0.52) * bands, mask * 0.78);
    }
    col += vec3(0.85, 0.42, 0.65) * exp(-max(0.0, pDist - planetRad) * 9.0) * 0.24;
  }

  float az = atan(ray.x, -ray.z);
  float ridge = 0.025 + 0.035 * sin(az * 7.0) + 0.02 * sin(az * 17.0 + 1.4) + 0.01 * cos(az * 31.0);
  if (h < ridge) {
    col = mix(vec3(0.06, 0.03, 0.10), col, smoothstep(ridge - 0.012, ridge, h));
  }
  fragColor = vec4(col, 1.0);
}`;

const WORLD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aColor;
layout(location = 4) in float aTexIndex;
layout(location = 5) in float aEmissive;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out vec4 vColor;
out float vTexIndex;
out float vEmissive;

void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
  vWorldPos = aPos;
  vNormal = normalize(aNormal);
  vUv = aUv;
  vColor = aColor;
  vTexIndex = aTexIndex;
  vEmissive = aEmissive;
}`;

const WORLD_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in vec4 vColor;
in float vTexIndex;
in float vEmissive;

uniform sampler2DArray uAlbedoNearest;
uniform sampler2DArray uAlbedoLinear;
uniform sampler2DArray uSurfaceNearest;
uniform sampler2DArray uSurfaceLinear;

uniform vec4 uCameraPos; // xyz, time
uniform vec4 uCameraDir; // xyz, renderMode (0=EGA, 1=VGA, 2=HD)
uniform vec4 uFogColor;  // rgb, density
uniform int uLightCount;
uniform vec4 uLightPosRad[12];
uniform vec4 uLightColInt[12];

out vec4 fragColor;

void main() {
  int mode = int(uCameraDir.w + 0.5);
  bool isEGA = (mode == 0);
  bool isVGA = (mode == 1);
  bool isHD  = (mode >= 2);
  int slice = int(floor(max(0.0, vTexIndex + 0.5)));
  float layer = float(slice);
  float time = uCameraPos.w;

  vec2 uv = vUv;
  float animPulse = 1.0;
  if (slice == 9) {
    uv.y -= time * 2.4;
    animPulse = 1.05 + 0.25 * sin(time * 10.0);
  } else if (slice == 6) {
    uv += vec2(sin(time * 0.35 + vUv.y * 3.0) * 0.06, time * 0.09);
    animPulse = 0.92 + 0.22 * sin(time * 3.2 + vWorldPos.x * 0.2);
  } else if (slice == 5) {
    uv.y -= time * 0.45;
    animPulse = 0.90 + 0.25 * sin(time * 6.5 + vUv.x * 6.0);
  } else if (slice == 7) {
    animPulse = 0.90 + 0.32 * sin(time * 8.0);
  }

  vec4 texel = isHD
    ? texture(uAlbedoLinear, vec3(uv, layer))
    : texture(uAlbedoNearest, vec3(uv, layer));

  vec4 surf = isHD
    ? texture(uSurfaceLinear, vec3(uv, layer))
    : texture(uSurfaceNearest, vec3(uv, layer));

  float heightVal = surf.r;
  float specMask = surf.g;
  float texEmissive = surf.b;

  vec3 toCam = uCameraPos.xyz - vWorldPos;
  float dist = length(toCam);
  vec3 V = dist > 0.0001 ? (toCam / dist) : vec3(0.0, 0.0, 1.0);
  vec3 N = normalize(vNormal);

  if (isHD) {
    float dhx = dFdx(heightVal);
    float dhy = dFdy(heightVal);
    vec3 dpx = dFdx(vWorldPos);
    vec3 dpy = dFdy(vWorldPos);
    vec3 r1 = cross(dpy, N);
    vec3 r2 = cross(N, dpx);
    float det = dot(dpx, r1);
    if (abs(det) > 1e-6) {
      vec3 surfGrad = (dhx * r1 + dhy * r2) / det;
      float gLen = length(surfGrad);
      if (gLen > 8.0) surfGrad *= (8.0 / gLen);
      N = normalize(N - surfGrad * 0.14);
    }
  }

  bool isCanyon = uFogColor.w < 0.01;
  vec3 baseColor = texel.rgb * vColor.rgb;
  float hemi = N.y * 0.5 + 0.5;
  vec3 hemiTint = isCanyon
    ? mix(vec3(0.62, 0.38, 0.42), vec3(0.60, 0.68, 0.96), hemi)
    : mix(vec3(0.45, 0.32, 0.28), vec3(0.42, 0.52, 0.68), hemi);
  float ambientStrength = isCanyon
    ? (isEGA ? 0.65 : (isVGA ? 0.62 : 0.60))
    : (isEGA ? 0.38 : (isVGA ? 0.32 : 0.28));
  vec3 lit = baseColor * hemiTint * ambientStrength;

  float headSpot = max(0.0, dot(-V, normalize(uCameraDir.xyz)));
  float cone = pow(headSpot, isHD ? 3.5 : (isVGA ? 2.8 : 2.2));
  float headAtten = 1.0 / (1.0 + 0.011 * dist + 0.0020 * dist * dist);
  float ndv = max(0.0, dot(N, V));
  float headPower = (0.35 + 1.50 * cone) * headAtten * (0.35 + 0.65 * ndv);
  lit += baseColor * vec3(1.0, 0.96, 0.90) * headPower;

  if (isHD) {
    lit += vec3(0.86, 0.93, 1.0) * pow(ndv, 32.0) * specMask * headPower * 0.85;
    for (int i = 0; i < 12; i++) {
      if (i >= uLightCount) break;
      vec3 lp = uLightPosRad[i].xyz;
      float rad = max(1.0, uLightPosRad[i].w);
      vec3 Lvec = lp - vWorldPos;
      float ld = length(Lvec);
      if (ld < rad) {
        vec3 L = Lvec / max(ld, 0.001);
        float att = 1.0 - (ld / rad);
        att = att * att * uLightColInt[i].w;
        float ndl = max(0.0, dot(N, L));
        vec3 lc = uLightColInt[i].rgb;
        lit += baseColor * lc * (ndl * 0.85 + 0.15) * att;
        vec3 H = normalize(L + V);
        lit += lc * pow(max(0.0, dot(N, H)), 28.0) * specMask * att * 0.55;
      }
    }
  } else if (isVGA) {
    lit += vec3(0.95, 0.96, 1.0) * pow(ndv, 18.0) * specMask * headPower * 0.42;
    for (int i = 0; i < 6; i++) {
      if (i >= uLightCount) break;
      vec3 lp = uLightPosRad[i].xyz;
      float rad = max(1.0, uLightPosRad[i].w);
      vec3 Lvec = lp - vWorldPos;
      float ld = length(Lvec);
      if (ld < rad) {
        vec3 L = Lvec / max(ld, 0.001);
        float att = 1.0 - (ld / rad);
        att = att * att * uLightColInt[i].w;
        lit += baseColor * uLightColInt[i].rgb * (max(0.0, dot(N, L)) * 0.78 + 0.22) * att;
      }
    }
  } else {
    for (int i = 0; i < 4; i++) {
      if (i >= uLightCount) break;
      vec3 lp = uLightPosRad[i].xyz;
      float rad = max(1.0, uLightPosRad[i].w);
      vec3 Lvec = lp - vWorldPos;
      float ld = length(Lvec);
      if (ld < rad) {
        float att = pow(1.0 - ld / rad, 1.5) * uLightColInt[i].w;
        lit += baseColor * uLightColInt[i].rgb * att * 0.9;
      }
    }
  }

  float totalEmissive = max(vEmissive, texEmissive) * animPulse;
  lit += texel.rgb * vColor.rgb * totalEmissive * (isHD ? 1.40 : (isVGA ? 1.15 : 0.98));

  float fogFactor = clamp(1.0 - exp(-pow(dist * uFogColor.w, isHD ? 1.45 : (isVGA ? 1.28 : 1.15))), 0.0, 0.94);
  if (isVGA) {
    fogFactor = floor(fogFactor * 12.0 + 0.5) / 12.0;
  }
  vec3 finalRGB = mix(lit, uFogColor.rgb, fogFactor);
  fragColor = vec4(finalRGB, texel.a * vColor.a);
}`;

const POST_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  vec2 uv[3]  = vec2[3](vec2(0.0, 0.0), vec2(2.0, 0.0), vec2(0.0, 2.0));
  gl_Position = vec4(pos[gl_VertexID], 0.0, 1.0);
  vUv = uv[gl_VertexID];
}`;

const POST_FS = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv;
uniform sampler2D uSceneTex;
uniform sampler3D uEgaLUT;
uniform vec2 uSrcSize;
uniform vec4 uCameraDir;   // w = renderMode (0=EGA, 1=VGA, 2=HD)
uniform vec4 uFlashTint;   // x=damage, y=pickup, z=boost, w=scanlines

out vec4 fragColor;

const float BAYER[16] = float[16](
  -0.46875,  0.03125, -0.34375,  0.15625,
   0.28125, -0.21875,  0.40625, -0.09375,
  -0.28125,  0.21875, -0.40625,  0.09375,
   0.46875, -0.03125,  0.34375, -0.15625
);

void main() {
  int mode = int(uCameraDir.w + 0.5);
  bool isVGA = (mode == 1);
  bool isHD  = (mode >= 2);
  vec2 uv = vUv;
  vec2 cen = uv - 0.5;
  float r2 = dot(cen, cen);
  if (uFlashTint.z > 0.01) {
    uv = 0.5 + cen * (1.0 - uFlashTint.z * 0.06 * r2);
  }

  vec3 col;
  if (isHD) {
    vec3 center = texture(uSceneTex, uv).rgb;
    vec2 texel = 1.0 / max(uSrcSize, vec2(1.0));
    vec3 bloom = vec3(0.0);
    vec2 offs[4] = vec2[4](vec2(2.5,2.5), vec2(-2.5,2.5), vec2(2.5,-2.5), vec2(-2.5,-2.5));
    for (int i = 0; i < 4; i++) {
      vec3 s = texture(uSceneTex, clamp(uv + offs[i] * texel * 2.4, 0.0, 1.0)).rgb;
      float lum = dot(s, vec3(0.299, 0.587, 0.114));
      bloom += max(s - 0.70, 0.0) * smoothstep(0.62, 1.28, lum);
    }
    col = center + bloom * 0.36;
    col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
    col *= 1.0 - r2 * 0.35;
  } else if (isVGA) {
    ivec2 vpix = ivec2(floor(uv * uSrcSize));
    float bayer = BAYER[(vpix.y & 3) * 4 + (vpix.x & 3)];
    vec2 texel = 1.0 / max(uSrcSize, vec2(1.0));
    vec3 raw = texture(uSceneTex, uv).rgb;
    vec3 lS = texture(uSceneTex, clamp(uv - vec2(texel.x, 0.0), 0.0, 1.0)).rgb;
    vec3 rS = texture(uSceneTex, clamp(uv + vec2(texel.x, 0.0), 0.0, 1.0)).rgb;
    raw = clamp(raw + (max(lS - 0.72, 0.0) + max(rS - 0.72, 0.0)) * 0.22, 0.0, 1.0);
    vec3 q = floor(clamp(raw + bayer * 0.036, 0.0, 1.0) * 26.0 + 0.5) / 26.0;
    col = pow(clamp(q, 0.0, 1.0), vec3(0.97, 0.98, 1.01));
  } else {
    // 100x faster 1-fetch 32^3 CIE-Lab EGA 3D LUT quantization!
    ivec2 vpix = ivec2(floor(uv * uSrcSize));
    float dither = BAYER[(vpix.y & 3) * 4 + (vpix.x & 3)] * 0.24;
    vec3 target = clamp(texture(uSceneTex, uv).rgb + dither, 0.0, 1.0);
    col = texture(uEgaLUT, (target * 31.0 + 0.5) / 32.0).rgb;
  }

  col = mix(col, vec3(1.0, 0.15, 0.10), clamp(uFlashTint.x, 0.0, 0.65));
  col = mix(col, vec3(0.18, 0.95, 1.0), clamp(uFlashTint.y, 0.0, 0.45));

  if (uFlashTint.w > 0.5) {
    float scan = sin(uv.y * (isHD ? 720.0 : 400.0) * 3.14159265);
    float depth = isHD ? 0.06 : (isVGA ? 0.10 : 0.09);
    col *= ((1.0 - depth) + depth * scan);
    if (!isHD) col *= (1.0 - r2 * 0.22);
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const EGA_PALETTE = [
  [0.000, 0.000, 0.000], [0.000, 0.000, 0.667], [0.000, 0.667, 0.000], [0.000, 0.667, 0.667],
  [0.667, 0.000, 0.000], [0.667, 0.000, 0.667], [0.667, 0.333, 0.000], [0.667, 0.667, 0.667],
  [0.333, 0.333, 0.333], [0.333, 0.333, 1.000], [0.333, 1.000, 0.333], [0.333, 1.000, 1.000],
  [1.000, 0.333, 0.333], [1.000, 0.333, 1.000], [1.000, 1.000, 0.333], [1.000, 1.000, 1.000],
];

function buildEGALUT32() {
  const N = 32;
  const srgbLin = (c) => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const labF = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const toLab = (r, g, b) => {
    const lr = srgbLin(r), lg = srgbLin(g), lb = srgbLin(b);
    const fx = labF((lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375) / 0.95047);
    const fy = labF(lr * 0.2126729 + lg * 0.7151522 + lb * 0.0721750);
    const fz = labF((lr * 0.0193339 + lg * 0.1191920 + lb * 0.9503041) / 1.08883);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  };
  const palLab = EGA_PALETTE.map(([r, g, b]) => toLab(r, g, b));
  const palBytes = EGA_PALETTE.map(([r, g, b]) => [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]);
  const out = new Uint8Array(N * N * N * 4);
  const inv = 1 / (N - 1);
  let ptr = 0;
  for (let bi = 0; bi < N; bi++) {
    for (let gi = 0; gi < N; gi++) {
      for (let ri = 0; ri < N; ri++) {
        const [l0, a0, b0] = toLab(ri * inv, gi * inv, bi * inv);
        let best = 0, bestD = 1e9;
        for (let p = 0; p < 16; p++) {
          const dl = l0 - palLab[p][0], da = a0 - palLab[p][1], db = b0 - palLab[p][2];
          const d = dl * dl + da * da + db * db;
          if (d < bestD) { bestD = d; best = p; }
        }
        out[ptr++] = palBytes[best][0];
        out[ptr++] = palBytes[best][1];
        out[ptr++] = palBytes[best][2];
        out[ptr++] = 255;
      }
    }
  }
  return out;
}

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) || 'Shader compile failed');
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(p) || 'Program link failed');
  }
  return p;
}

function perspectiveMat(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / Math.max(aspect, 0.01), 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, (2 * far * near) * nf, 0,
  ]);
}

function lookAtMat(eye, fwd, up) {
  const z = [-fwd[0], -fwd[1], -fwd[2]];
  const zl = Math.hypot(z[0], z[1], z[2]) || 1;
  z[0]/=zl; z[1]/=zl; z[2]/=zl;
  const x = [up[1]*z[2]-up[2]*z[1], up[2]*z[0]-up[0]*z[2], up[0]*z[1]-up[1]*z[0]];
  const xl = Math.hypot(x[0], x[1], x[2]) || 1;
  x[0]/=xl; x[1]/=xl; x[2]/=xl;
  const y = [z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0]];
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -(x[0]*eye[0]+x[1]*eye[1]+x[2]*eye[2]),
    -(y[0]*eye[0]+y[1]*eye[1]+y[2]*eye[2]),
    -(z[0]*eye[0]+z[1]*eye[1]+z[2]*eye[2]),
    1,
  ]);
}

function mulMat4(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c*4+r] = a[0*4+r]*b[c*4+0] + a[1*4+r]*b[c*4+1] + a[2*4+r]*b[c*4+2] + a[3*4+r]*b[c*4+3];
    }
  }
  return out;
}

export class WebGLRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;

    this.skyProg = createProgram(gl, SKY_VS, SKY_FS);
    this.worldProg = createProgram(gl, WORLD_VS, WORLD_FS);
    this.postProg = createProgram(gl, POST_VS, POST_FS);

    // Cache all uniform locations once (zero per-frame lookup overhead)
    this.uSky = {
      cameraPos: gl.getUniformLocation(this.skyProg, 'uCameraPos'),
      cameraDir: gl.getUniformLocation(this.skyProg, 'uCameraDir'),
      cameraRight: gl.getUniformLocation(this.skyProg, 'uCameraRight'),
      cameraUp: gl.getUniformLocation(this.skyProg, 'uCameraUp'),
    };
    this.uWorld = {
      viewProj: gl.getUniformLocation(this.worldProg, 'uViewProj'),
      cameraPos: gl.getUniformLocation(this.worldProg, 'uCameraPos'),
      cameraDir: gl.getUniformLocation(this.worldProg, 'uCameraDir'),
      fogColor: gl.getUniformLocation(this.worldProg, 'uFogColor'),
      lightCount: gl.getUniformLocation(this.worldProg, 'uLightCount'),
      lightPosRad: gl.getUniformLocation(this.worldProg, 'uLightPosRad'),
      lightColInt: gl.getUniformLocation(this.worldProg, 'uLightColInt'),
      albedoNearest: gl.getUniformLocation(this.worldProg, 'uAlbedoNearest'),
      albedoLinear: gl.getUniformLocation(this.worldProg, 'uAlbedoLinear'),
      surfaceNearest: gl.getUniformLocation(this.worldProg, 'uSurfaceNearest'),
      surfaceLinear: gl.getUniformLocation(this.worldProg, 'uSurfaceLinear'),
    };
    this.uPost = {
      sceneTex: gl.getUniformLocation(this.postProg, 'uSceneTex'),
      egaLUT: gl.getUniformLocation(this.postProg, 'uEgaLUT'),
      srcSize: gl.getUniformLocation(this.postProg, 'uSrcSize'),
      cameraDir: gl.getUniformLocation(this.postProg, 'uCameraDir'),
      flashTint: gl.getUniformLocation(this.postProg, 'uFlashTint'),
    };

    this.lightPosRadBuf = new Float32Array(48);
    this.lightColIntBuf = new Float32Array(48);

    this.initTextures();
    this.initBuffers();
    this.fbo = null;
    this.fboTex = null;
    this.fboDepth = null;
    this.fboW = 0;
    this.fboH = 0;
    this.staticKey = -1;
    this.staticCount = 0;
  }

  initTextures() {
    const gl = this.gl;
    const { albedoAll, surfaceAll } = generateTextureAtlasArrays();
    const makeArrayTex = (data, nearest) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TEX_SIZE, TEX_SIZE, TEX_COUNT, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
      if (!nearest) gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      return tex;
    };
    this.albedoNearest = makeArrayTex(albedoAll, true);
    this.albedoLinear = makeArrayTex(albedoAll, false);
    this.surfaceNearest = makeArrayTex(surfaceAll, true);
    this.surfaceLinear = makeArrayTex(surfaceAll, false);

    // Precomputed 32x32x32 CIE-Lab EGA 3D LUT texture
    const lutData = buildEGALUT32();
    this.egaLUTTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, this.egaLUTTex);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 32, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, lutData);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  }

  initBuffers() {
    const gl = this.gl;
    const setupVAO = () => {
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const stride = 14 * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 48);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, stride, 52);
      return { vao, vbo };
    };
    this.staticMesh = setupVAO();
    this.dynamicMesh = setupVAO();
    this.postVao = gl.createVertexArray();
  }

  ensureFBO(w, h, mode) {
    const gl = this.gl;
    const aspect = w / Math.max(h, 1);
    const isRetro = mode < 2;
    const targetW = isRetro ? Math.max(240, Math.round(200 * aspect)) : w;
    const targetH = isRetro ? 200 : h;
    if (this.fbo && this.fboW === targetW && this.fboH === targetH) return;

    this.fboW = targetW;
    this.fboH = targetH;
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.fboTex) gl.deleteTexture(this.fboTex);
    if (this.fboDepth) gl.deleteRenderbuffer(this.fboDepth);

    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);

    this.fboTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, targetW, targetH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);

    this.fboDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.fboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, targetW, targetH);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.fboDepth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(game) {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const dw = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const dh = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== dw || this.canvas.height !== dh) {
      this.canvas.width = dw;
      this.canvas.height = dh;
    }

    this.ensureFBO(dw, dh, game.renderMode);

    const staticInfo = game.getCurrentStaticMesh();
    if (staticInfo.key !== this.staticKey) {
      this.staticKey = staticInfo.key;
      this.staticCount = staticInfo.data.length / 14;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.staticMesh.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, staticInfo.data, gl.STATIC_DRAW);
    }

    const dynData = game.buildDynamicVertices();
    const dynCount = dynData.length / 14;
    if (dynCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamicMesh.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, dynData, gl.DYNAMIC_DRAW);
    }

    const isCanyon = game.stage === 'title' || game.stage === 'wipeout' || game.stage === 'portal';
    const fogRGB = isCanyon
      ? (game.renderMode === 0 ? [0.0, 0.0, 0.35] : (game.renderMode === 1 ? [0.08, 0.04, 0.18] : [0.09, 0.05, 0.16]))
      : (game.renderMode === 0 ? [0.0, 0.0, 0.0] : (game.renderMode === 1 ? [0.015, 0.02, 0.035] : [0.02, 0.03, 0.05]));
    const fogDens = isCanyon ? 0.0046 : 0.0155;

    const aspect = dw / Math.max(dh, 1);
    const boostFOV = (game.stage === 'wipeout' && game.trackBoostTimer > 0) ? 0.16 : 0;
    const fovY = 1.15 + boostFOV;
    const proj = perspectiveMat(fovY, aspect, 0.2, 480);
    const fwd = game.forwardVec, right = game.rightVec, up = game.upVec;
    const view = lookAtMat(game.position, fwd, up);
    const vp = mulMat4(proj, view);

    // Pass 1: Sky + World into FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.fboW, this.fboH);
    gl.clearColor(fogRGB[0], fogRGB[1], fogRGB[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (isCanyon) {
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.skyProg);
      gl.uniform4f(this.uSky.cameraPos, game.position[0], game.position[1], game.position[2], game.elapsed);
      gl.uniform4f(this.uSky.cameraDir, fwd[0], fwd[1], fwd[2], game.renderMode);
      gl.uniform4f(this.uSky.cameraRight, right[0], right[1], right[2], aspect);
      gl.uniform4f(this.uSky.cameraUp, up[0], up[1], up[2], Math.tan(fovY * 0.5));
      gl.bindVertexArray(this.postVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.worldProg);
    gl.uniformMatrix4fv(this.uWorld.viewProj, false, vp);
    gl.uniform4f(this.uWorld.cameraPos, game.position[0], game.position[1], game.position[2], game.elapsed);
    gl.uniform4f(this.uWorld.cameraDir, fwd[0], fwd[1], fwd[2], game.renderMode);
    gl.uniform4f(this.uWorld.fogColor, fogRGB[0], fogRGB[1], fogRGB[2], fogDens);

    const lights = game.gatherDynamicLights();
    const lCount = Math.min(lights.length, 12);
    gl.uniform1i(this.uWorld.lightCount, lCount);
    for (let i = 0; i < lCount; i++) {
      const l = lights[i];
      this.lightPosRadBuf[i*4] = l.pos[0]; this.lightPosRadBuf[i*4+1] = l.pos[1]; this.lightPosRadBuf[i*4+2] = l.pos[2]; this.lightPosRadBuf[i*4+3] = l.radius;
      this.lightColIntBuf[i*4] = l.color[0]; this.lightColIntBuf[i*4+1] = l.color[1]; this.lightColIntBuf[i*4+2] = l.color[2]; this.lightColIntBuf[i*4+3] = l.intensity;
    }
    gl.uniform4fv(this.uWorld.lightPosRad, this.lightPosRadBuf);
    gl.uniform4fv(this.uWorld.lightColInt, this.lightColIntBuf);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.albedoNearest);
    gl.uniform1i(this.uWorld.albedoNearest, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.albedoLinear);
    gl.uniform1i(this.uWorld.albedoLinear, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.surfaceNearest);
    gl.uniform1i(this.uWorld.surfaceNearest, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.surfaceLinear);
    gl.uniform1i(this.uWorld.surfaceLinear, 3);

    gl.bindVertexArray(this.staticMesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.staticCount);
    if (dynCount > 0) {
      gl.bindVertexArray(this.dynamicMesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, dynCount);
    }

    // Pass 2: 3D-LUT EGA | 1995 DOS VGA Mode 13h | HD Bloom + ACES Post
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, dw, dh);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.postProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    const isRetro = game.renderMode < 2;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, isRetro ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, isRetro ? gl.NEAREST : gl.LINEAR);
    gl.uniform1i(this.uPost.sceneTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.egaLUTTex);
    gl.uniform1i(this.uPost.egaLUT, 1);

    gl.uniform2f(this.uPost.srcSize, this.fboW, this.fboH);
    gl.uniform4f(this.uPost.cameraDir, fwd[0], fwd[1], fwd[2], game.renderMode);
    gl.uniform4f(this.uPost.flashTint,
      game.damageFlash, game.pickupFlash, game.trackBoostTimer > 0 ? 1 : 0, game.crtScanlines ? 1 : 0);

    gl.bindVertexArray(this.postVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
