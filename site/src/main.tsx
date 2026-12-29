import { createRoot } from "react-dom/client";
import type { ReactNode } from "react";
import { playFaces } from "./faces";
import { Hero } from "./scenes/Hero";
import { EnvironmentMap, FloatingTitle, Usage } from "./scenes/Tiles";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const mount = (id: string, scene: ReactNode) => createRoot(find(id)).render(scene);

mount("#scene-hero", <Hero />);
mount("#scene-title", <FloatingTitle />);
mount("#scene-usage", <Usage />);
mount("#scene-map", <EnvironmentMap />);
playFaces(document.querySelectorAll<SVGSVGElement>(".face"));

const film = find<HTMLVideoElement>("#film video");
const play = find<HTMLButtonElement>("#film button");
const offerPlay = () => {
  film.controls = false;
  play.hidden = false;
};
offerPlay();
play.addEventListener("click", () => {
  play.hidden = true;
  film.controls = true;
  film.focus();
  void film.play();
});
film.addEventListener("ended", () => {
  const focused = document.activeElement === film;
  offerPlay();
  if (focused) play.focus();
});

const status = find("#status");
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
  let timer = 0;
  button.addEventListener("click", async () => {
    const source = find(button.dataset.copy!);
    try {
      await navigator.clipboard.writeText(source.innerText.trim());
      button.dataset.copied = "";
      status.textContent = "Copied";
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        delete button.dataset.copied;
        status.textContent = "";
      }, 1600);
    } catch {
      // Without clipboard access, show the text selected so it can be copied by hand.
      source.scrollIntoView({ block: "center" });
      getSelection()?.selectAllChildren(source);
      status.textContent = "Press Ctrl or Command and C to copy";
    }
  });
}
