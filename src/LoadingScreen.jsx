import { useEffect, useRef } from "react";
import { gsap } from "gsap";

/*
 * LoadingScreen — Unified GSAP 4 Pixel-Mapped Sequence
 *
 * Every 38×38 pixel tile on the screen is mapped once onto a single <canvas>:
 *   • Each tile's colour is derived from the exact #menu-screen radial gradient
 *     (centered at 60%, 40%) with subtle per-tile variation so individual pixels
 *     are crisp and distinct.
 *   • Phase 1 (0.25s hold): Full screen in Red (#520312 → #24020a → #140105).
 *   • Phase 2 (2.0s): GSAP tweens `flipCount` from 0 → total. Each frame,
 *     the exact delta of shuffled tiles snaps from Red → Blue (#032152 → #020c24 → #010614).
 *     The right-edge stripes tween in sync on the same GSAP timeline.
 *   • Phase 3 (0.18s hold at full Blue, then 0.65s dissolve):
 *     On the EXACT same canvas and grid, GSAP tweens `clearCount` from 0 → total.
 *     Each frame, `clearRect` punches those tiles to transparent, revealing the
 *     live menu video underneath pixel-by-pixel with zero jump or mismatch.
 */

const PIXEL_SIZE = 38;
const FILL_RATIO = 0.30; // Matches P3Menu PixelReveal: 30% sparse tiles so 70% video shows through

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function sampleGradient(stops, d, jitter) {
  let c;
  if (d <= 0.6) {
    const t = d / 0.6;
    c = [
      lerp(stops[0][0], stops[1][0], t),
      lerp(stops[0][1], stops[1][1], t),
      lerp(stops[0][2], stops[1][2], t),
    ];
  } else {
    const t = (d - 0.6) / 0.4;
    c = [
      lerp(stops[1][0], stops[2][0], t),
      lerp(stops[1][1], stops[2][1], t),
      lerp(stops[1][2], stops[2][2], t),
    ];
  }
  return `rgb(${clampByte(c[0] + jitter)},${clampByte(c[1] + jitter * 0.35)},${clampByte(c[2] + jitter)})`;
}

// Radial gradient stops matching #menu-screen (#032152 -> #020c24 -> #010614)
const BLUE_STOPS = [
  [3, 33, 82],
  [2, 12, 36],
  [1, 6, 20],
];

// Red-shifted counterpart
const RED_STOPS = [
  [118, 6, 24],
  [54, 3, 13],
  [20, 1, 5],
];

