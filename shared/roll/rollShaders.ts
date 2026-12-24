/** Lengths are page pixels, with y pointing up. Colours are written as final sRGB values. */
const paperPath = /* glsl */`
  uniform float uLine, uSpool, uRadius;
  // Height along the paper of a point on the page. Over the spool the paper bends away from the eye.
  float alongPaper(float y) {
    if (y <= uSpool) return y - uLine;
    return uSpool - uLine + uRadius * asin(min(1., (y - uSpool) / uRadius));
  }
  float onPage(float along) {
    float past = along - (uSpool - uLine);
    return past <= 0. ? uLine + along : uSpool + uRadius * sin(min(past / uRadius, 1.5708));
  }
  float turned(float y) { return asin(clamp((y - uSpool) / uRadius, 0., 1.)); }`

const flatVertex = /* glsl */`
  varying vec2 vAt;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    vAt = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`

export const paperShader = {
  vertexShader: flatVertex,
  fragmentShader: /* glsl */`
    uniform float uScroll, uUnit, uBeat, uDay, uBars, uTile;
    uniform vec2 uPaperSpan;
    uniform sampler2D uFibres, uRelief;
    varying vec2 vAt;
    ${paperPath}
    void main() {
      float along = alongPaper(vAt.y);
      float side = vAt.x - uPaperSpan.x;
      float inset = min(side, uPaperSpan.y - side);
      vec2 at = vec2(side, along + uScroll) / uTile;
      vec3 fibres = texture2D(uFibres, at).rgb;
      vec3 relief = texture2D(uRelief, at).rgb;
      // Years of guiding have worn both edges a little.
      float wear = texture2D(uRelief, vec2(.31, at.y * .5)).b * 2.4;
      float cover = smoothstep(wear, wear + 1.1, inset);

      vec3 day = mix(vec3(.906, .851, .741), fibres, .3);
      day *= 1. + (relief.x - .5) * .12 + (relief.y - .5) * .12;

      // A lamp stands behind the sheet. Thick fibres let less of it through.
      float up = clamp((vAt.y - uLine) / (uSpool - uLine), 0., 1.);
      float across = abs(side / uPaperSpan.y - .5) * 2.;
      float turn = turned(vAt.y);
      float lamp = exp(-pow(across * 1.1, 2.) - pow((up - .34) * 1.6, 2.)) * (1. - smoothstep(0., .5, turn));
      vec3 night = mix(vec3(.135, .11, .089), vec3(.505, .405, .295), lamp);
      night *= .62 + .46 * dot(fibres, vec3(.4, .4, .2)) / .8;

      vec3 color = mix(night, day, uDay);
      color *= cos(turn - .28) / .961;
      float line = abs(fract((along / uUnit + uBeat) / 4. + .5) - .5) * 4. * uUnit;
      color *= 1. - mix(.34, .2, uDay) * (1. - smoothstep(.4, 1.3, line)) * uBars * step(.012, inset / uPaperSpan.y);
      // It slides in behind the bar.
      color *= mix(.62, 1., smoothstep(-2., 13., vAt.y - uLine));
      color *= mix(.86, 1., smoothstep(0., 16., inset));
      gl_FragColor = vec4(color * cover, cover);
    }`,
}

/** The sheet hangs a hand's width in front of the wall. */
export const shadowShader = {
  vertexShader: flatVertex,
  fragmentShader: /* glsl */`
    uniform vec2 uPaperSpan;
    uniform float uDay, uLine, uSpool;
    varying vec2 vAt;
    void main() {
      vec2 middle = vec2(uPaperSpan.x + uPaperSpan.y / 2. - 7., (uLine + uSpool) / 2. - 12.);
      vec2 reach = abs(vAt - middle) - vec2(uPaperSpan.y / 2. - 14., (uSpool - uLine) / 2.);
      float away = length(max(reach, 0.)) + min(max(reach.x, reach.y), 0.);
      float dark = (1. - smoothstep(-6., 44., away)) * mix(.55, .3, uDay);
      gl_FragColor = vec4(vec3(.09, .05, .03) * dark * uDay, dark);
    }`,
}

