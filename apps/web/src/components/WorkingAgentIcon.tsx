import { BotIcon, type LucideProps } from "lucide-react";

const BLINK: Keyframe[] = [
  { transform: "scaleY(1)", easing: "ease-out" },
  { transform: "scaleY(0.12)", offset: 0.35 },
  { transform: "scaleY(0.12)", offset: 0.5, easing: "ease-out" },
  { transform: "scaleY(1)" },
];

/**
 * Blinks now and then from a timer. A looping CSS animation would keep the page drawing frames for a
 * whole run, blink or not. The random gap keeps several agents from blinking together.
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
          eyes.animate(BLINK, { duration: 280, iterations: Math.random() < 0.2 ? 2 : 1 });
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
