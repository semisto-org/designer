// The view goes to look at a piece of land: where the camera must stand so
// that some spots show in the part of the screen the notebook leaves free.
// The pose is pure (tested in test/frontend/relief); the flight uses the way
// the view already follows a colleague's.

import { toLngLat, type GridMeta } from '../grid.ts'
import { eyeOffset, shareFor, zoomAt, type SharedPose } from '../sharedView.ts'
import type { ReliefController } from '../controller.ts'

export type Room = { width: number; height: number; left: number; right: number; top: number; bottom: number }
type Spot = { x: number; y: number }

/** Half the camera's opening, up and down (scene.ts). */
const HALF = (20 * Math.PI) / 180

/** The pose from which every spot shows in the room left free, `bearing` ahead. */
export function poseFor(spots: readonly Spot[], room: Room, { bearing, pitch, least = 16 }: { bearing: number; pitch: number; /** Never nearer than so many metres of land across. */ least?: number }): SharedPose {
  const b = (bearing * Math.PI) / 180
  const ahead = { x: Math.sin(b), y: -Math.cos(b) }
  const aside = { x: Math.cos(b), y: Math.sin(b) }
  const lay = Math.cos((pitch * Math.PI) / 180)
  const on = (p: Spot, way: Spot) => p.x * way.x + p.y * way.y
  const [w, h] = [Math.max(80, room.width - room.left - room.right), Math.max(80, room.height - room.top - room.bottom)]
  const [across, along] = [spots.map((p) => on(p, aside)), spots.map((p) => on(p, ahead))]
  const [x0, x1, y0, y1] = [Math.min(...across), Math.max(...across), Math.min(...along), Math.max(...along)]
  const fit = Math.min(w / Math.max(least, x1 - x0), h / Math.max(least * lay, (y1 - y0) * lay))
  let pose: SharedPose | null = null
  // What is nearer looks larger: a step back until everything is in.
  for (let ease = 0.9; ease > 0.3; ease *= 0.93) {
    // Pixels a metre takes in the middle of the picture.
    const perMetre = fit * ease
    // The middle of the spots stands in the middle of the free room, not of the screen.
    const right = (room.left - room.right) / 2 / perMetre
    const up = (room.bottom - room.top) / 2 / perMetre / Math.max(0.3, lay)
    const [mx, my] = [(x0 + x1) / 2 - right, (y0 + y1) / 2 - up]
    pose = { x: aside.x * mx + ahead.x * my, y: aside.y * mx + ahead.y * my, distance: room.height / 2 / (Math.tan(HALF) * perMetre), bearing, pitch }
    if (spots.every((spot) => inside(shows(pose!, spot, room), room))) break
  }
  return pose!
}

const inside = (px: Spot, room: Room) => px.x > room.left && px.x < room.width - room.right && px.y > room.top && px.y < room.height - room.bottom

/** Where a spot shows on the screen from a pose, were the ground flat. */
export function shows(pose: SharedPose, spot: Spot, { width, height }: { width: number; height: number }): Spot {
  const eye = eyeOffset(pose)
  const [bx, by, bz] = [eye.x / pose.distance, eye.y / pose.distance, eye.z / pose.distance]
  const b = (pose.bearing * Math.PI) / 180
  const [sx, sz] = [Math.cos(b), Math.sin(b)]
  const [ux, uy, uz] = [by * sz, bz * sx - bx * sz, -by * sx]
  const [px, py, pz] = [spot.x - pose.x - eye.x, -eye.y, spot.y - pose.y - eye.z]
  const scale = height / 2 / Math.tan(HALF) / Math.max(0.1, -(px * bx + py * by + pz * bz))
  return { x: width / 2 + (px * sx + pz * sz) * scale, y: height / 2 - (px * ux + py * uy + pz * uz) * scale }
}

/** The side from which a line shows at its full length, the nearer to how one looks now. */
export function facing(line: readonly Spot[], heading: number): number {
  const [a, b] = [line[0], line[line.length - 1]]
  if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 1) return heading
  const way = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI
  const off = (side: number) => Math.abs((((side - heading) % 360) + 540) % 360 - 180)
  // A little askew: a line seen flat on hides its own shape.
  return [way + 72, way - 72, way + 108, way - 108].reduce((best, side) => (off(side) < off(best) ? side : best))
}

/** Flies there; a touch of the hand, or another flight, stops it. */
export class Flight {
  private frame = 0
  private readonly controller: () => ReliefController | null
  private readonly calm: boolean

  constructor(controller: () => ReliefController | null, calm: boolean) {
    this.controller = controller
    this.calm = calm
  }

  to(meta: GridMeta, pose: SharedPose) {
    this.stop()
    const center = toLngLat(meta, pose)
    const view = { center, zoom: zoomAt(pose.distance, center[1]), bearing: pose.bearing, pitch: pose.pitch }
    let last = performance.now()
    const step = (now: number) => {
      const there = this.controller()?.followView(view, this.calm ? 1 : shareFor(now - last, 0.1)) ?? true
      last = now
      this.frame = there ? 0 : requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }

  stop() {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
  }
}
