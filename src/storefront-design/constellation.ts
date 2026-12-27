// Six interlaced strands in a 24-unit coordinate system. Keep the point cloud
// fixed in object space. Only the camera and the light change from frame to frame.
const tau = 2 * Math.PI
const colors = [
  [0.4, 0.88, 1], [0.15, 0.58, 1], [0.39, 0.34, 1], [0.75, 0.36, 1],
  [1, 0.51, 0.73], [1, 0.77, 0.52], [0.54, 0.86, 1],
]
const size = 8 // x y z, r g b, diameter, phase

function cloud() {
  const points: number[] = []
  let seed = 1469
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const normal = () => (random() + random() + random() - 1.5) * 2
  function add(x: number, y: number, z: number, diameter: number, light: number) {
    const pct = (Math.atan2(y, x) / tau + 1.45 + z * .022 + normal() * .019) % 1
    const f = pct * colors.length
    const a = colors[Math.floor(f)]
    const b = colors[(Math.floor(f) + 1) % colors.length]
    const tint = random() ** 5 * .62
    const rgb = a.map((v, i) => (tint + (1 - tint) * (v + (b[i] - v) * (f % 1))) * light)
    points.push(x, y, z, ...rgb, diameter, random() * tau)
  }
  for (let side = 0; side < 6; ++side) {
    const a = side * tau / 6
    const co = Math.cos(a), si = Math.sin(a)
    for (let j = 0; j < 8100; j++) {
      // Centre line, followed by the local normal for the rounded cross section.
      const t = random() * 27
      let x, y, nx, ny
      if (t < 8.1) {
        x = -.866 * t; y = 4.04 - .5 * t
        nx = -.5; ny = .866
      } else if (t < 14.04) {
        x = -7.04; y = 8.1 - t
        nx = -1; ny = 0
      } else {
        const bend = (t - 14.04) / 5.24 + Math.PI
        nx = Math.cos(bend); ny = Math.sin(bend)
        x = -1.8 + nx * 5.24; y = -5.94 + ny * 5.24
      }
      const angle = random() * tau
      const spray = random() ** 8
      const r = .66 + .07 * normal() + spray * 2.3 * normal()
      const u = x + nx * Math.cos(angle) * r
      const v = y + ny * Math.cos(angle) * r
      const z = Math.sin(angle) * r + .76 * Math.sin(t * .22 - 1.2)
      const gleam = .56 + .44 * Math.cos(t * .49 + a + angle)
      const scale = random() ** 4
      add(u * co - v * si, v * co + u * si, z, .53 + scale * 2.35,
        (.23 + gleam * .63 + scale * .71) * (1 - .78 * spray))
    }
  }
  // Loose fragments break the silhouette. A few foreground specks are out of focus.
  for (let j = 0; j < 3500; ++j) {
    const a = random() * tau
    const r = 10 + random() ** 2 * 14
    const z = normal() * 3
    add(Math.cos(a) * r, Math.sin(a) * r, z, .4 + 2.5 * random() ** 5 + Math.max(0, z - 3), .08 + random() ** 3 * .88)
  }
  return new Float32Array(points)
}

const vertex = `
attribute vec3 position, color;
attribute vec2 particle;
uniform float time, pixels;
varying vec3 light;
mat2 rotate(float t) {
  return mat2(cos(t), sin(t), -sin(t), cos(t));
}
void main() {
  vec3 p = position;
  p.xz = rotate(0.32*sin(time*.51+.38)) * p.xz;
  p.yz = rotate(.18*cos(time*.45)) * p.yz;
  p.xy = rotate(.18*sin(time*.31)) * p.xy;
  float depth = 56. / (56. - p.z);
  gl_Position = vec4(p.xy * vec2(1., -1.) * depth / 16., 0., 1.);
  gl_PointSize = max(1., particle.x * depth * pixels);
  float twinkle = .8 + .2 * sin(time * (1.5 + particle.y) + particle.y * 31.);
  light = color * twinkle * (1. - smoothstep(11.8, 16., length(p.xy))) * (.87+.13*p.z);
}`
const fragment = `
precision mediump float;
varying vec3 light;
void main() {
  vec2 uv = gl_PointCoord*2. - 1.;
  float d = dot(uv,uv);
  vec3 rgb = light * (exp(-d*3.8) + .09*max(0.,1.-d));
  gl_FragColor = vec4(rgb, max(rgb.r, max(rgb.g, rgb.b)));
}`

export function animateKnot(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false })
  if (!gl) return
  const program = gl.createProgram()
  if (!program) return
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return }
  gl.useProgram(program)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  const data = cloud()
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
  for (const [key, length, offset] of [['position',3,0], ['color',3,3], ['particle',2,6]] as const) {
    const slot = gl.getAttribLocation(program, key)
    gl.enableVertexAttribArray(slot)
    gl.vertexAttribPointer(slot, length, gl.FLOAT, false, size * 4, offset * 4)
  }
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE)
  const time = gl.getUniformLocation(program, 'time')
  const pixels = gl.getUniformLocation(program, 'pixels')
  let frame = 0, elapsed = 0, previous = 0, visible = false
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const control = canvas.closest('.discover-hero')!.querySelector<HTMLButtonElement>('.discover-motion')!
  let paused = false
  function toggle() {
    paused = !paused
    control.setAttribute('aria-label', paused ? '播放动画' : '暂停动画')
    control.classList.toggle('paused', paused)
    sync()
  }
  function render() {
    if (!gl) return
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform1f(time, elapsed / 1000)
    gl.drawArrays(gl.POINTS, 0, data.length / size)
  }
  function tick(now: number) {
    if (now - previous >= 32) {
      elapsed += Math.min(48, now - previous)
      previous = now
      render()
    }
    frame = requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(frame)
    control.hidden = reduce.matches
    if (!visible || document.hidden) return
    render()
    if (!paused && !reduce.matches) frame = requestAnimationFrame(tick)
  }
  const resize = new ResizeObserver(() => {
    const side = Math.round(Math.min(1280, canvas.clientWidth * Math.min(2, devicePixelRatio)))
    if (!side) return
    canvas.width = canvas.height = side
    gl.viewport(0, 0, side, side)
    gl.uniform1f(pixels, side / 390)
    render()
    canvas.classList.add('lit')
  })
  const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
  resize.observe(canvas)
  intersection.observe(canvas)
  control.addEventListener('click', toggle)
  document.addEventListener('visibilitychange', sync)
  reduce.addEventListener('change', sync)
  return () => {
    resize.disconnect()
    intersection.disconnect()
    cancelAnimationFrame(frame)
    control.removeEventListener('click', toggle)
    control.hidden = true
    control.classList.remove('paused')
    control.setAttribute('aria-label', '暂停动画')
    canvas.classList.remove('lit')
    document.removeEventListener('visibilitychange', sync)
    reduce.removeEventListener('change', sync)
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
  }
}