function createShuffledIndices(total) {
  const arr = new Int32Array(total);
  for (let i = 0; i < total; i++) arr[i] = i;
  for (let i = total - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export default function LoadingScreen({ onReadyToReveal, onDone }) {
  const overlayRef = useRef(null);
  const canvasRef = useRef(null);
  const stripe1Ref = useRef(null);
  const stripe2Ref = useRef(null);
  const labelRef = useRef(null);

  useEffect(() => {
    const overlay = overlayRef.current;
    const canvas = canvasRef.current;
    if (!overlay || !canvas) return;

    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = W;
    canvas.height = H;

    const ctx = canvas.getContext("2d");
    const cols = Math.ceil(W / PIXEL_SIZE);
    const rows = Math.ceil(H / PIXEL_SIZE);
    const total = cols * rows;

    const centerX = W * 0.6;
    const centerY = H * 0.4;
    const maxDist = Math.hypot(Math.max(centerX, W - centerX), Math.max(centerY, H - centerY)) || 1;

    // Pre-map every pixel tile on the screen
    const redColors = new Array(total);
    const blueColors = new Array(total);

    for (let i = 0; i < total; i++) {
      const col = i % cols;
      const row = (i / cols) | 0;
      const px = (col + 0.5) * PIXEL_SIZE;
      const py = (row + 0.5) * PIXEL_SIZE;
      const d = Math.min(1, Math.hypot(px - centerX, py - centerY) / maxDist);
      const jitter = (Math.random() - 0.5) * 26;

      redColors[i] = sampleGradient(RED_STOPS, d, jitter);
      blueColors[i] = sampleGradient(BLUE_STOPS, d, jitter);

      // Initial paint: full red pixel map
      ctx.fillStyle = redColors[i];
      ctx.fillRect(col * PIXEL_SIZE, row * PIXEL_SIZE, PIXEL_SIZE, PIXEL_SIZE);
    }

    const flipOrder = createShuffledIndices(total);
    const dissolveOrder = createShuffledIndices(total);

    const state = { flipped: 0, cleared: 0 };
    let lastFlipped = 0;
    let lastCleared = 0;

    const tl = gsap.timeline();

    // Hold initial red briefly
    tl.to({}, { duration: 0.25 });

    // Phase 1 -> 2: Pixel-by-pixel Red -> Blue, synced with right-edge stripes
    tl.to(state, {
      flipped: total,
      duration: 2.0,
      ease: "power1.inOut",
      onUpdate() {
        const target = Math.min(total, Math.floor(state.flipped));
        while (lastFlipped < target) {
          const idx = flipOrder[lastFlipped++];
          const col = idx % cols;
          const row = (idx / cols) | 0;
          ctx.fillStyle = blueColors[idx];
          ctx.fillRect(col * PIXEL_SIZE, row * PIXEL_SIZE, PIXEL_SIZE, PIXEL_SIZE);
        }
      },
    });

    if (stripe1Ref.current) {
      tl.to(
        stripe1Ref.current,
        { backgroundColor: "#0047FF", duration: 2.0, ease: "power1.inOut" },
        "<"
      );
    }
    if (stripe2Ref.current) {
      tl.to(
        stripe2Ref.current,
        { backgroundColor: "rgba(60, 226, 255, 0.3)", duration: 2.0, ease: "power1.inOut" },
        "<"
      );
    }

    // Brief hold at 100% blue, then start video + drop to 30% sparse tiles (matching P3Menu PixelReveal)
    const sparseCount = Math.floor(total * FILL_RATIO);
    const keepStart = total - sparseCount; // First 70% cleared so plunging water animation shines through

    tl.to({}, {
      duration: 0.18,
      onComplete() {
        onReadyToReveal?.();
        // Clear 70% of tiles immediately like P3Menu's PixelReveal sparse layout,
        // leaving 30% tiles (with 3px gap) over the live plunging water video
        for (let i = 0; i < keepStart; i++) {
          const idx = dissolveOrder[i];
          const col = idx % cols;
          const row = (idx / cols) | 0;
          ctx.clearRect(col * PIXEL_SIZE, row * PIXEL_SIZE, PIXEL_SIZE, PIXEL_SIZE);
        }
        // Re-draw the remaining 30% with the 3px gap (PIXEL_SIZE - 3) to match PixelReveal
        for (let i = keepStart; i < total; i++) {
          const idx = dissolveOrder[i];
          const col = idx % cols;
          const row = (idx / cols) | 0;
          ctx.clearRect(col * PIXEL_SIZE, row * PIXEL_SIZE, PIXEL_SIZE, PIXEL_SIZE);
          ctx.fillStyle = blueColors[idx];
          ctx.fillRect(col * PIXEL_SIZE, row * PIXEL_SIZE, PIXEL_SIZE - 3, PIXEL_SIZE - 3);
        }
        lastCleared = keepStart;
      },
    });

    // Fade out LOADING… label as sparse pixels hold
    if (labelRef.current) {
      tl.to(labelRef.current, { opacity: 0, duration: 0.25, ease: "power1.out" });
    }

    // Hold remaining 30% sparse pixels for 700ms (matching P3Menu PixelReveal) while video plays
    tl.to({}, { duration: 0.45 });

    // Phase 3: Dissolve remaining 30% sparse pixels over ~38 frames (~0.63s)
    state.cleared = keepStart;
    tl.to(
      state,
      {
        cleared: total,
        duration: 0.63,
        ease: "none",
        onUpdate() {
          const target = Math.min(total, Math.floor(state.cleared));
          while (lastCleared < target) {
            const idx = dissolveOrder[lastCleared++];
            const col = idx % cols;
            const row = (idx / cols) | 0;
            ctx.clearRect(col * PIXEL_SIZE, row * PIXEL_SIZE, PIXEL_SIZE, PIXEL_SIZE);
          }
        },
        onComplete() {
          ctx.clearRect(0, 0, W, H);
          onDone?.();
        },
      }
    );

    return () => {
      tl.kill();
    };
  }, [onReadyToReveal, onDone]);

  return (
    <div
      ref={overlayRef}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9000,
        pointerEvents: "auto",
        background: "transparent",
      }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, display: "block" }}
      />

      {/* Right edge stripes — tweened red -> blue in sync via GSAP */}
      <div
        ref={stripe1Ref}
        style={{
          position: "absolute",
          right: 0,
          top: 0,
          bottom: 0,
          width: 5,
          backgroundColor: "#c4001a",
          zIndex: 10,
          pointerEvents: "none",
        }}
      />
      <div
        ref={stripe2Ref}
        style={{
          position: "absolute",
          right: 9,
          top: 0,
          bottom: 0,
          width: 2,
          backgroundColor: "rgba(255, 30, 60, 0.35)",
          zIndex: 10,
          pointerEvents: "none",
        }}
      />

      {/* Watermark matching P3Menu .p3-name-tag */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: 18,
          left: 22,
          zIndex: 20,
          fontFamily: "'Anton', sans-serif",
          fontStyle: "italic",
          fontSize: "108px",
          lineHeight: 0.88,
          letterSpacing: "2px",
          color: "rgba(10, 10, 14, 0.64)",
          transform: "rotate(18deg)",
          transformOrigin: "left top",
          userSelect: "none",
          pointerEvents: "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
        }}
      >
        <span style={{ color: "rgba(0, 0, 0, 0.86)" }}>dhruv's</span>
        <span>persona</span>
      </div>

      {/* Loading label */}
      <div
        ref={labelRef}
        aria-label="Loading"
        style={{
          position: "absolute",
          bottom: 28,
          right: 22,
          zIndex: 20,
          fontFamily: "'Anton', sans-serif",
          fontSize: "13px",
          letterSpacing: "4px",
          color: "rgba(255, 255, 255, 0.55)",
          userSelect: "none",
          pointerEvents: "none",
          textTransform: "uppercase",
        }}
      >
        LOADING…
      </div>
    </div>
  );
}
