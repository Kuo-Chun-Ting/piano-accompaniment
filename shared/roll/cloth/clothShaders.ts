/** Lengths are page pixels. Colours are written as final sRGB values. */
export const clothShader = {
  vertexShader: /* glsl */`
    attribute vec2 aCloth;
    varying vec2 vCloth;
    varying vec3 vNormalAt, vAt;
    void main() {
      vCloth = aCloth;
      vNormalAt = normal;
      vAt = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D uLinen, uRelief, uHem, uFirst, uSecond;
    uniform vec2 uPage;
    uniform float uTile, uHemWidth, uWoven, uSeam, uPrint, uBeam, uDark;
    varying vec2 vCloth;
    varying vec3 vNormalAt, vAt;
    const vec3 LAMP = vec3(.43, .5, .75);

    vec4 printed(vec2 at) {
      bool second = at.y >= uSeam;
      vec2 uv = vec2(at.x / uPage.x, 1. - (second ? at.y - uSeam : at.y) / uPage.y);
      if (uv.y < 0. || uv.y > 1.) return vec4(0.);
      return second ? texture2D(uSecond, uv) : texture2D(uFirst, uv);
    }
    void main() {
      vec2 woven = vec2(vCloth.x, -(vCloth.y + uWoven)) / uTile;
      vec3 color = texture2D(uLinen, woven).rgb * vec3(1.09, 1.035, .965);
      vec3 relief = texture2D(uRelief, woven).rgb * 2. - 1.;

      // Both long edges are folded over and sewn. The fold carries its own light, so the threads under it stay quiet.
      float side = min(vCloth.x, uPage.x - vCloth.x);
      vec4 hem = side < uHemWidth ? texture2D(uHem, vec2(side / uHemWidth, woven.y)) : vec4(0.);
      color = mix(color, hem.rgb, hem.a);
      relief.xy *= 1. - hem.a;

      vec4 ink = printed(vCloth) * uPrint;
      color = mix(color, ink.rgb, ink.a);

      vec3 facing = normalize(vNormalAt);
      vec3 rough = normalize(facing + vec3(relief.xy * .32, 0.));
      float light = .34 + .66 * max(0., dot(rough, LAMP)) / LAMP.z;
      // Folds that turn away from the lamp fall into shade sooner than flat cloth.
      light *= mix(.72, 1., smoothstep(-.1, .62, dot(facing, LAMP)));
      light *= mix(.66, 1., smoothstep(-1., 26., -vAt.y));
      vec2 where = vec2(vAt.x / uPage.x, -vAt.y / uPage.y - .5);
      light *= 1.05 - .16 * length(where - vec2(.22, -.3));

      // The projector lights the middle of the sheet and leaves its edges to the dark.
      float beam = exp(-pow(abs(where.x) * 1.75, 4.) - pow(abs(where.y) * 1.8, 4.));
      vec3 dark = vec3(.47, .44, .43) + vec3(.60, .57, .50) * beam * uBeam;
      gl_FragColor = vec4(color * light * mix(vec3(1.), dark, uDark), 1.);
    }`,
}
