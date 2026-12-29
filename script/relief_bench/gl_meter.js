// Runs in the page before anything else (openBench adds it as an init script):
// counts what is asked of the graphics card, at the WebGL calls themselves, so
// that the figures stay comparable however the 3D view is rebuilt.
//
//   __gl.mark()   forget the images so far
//   __gl.read()   the images since the mark, and what the card holds now
//
// One image is everything drawn in one go, before the browser takes its turn
// back. The memory is an estimate: the size of each buffer, texture and render
// target as the page asked for it, not what the driver really spends.
(() => {
  // Bytes per pixel of the formats three.js uses; an unlisted one counts as 4.
  const BYTES = {
    R8: 1, RG8: 2, RGB8: 4, RGBA8: 4, SRGB8: 4, SRGB8_ALPHA8: 4, RGBA4: 2, RGB565: 2, R16F: 2, RG16F: 4, RGBA16F: 8, R32F: 4, RG32F: 8, RGBA32F: 16,
    R11F_G11F_B10F: 4, RGB10_A2: 4, DEPTH_COMPONENT16: 2, DEPTH_COMPONENT24: 4, DEPTH_COMPONENT32F: 4, DEPTH24_STENCIL8: 4, DEPTH32F_STENCIL8: 8,
    RED: 1, RG: 2, RGB: 4, RGBA: 4,
  }
  const proto = WebGL2RenderingContext.prototype
  const bytesOf = Object.fromEntries(Object.entries(BYTES).map(([name, bytes]) => [proto[name], bytes]))
  const nameOf = Object.fromEntries(Object.keys(BYTES).map((name) => [proto[name], name]))
  /** The canvas's own buffer, seen without being attached to anything. */
  const contexts = new Set()
  const sizes = { buffers: new Map(), textures: new Map(), targets: new Map() }
  const labels = new Map()
  const bound = { buffers: {}, textures: {}, unit: 0, renderbuffer: null, viewport: [0, 0], framebuffer: null }
  let images = []
  let image = null
  let firstDraw = null

  const wrap = (name, before) => {
    const original = proto[name]
    proto[name] = function (...args) {
      before.call(this, ...args)
      return original.apply(this, args)
    }
  }
  const open = () => {
    if (image) return image
    image = { at: performance.now(), triangles: 0, calls: 0, uploaded: 0, screen: false, passes: {} }
    // The scene is drawn in one go: this runs right after it.
    queueMicrotask(() => {
      if (image.calls) images.push(image)
      image = null
    })
    return image
  }
  const drawn = (gl, mode, count, instances = 1) => {
    contexts.add(gl)
    firstDraw ??= performance.now()
    const triangles = (mode === gl.TRIANGLES ? Math.floor(count / 3) : mode === gl.TRIANGLE_STRIP || mode === gl.TRIANGLE_FAN ? Math.max(0, count - 2) : 0) * instances
    const now = open()
    const pass = (now.passes[bound.viewport.join('x')] ??= { triangles: 0, calls: 0 })
    now.calls++
    now.triangles += triangles
    pass.calls++
    pass.triangles += triangles
    if (!bound.framebuffer) now.screen = true
  }
  wrap('drawElements', function (mode, count) { drawn(this, mode, count) })
  wrap('drawArrays', function (mode, first, count) { drawn(this, mode, count) })
  wrap('drawRangeElements', function (mode, start, end, count) { drawn(this, mode, count) })
  wrap('drawElementsInstanced', function (mode, count, type, offset, instances) { drawn(this, mode, count, instances) })
  wrap('drawArraysInstanced', function (mode, first, count, instances) { drawn(this, mode, count, instances) })
  wrap('viewport', (x, y, width, height) => { bound.viewport = [width, height] })
  wrap('bindFramebuffer', function (target, framebuffer) { if (target !== this.READ_FRAMEBUFFER) bound.framebuffer = framebuffer })

  // Buffers.
  wrap('bindBuffer', (target, buffer) => { bound.buffers[target] = buffer })
  wrap('bufferData', (target, data) => {
    const bytes = typeof data === 'number' ? data : data?.byteLength ?? 0
    if (bound.buffers[target]) sizes.buffers.set(bound.buffers[target], bytes)
    if (typeof data !== 'number') open().uploaded += bytes
  })
  wrap('bufferSubData', (target, offset, data, from = 0, length = 0) => { open().uploaded += length ? length * (data.BYTES_PER_ELEMENT ?? 1) : data.byteLength })
  wrap('deleteBuffer', (buffer) => { sizes.buffers.delete(buffer) })

  // Textures: what each holds, by level and face.
  const texture = (target) => bound.textures[`${bound.unit}:${target >= 0x8515 && target <= 0x851a ? 0x8513 : target}`]
  const holds = (key, levels) => { if (key) sizes.textures.set(key, levels) }
  wrap('activeTexture', (unit) => { bound.unit = unit })
  wrap('bindTexture', (target, value) => { bound.textures[`${bound.unit}:${target}`] = value })
  const stored = (target, levels, format, width, height, depth) => {
    let bytes = 0
    for (let level = 0; level < levels; level++) bytes += Math.max(1, width >> level) * Math.max(1, height >> level) * depth * (bytesOf[format] ?? 4)
    holds(texture(target), { whole: bytes * (target === 0x8513 ? 6 : 1) })
    if (texture(target)) labels.set(texture(target), `${width}x${height} ${nameOf[format] ?? format}${levels > 1 ? ' + mipmaps' : ''}`)
  }
  wrap('texStorage2D', (target, levels, format, width, height) => stored(target, levels, format, width, height, 1))
  wrap('texStorage3D', (target, levels, format, width, height, depth) => stored(target, levels, format, width, height, depth))
  wrap('texImage2D', (target, level, format, ...rest) => {
    // (width, height, border, format, type, data), or (format, type, picture).
    const [width, height] = rest.length > 3 ? rest : [rest[2]?.videoWidth || rest[2]?.naturalWidth || rest[2]?.width || 0, rest[2]?.videoHeight || rest[2]?.naturalHeight || rest[2]?.height || 0]
    holds(texture(target), { ...sizes.textures.get(texture(target)), [`${target}:${level}`]: width * height * (bytesOf[format] ?? 4) })
    if (level === 0 && texture(target)) labels.set(texture(target), `${width}x${height} ${nameOf[format] ?? format}`)
  })
  wrap('texSubImage2D', (...args) => { const data = args[args.length - 1]; open().uploaded += data?.byteLength ?? (data?.width ?? 0) * (data?.height ?? 0) * 4 })
  wrap('generateMipmap', (target) => {
    const known = sizes.textures.get(texture(target))
    if (known && !known.whole) holds(texture(target), { ...known, mipmaps: Object.entries(known).reduce((sum, [key, bytes]) => sum + (key.endsWith(':0') ? bytes / 3 : 0), 0) })
  })
  wrap('deleteTexture', (value) => { sizes.textures.delete(value) })

  // Render targets that no shader reads (multisampled colour, depth).
  wrap('bindRenderbuffer', (target, buffer) => { bound.renderbuffer = buffer })
  const kept = (samples, format, width, height) => { if (bound.renderbuffer) sizes.targets.set(bound.renderbuffer, Math.max(1, samples) * width * height * (bytesOf[format] ?? 4)) }
  wrap('renderbufferStorage', (target, format, width, height) => kept(1, format, width, height))
  wrap('renderbufferStorageMultisample', (target, samples, format, width, height) => {
    kept(samples, format, width, height)
    if (bound.renderbuffer) labels.set(bound.renderbuffer, `${width}x${height} ${nameOf[format] ?? format} x${samples}`)
  })
  wrap('deleteRenderbuffer', (buffer) => { sizes.targets.delete(buffer) })

  const bytes = (value) => (typeof value === 'number' ? value : Object.values(value).reduce((a, b) => a + b, 0))
  const total = (map) => [...map.values()].reduce((sum, value) => sum + bytes(value), 0)
  const largest = () => [...sizes.textures, ...sizes.targets, ...sizes.buffers].map(([key, value]) => ({ what: labels.get(key) ?? 'buffer', bytes: bytes(value) }))
    .sort((a, b) => b.bytes - a.bytes).slice(0, 12)
  window.__gl = {
    mark() { images = [] },
    firstDraw: () => firstDraw,
    read() {
      // Each canvas: its samples in colour and depth, the image they give and the one on the screen.
      const canvases = [...contexts].filter((gl) => !gl.isContextLost()).reduce((sum, gl) => {
        const { antialias, depth } = gl.getContextAttributes() ?? {}
        const samples = antialias ? 4 : 1
        return sum + gl.canvas.width * gl.canvas.height * (samples * (depth ? 8 : 4) + (samples > 1 ? 4 : 0) + 4)
      }, 0)
      return { images: images.slice(), memory: { buffers: total(sizes.buffers), textures: total(sizes.textures), targets: total(sizes.targets), canvases }, largest: largest() }
    },
  }
})()
