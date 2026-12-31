import { BotIcon, type LucideProps } from "lucide-react";

/**
 * What the agent is doing now, or how it ended. `idle` is awake with nothing asked of it yet. `null`
 * is an agent at rest, or one the user stopped.
 */
export type AgentState = "idle" | "working" | "asking" | "done" | "failed" | null;

const BLINK: Keyframe[] = [
  { transform: "scaleY(1)", easing: "ease-out" },
  { transform: "scaleY(0.12)", offset: 0.35 },
  { transform: "scaleY(0.12)", offset: 0.5, easing: "ease-out" },
  { transform: "scaleY(1)" },
];
const BLINK_MS = 280;

/** The eyes go to one place in the icon's own units, rest there, and come back. */
const lookTo = (transform: string): Keyframe[] => [
  { transform: "none", easing: "ease-in-out" },
  { transform, offset: 0.28 },
  { transform, offset: 0.74, easing: "ease-in-out" },
  { transform: "none" },
];
const ASIDE = lookTo("translateX(-4px)");
const UP = lookTo("translate(-1.5px, -3px)");
const DOWN = lookTo("translateY(1.5px)");
const WIDE = lookTo("scaleY(1.45)");
const SHAKE: Keyframe[] = [0, -3.5, 1.5, -3.5, 1.5, 0].map((x) => ({
  transform: `translateX(${x}px)`,
  easing: "ease-in-out",
}));
const HOP: Keyframe[] = ["0", "-2px", "0", "-1px", "0"].map((y, index) => ({
  transform: `translateY(${y})`,
  easing: index % 2 === 0 ? "ease-out" : "ease-in",
}));

const RAISED_EYE = "M10.25 8v3M15.75 9.5v4";
const SMILING_EYES = "M5.75 13q2-4.5 4 0M14.25 13q2-4.5 4 0";
const SAD_EYES = "M8.25 13.5l2.25-3M17.75 13.5l-2.25-3";

const blink = (eyes: SVGPathElement, options?: KeyframeAnimationOptions) =>
  eyes.animate(BLINK, { duration: BLINK_MS, composite: "add", ...options });

// Eyes blink while they turn, so the blink lands in the middle of the move.
const look = (eyes: SVGPathElement, to: Keyframe[]) => {
  eyes.animate(to, 1500);
  blink(eyes, { delay: 70 });
};

const WORKING_MOVES: ReadonlyArray<(eyes: SVGPathElement) => void> = [
  blink,
  blink,
  blink,
  blink,
  blink,
  (eyes) => blink(eyes, { iterations: 2 }),
  (eyes) => look(eyes, ASIDE),
  (eyes) => look(eyes, ASIDE),
  (eyes) => look(eyes, UP),
  (eyes) => eyes.animate(WIDE, 900),
];

const motionIsReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Moves now and then from a timer. A looping CSS animation would keep the page drawing frames for a
 * whole run, moving or not. The random gap keeps several agents from moving together.
 */
function nowAndThen(eyes: SVGPathElement, shortestGap: number, move: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    timer = setTimeout(
      () => {
        if (eyes.ownerDocument.visibilityState === "visible" && !motionIsReduced()) move();
        schedule();
      },
      shortestGap + Math.random() * 3800,
    );
  };
  schedule();
  return () => clearTimeout(timer);
}

/** Changes the shape of the eyes behind a blink. */
function wearEyes(eyes: SVGPathElement, shape: string) {
  if (motionIsReduced()) {
    eyes.setAttribute("d", shape);
    return;
  }
  blink(eyes);
  return setTimeout(() => eyes.setAttribute("d", shape), BLINK_MS * 0.42);
}

// An agent that had already ended when its icon appeared has nothing new to tell.
const wasActive = new WeakSet<SVGSVGElement>();

type Act = (icon: SVGSVGElement, eyes: SVGPathElement) => (() => void) | undefined;

const work: Act = (icon, eyes) => {
  wasActive.add(icon);
  return nowAndThen(eyes, 2600, () => {
    WORKING_MOVES[Math.floor(Math.random() * WORKING_MOVES.length)]?.(eyes);
  });
};

// Awake, not busy: a blink, and now and then a look down at what is being written.
const idle: Act = (_icon, eyes) =>
  nowAndThen(eyes, 5200, () => (Math.random() < 0.3 ? look(eyes, DOWN) : blink(eyes)));

const ask: Act = (icon, eyes) => {
  wasActive.add(icon);
  const restingEyes = eyes.getAttribute("d") ?? "";
  const change = wearEyes(eyes, RAISED_EYE);
  const shake = () => eyes.animate(SHAKE, { duration: 1300, delay: BLINK_MS });
  if (!motionIsReduced()) shake();
  const stop = nowAndThen(eyes, 8000, shake);
  return () => {
    stop();
    clearTimeout(change);
    eyes.setAttribute("d", restingEyes);
  };
};

const endWith =
  (shape: string, move?: Keyframe[]): Act =>
  (icon, eyes) => {
    if (!wasActive.delete(icon)) return;
    const restingEyes = eyes.getAttribute("d") ?? "";
    let change = wearEyes(eyes, shape);
    if (move && !motionIsReduced()) icon.animate(move, { duration: 620, delay: 100 });
    const rest = setTimeout(() => {
      change = wearEyes(eyes, restingEyes);
    }, 2400);
    return () => {
      clearTimeout(change);
      clearTimeout(rest);
      eyes.setAttribute("d", restingEyes);
    };
  };

const refFor = (act: Act) => (icon: SVGSVGElement | null) => {
  const eyes = icon?.querySelector<SVGPathElement>(".agent-eyes");
  return icon && eyes ? act(icon, eyes) : undefined;
};

const ACTS = {
  idle: refFor(idle),
  working: refFor(work),
  asking: refFor(ask),
  done: refFor(endWith(SMILING_EYES, HOP)),
  failed: refFor(endWith(SAD_EYES)),
};

/**
 * The agent face, acting out what its agent does. It smiles or sulks once when a run it was showing
 * ends, then rests. Keep it mounted while the state changes, and remount it for another agent.
 */
export function AgentIcon({ state, ...props }: Omit<LucideProps, "ref"> & { state: AgentState }) {
  return <BotIcon ref={state === null ? undefined : ACTS[state]} {...props} />;
}