const punchedVertex = /* glsl */`
  attribute vec4 aSpan;
  attribute float aHand, aHidden;
  uniform float uBeat, uUnit, uPad, uGap;
  uniform vec2 uKeys;
  varying vec2 vAt, vCentre, vHalf;
  varying float vHand, vOn, vAge, vKey;
  ${paperPath}
  void main() {
    vKey = uKeys.y / 52.;
    float low = (aSpan.y - uBeat) * uUnit;
    float high = max((aSpan.z - uBeat - uGap) * uUnit, low + aSpan.w * vKey * 2.);
    vHalf = vec2(aSpan.w * vKey, (high - low) / 2.);
    vCentre = vec2(uKeys.x + aSpan.x * vKey, (high + low) / 2.);
    float pad = uPad * vKey;
    vec2 at = vec2(vCentre.x + position.x * (vHalf.x + pad), onPage(mix(low - pad, high + pad, position.y)));
    vHand = aHand;
    vOn = step(aSpan.y, uBeat) * step(uBeat, aSpan.z);
    vAge = uBeat - aSpan.y;
    vAt = at;
    gl_Position = aHidden > .5 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(at, 0., 1.);
  }`
const pill = /* glsl */`
  float pill(vec2 p, vec2 b) { vec2 d = abs(p) - b + b.x; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - b.x; }`

export const holeShader = {
  vertexShader: punchedVertex,
  fragmentShader: /* glsl */`
    uniform float uDay, uLight;
    varying vec2 vAt, vCentre, vHalf;
    varying float vHand, vOn;
    ${paperPath}
    ${pill}
    void main() {
      if (vAt.y < uLine) discard;
      vec2 p = vec2(vAt.x, alongPaper(vAt.y)) - vCentre;
      float d = pill(p, vHalf);
      float cover = 1. - smoothstep(-.6, .6, d);
      float turn = turned(vAt.y);

      // By day the hole is a small well. The light comes from the upper right, so that wall stays dark.
      float shaded = smoothstep(-3.4, .4, pill(p - vec2(-1.7, -2.4), vHalf));
      float cut = smoothstep(-2.1, -.7, d) * (1. - shaded);
      vec3 well = mix(vec3(.43, .225, .06), vec3(.335, .105, .2), vHand);
      well = mix(well, mix(vec3(.93, .5, .1), vec3(.78, .26, .46), vHand), vOn);
      vec3 day = mix(well, vec3(.1, .06, .045), shaded * mix(.74, .4, vOn));
      day = mix(day, vec3(.98, .94, .85), cut * .72);

      // After dark the lamp shines through it, dimmed where the cut edge of the paper stands in the way.
      vec3 night = mix(vec3(1., .86, .64), vec3(1., .69, .74), vHand);
      night = mix(night, vec3(1., .975, .93), vOn * .6) * mix(.68, 1., smoothstep(0., 2.6, -d));

      float up = clamp((vAt.y - uLine) / (uSpool - uLine), 0., 1.);
      night *= mix(1., .7, smoothstep(.5, 1., up)) * mix(1., .16, smoothstep(0., .5, turn));
      vec3 color = mix(night, day * mix(1., .55, smoothstep(.2, 1.4, turn)), uDay);
      cover *= uLight;
      gl_FragColor = vec4(color * cover, cover);
    }`,
}

export const glowShader = {
  vertexShader: punchedVertex,
  fragmentShader: /* glsl */`
    uniform float uPad, uDay, uLight;
    varying vec2 vAt, vCentre, vHalf;
    varying float vHand, vOn, vAge, vKey;
    ${paperPath}
    ${pill}
    void main() {
      if (vAt.y < uLine) discard;
      float d = max(pill(vec2(vAt.x, alongPaper(vAt.y)) - vCentre, vHalf), 0.) / vKey;
      float reach = 1. - smoothstep(uPad * .35, uPad, d);
      float halo = (exp(-d * 5.5) * .34 + exp(-d * 1.9) * .13) * reach;
      float bar = exp(-(vAt.y - uLine) / vKey * 1.3);
      halo *= mix(.62, 1.25, vOn) + vOn * bar * (1.1 + 2.2 * exp(-vAge * 4.));
      halo *= 1. - .85 * smoothstep(.6, 1., clamp((vAt.y - uLine) / (uSpool - uLine), 0., 1.));
      vec3 color = mix(vec3(1., .76, .46), vec3(1., .5, .6), vHand);
      halo *= uLight * mix(1., vOn * .45, uDay);
      // Light adds up over dark paper. Over bright paper it has to tint.
      gl_FragColor = vec4(color * halo, min(1., halo) * uDay);
    }`,
}
