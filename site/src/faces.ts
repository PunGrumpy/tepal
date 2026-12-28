// The moves of Tepal's agent icon (apps/web/src/components/AgentIcon.tsx), played one face at a time.
// The app plays an ending once. Here it returns, so a visitor who scrolls down later still sees it.
type State = "working" | "asking" | "done" | "failed";
type Play = (eyes: SVGPathElement, icon: SVGSVGElement) => void;

const TURN_MS = 1900;
const BLINK_MS = 280;
const RESTING_EYES = "M10.25 10v3M15.75 10v3";

const BLINK: Keyframe[] = [
  { transform: "scaleY(1)", easing: "ease-out" },
  { transform: "scaleY(0.12)", offset: 0.35 },
  { transform: "scaleY(0.12)", offset: 0.5, easing: "ease-out" },
  { transform: "scaleY(1)" },
];
const lookTo = (transform: string): Keyframe[] => [
  { transform: "none", easing: "ease-in-out" },
  { transform, offset: 0.28 },
  { transform, offset: 0.74, easing: "ease-in-out" },
  { transform: "none" },
];
const SHAKE: Keyframe[] = [0, -3.5, 1.5, -3.5, 1.5, 0].map((x) => ({
  transform: `translateX(${x}px)`,
  easing: "ease-in-out",
}));
const HOP: Keyframe[] = [0, -8, 0, -4, 0].map((y, index) => ({
  transform: `translateY(${y}%)`,
  easing: index % 2 === 0 ? "ease-out" : "ease-in",
}));

const blink = (eyes: SVGPathElement, options?: KeyframeAnimationOptions) =>
  eyes.animate(BLINK, { duration: BLINK_MS, composite: "add", ...options });

const look = (eyes: SVGPathElement, transform: string) => {
  eyes.animate(lookTo(transform), 1500);
  blink(eyes, { delay: 70 });
};

const wear = (eyes: SVGPathElement, shape: string) => {
  blink(eyes);
  window.setTimeout(() => eyes.setAttribute("d", shape), BLINK_MS * 0.42);
};

const working = (): Play => {
  const moves: Play[] = [
    (eyes) => look(eyes, "translateX(-4px)"),
    (eyes) => blink(eyes, { iterations: 2 }),
    (eyes) => look(eyes, "translate(-1.5px, -3px)"),
    (eyes) => eyes.animate(lookTo("scaleY(1.45)"), 900),
  ];
  let next = 0;
  return (eyes, icon) => moves[next++ % moves.length]!(eyes, icon);
};

const ending = (hop?: Keyframe[]) => (): Play => {
  let shape: string | null = null;
  return (eyes, icon) => {
    shape ??= eyes.getAttribute("d")!;
    const own = shape;
    wear(eyes, RESTING_EYES);
    window.setTimeout(() => {
      wear(eyes, own);
      if (hop) icon.animate(hop, { duration: 620, delay: 100 });
    }, 750);
  };
};

const PLAYS: Record<State, () => Play> = {
  working,
  asking: () => (eyes) => eyes.animate(SHAKE, 1300),
  done: ending(HOP),
  failed: ending(),
};

/** Takes turns, so one face moves at a time, and stops while the row is out of view. */
export function playFaces(icons: NodeListOf<SVGSVGElement>) {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const faces = [...icons].map((icon) => {
    const play = PLAYS[icon.dataset.state as State]();
    const eyes = icon.querySelector("path")!;
    let busyUntil = 0;
    return () => {
      if (still.matches || document.hidden || performance.now() < busyUntil) return;
      busyUntil = performance.now() + TURN_MS;
      play(eyes, icon);
    };
  });
  icons.forEach((icon, index) => {
    icon.closest("article")!.addEventListener("pointerenter", () => faces[index]!());
  });

  let timer = 0;
  let turn = 0;
  const row = icons[0]!.closest(".faces")!;
  new IntersectionObserver(
    ([entry]) => {
      clearInterval(timer);
      if (entry!.isIntersecting) {
        timer = window.setInterval(() => faces[turn++ % faces.length]!(), TURN_MS);
      }
    },
    { threshold: 0.4 },
  ).observe(row);
}
