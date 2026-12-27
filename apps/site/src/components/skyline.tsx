"use client";

import { useEffect, useRef } from "react";

/**
 * A city at night, where every window is a chat: a customer writes and it goes
 * white, it is answered and goes gold. It follows the pointer like a searchlight.
 * Drawn on one canvas, still for whoever asked for less movement, and asleep
 * while it is out of sight.
 */

const WINDOW = { width: 7, height: 6, across: 13, down: 13, corner: 2.5 };
const LIGHT = 190;

/** The same city on every visit. */
function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

type TWindow = {
  x: number;
  y: number;
  /** How bright it is by itself, 0 to 1. */
  glow: number;
  /** When it was last written to, and when that was answered. */
  asked: number;
  answered: number;
};
type TBlock = { x: number; y: number; width: number; far: boolean };

function build(width: number, height: number) {
  const random = randomFrom(20261227);
  const blocks: TBlock[] = [];
  const windows: TWindow[] = [];
  for (const far of [true, false]) {
    let x = -20;
    while (x < width) {
      const columns = 3 + Math.floor(random() * (far ? 5 : 7));
      const wide = columns * WINDOW.across + 10;
      // Tallest somewhat right of the middle, where the words are not.
      const centre = (x + wide / 2) / width;
      const swell = Math.exp(-((centre - 0.74) ** 2) / 0.055);
      const floors = Math.floor(
        (0.16 + random() * 0.22 + swell * 0.5) *
          (far ? 1.12 : 0.82) *
          (height / WINDOW.down),
      );
      const top = height - floors * WINDOW.down;
      blocks.push({ x, y: top, width: wide, far });
      if (!far) {
        for (let row = 0; row < floors - 1; row++) {
          for (let column = 0; column < columns; column++) {
            windows.push({
              x: x + 7 + column * WINDOW.across,
              y: top + 9 + row * WINDOW.down,
              glow: random() < 0.34 ? 0.25 + random() * 0.75 : 0,
              asked: -1,
              answered: -1,
            });
          }
        }
      }
      x += wide + (random() < 0.3 ? 8 : 2);
    }
  }
  return { blocks, windows };
}

export function Skyline({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let city = build(1, 1);
    let [width, height] = [0, 0];
    let frame = 0;
    let isSeen = false;
    let last = 0;
    const light = { x: -999, y: -999, toX: -999, toY: -999, on: 0, to: 0 };

    const measure = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(2, devicePixelRatio);
      [width, height] = [box.width, box.height];
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      city = build(width, height);
      draw(performance.now());
    };

    function draw(now: number) {
      if (!context || !canvas) return;
      const brand = getComputedStyle(canvas).color;
      context.clearRect(0, 0, width, height);
      for (const { x, y, width: wide, far } of city.blocks) {
        context.fillStyle = far ? "#141417" : "#1b1b1f";
        context.beginPath();
        context.roundRect(x, y, wide, height - y + 8, [3, 3, 0, 0]);
        context.fill();
      }
      for (const one of city.windows) {
        const near = Math.max(
          0,
          1 - Math.hypot(one.x - light.x, one.y - light.y) / LIGHT,
        );
        const isAsked = one.asked > 0 && now >= one.asked;
        const isAnswered = one.answered > 0 && now >= one.answered;
        // It flares when the answer goes out, and settles as a lit window.
        const flare = isAnswered
          ? Math.max(0, 1 - (now - one.answered) / 1400)
          : 0;
        const waits = isAsked && !isAnswered;
        const glow = waits
          ? 1
          : Math.min(1, one.glow * 0.62 + flare + near * near * light.on);
        context.globalAlpha = 0.09 + glow * 0.91;
        context.fillStyle = waits || glow < 0.02 ? "#fff" : brand;
        if (glow < 0.02) context.globalAlpha = 0.07;
        context.beginPath();
        // A speech bubble, if you look closely: one corner is square.
        context.roundRect(one.x, one.y, WINDOW.width, WINDOW.height, [
          WINDOW.corner,
          WINDOW.corner,
          WINDOW.corner,
          0.5,
        ]);
        context.fill();
      }
      context.globalAlpha = 1;
    }

    function step(now: number) {
      frame = 0;
      if (!isSeen) return;
      // Somebody writes, somewhere, several times a second.
      if (now - last > 90) {
        last = now;
        const one =
          city.windows[Math.floor(Math.random() * city.windows.length)];
        if (one && (one.answered < 0 || now > one.answered + 3000)) {
          one.asked = now;
          one.answered = now + 260 + Math.random() * 700;
          one.glow = one.glow > 0 ? 0 : 0.4 + Math.random() * 0.6;
        }
      }
      light.x += (light.toX - light.x) * 0.14;
      light.y += (light.toY - light.y) * 0.14;
      light.on += (light.to - light.on) * 0.08;
      draw(now);
      frame = requestAnimationFrame(step);
    }

    const onMove = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const [x, y] = [event.clientX - box.left, event.clientY - box.top];
      const isIn = y > -60 && y < box.height && x > 0 && x < box.width;
      if (isIn && light.to === 0) [light.x, light.y] = [x, y];
      [light.toX, light.toY, light.to] = [x, y, isIn ? 1 : 0];
    };
    const seen = new IntersectionObserver(([entry]) => {
      isSeen = !!entry?.isIntersecting;
      if (isSeen && !isStill && !frame) frame = requestAnimationFrame(step);
    });
    const size = new ResizeObserver(measure);
    size.observe(canvas);
    seen.observe(canvas);
    if (!isStill) window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={className} />;
}
