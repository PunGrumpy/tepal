import { BotIcon, type LucideProps } from "lucide-react";

const BLINK: Keyframe[] = [
  { transform: "scaleY(1)", easing: "ease-out" },
  { transform: "scaleY(0.12)", offset: 0.35 },
  { transform: "scaleY(0.12)", offset: 0.5, easing: "ease-out" },
  { transform: "scaleY(1)" },
];

// The eyes cross to the other side of the face, in the icon's own units, and come back.
const GLANCE: Keyframe[] = [
  { transform: "translateX(0)", easing: "ease-in-out" },
  { transform: "translateX(-4px)", offset: 0.28 },
  { transform: "translateX(-4px)", offset: 0.74, easing: "ease-in-out" },
  { transform: "translateX(0)" },
];
const GLANCE_MS = 1500;

/**
 * Blinks now and then from a timer, and glances aside on some blinks. A looping CSS animation would
 * keep the page drawing frames for a whole run, moving or not. The random gap keeps several agents
 * from moving together.
 */
function blinkEyes(icon: SVGSVGElement | null) {
  const eyes = icon?.querySelector<SVGPathElement>(".agent-eyes");
  if (!eyes) return;
  const page = eyes.ownerDocument;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    timer = setTimeout(
      () => {
        if (page.visibilityState === "visible" && !reducedMotion.matches) {
          const glances = Math.random() < 0.25;
          if (glances) eyes.animate(GLANCE, GLANCE_MS);
          eyes.animate(BLINK, {
            duration: 280,
            // Eyes blink while they turn, so the blink lands in the middle of the move.
            delay: glances ? 70 : 0,
            iterations: !glances && Math.random() < 0.2 ? 2 : 1,
            composite: "add",
          });
        }
        schedule();
      },
      2600 + Math.random() * 3800,
    );
  };
  schedule();
  return () => clearTimeout(timer);
}

/** The agent face while its agent runs. A still face elsewhere only names the kind of thing. */
export function WorkingAgentIcon(props: Omit<LucideProps, "ref">) {
  return <BotIcon ref={blinkEyes} {...props} />;
}
