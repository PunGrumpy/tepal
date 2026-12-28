import {
  ArrowUp,
  ChevronRight,
  Cloud,
  createLucideIcon,
  ListFilter,
  ListTree,
  Mic,
  Paperclip,
  PictureInPicture2,
  Search,
  SquarePen,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Act } from "stageshow/kit/act";
import type { Layout } from "stageshow/kit/looks";
import { Stage } from "stageshow/kit/stage";
import { Bar, Window } from "stageshow/kit/window";
import { Collapse } from "stageshow/kit/motion/Collapse";
import { Roll } from "stageshow/kit/motion/Roll";
import "./scenes.css";

type Scene = { asking: boolean; chosen: boolean };
const open: Scene = { asking: true, chosen: false };
const REST = { at: "rest", x: 0.7, y: 0.5 };

// The loop opens and closes on the question, because that is what most visitors see first.
async function script(act: Act<Scene>) {
  await act.wait(2600);
  act.mark("answer");
  await act.move({ at: "keep", x: 0.72, y: 0.6 });
  await act.wait(250);
  await act.click();
  await act.set({ chosen: true });
  await act.wait(260);
  act.mark("resume");
  await act.set({ asking: false });
  await act.wait(500);
  await act.move(REST);
  await act.wait(1600);
  await act.snap({ chosen: false });
  act.mark("ask");
  await act.set({ asking: true });
  await act.wait(900);
}

export const icon = { size: 16, strokeWidth: 1.5 } as const;

// Tepal draws its own panel icons (apps/web/src/icons/lucide.ts).
const panel = (name: string, d: string) =>
  createLucideIcon(name, [
    ["rect", { x: "2", y: "4", width: "20", height: "16", rx: "4", key: "frame" }],
    ["path", { d, key: "side" }],
  ]);
const PanelRight = panel("panel-right", "M16.5 9v6");
const PanelBottom = panel("panel-bottom", "M8 15h8");

export function Tile({ letter, hue }: { letter: string; hue: string }) {
  return (
    <span className="tp-tile" style={{ "--hue": hue } as React.CSSProperties}>
      <span>{letter}</span>
    </span>
  );
}

function Thread({
  tile,
  title,
  end,
  strong,
  children,
  target,
}: {
  tile?: ReactNode;
  title: string;
  end: ReactNode;
  strong?: boolean;
  children?: ReactNode;
  target?: string;
}) {
  return (
    <div className="tp-thread">
      <div className="tp-row" data-target={target}>
        <span className="tp-lead">{tile}</span>
        <span className="tp-row-title" data-strong={strong || undefined}>
          {title}
        </span>
        <span className="tp-end" data-strong={strong || undefined}>
          {end}
        </span>
      </div>
      {children}
    </div>
  );
}

const words = (title: string) => title.length * 6.4;

function Line({
  tile,
  title,
  place,
  end,
  selected,
  quiet,
}: {
  tile: ReactNode;
  title: string;
  place: string;
  end: string;
  selected?: boolean;
  quiet?: boolean;
}) {
  return (
    <div className="tp-line" data-selected={selected || undefined}>
      <span className="tp-lead">{tile}</span>
      {quiet ? (
        <span className="tp-line-text">
          <Bar w={words(title)} h={8} />
          <Bar w={96} h={6} />
        </span>
      ) : (
        <span className="tp-line-text">
          <span className="tp-row-title" data-strong={selected || undefined}>
            {title}
          </span>
          <span className="tp-place">
            <span>{place}</span>
            <Cloud size={13} strokeWidth={1.5} />
            <span>my-laptop</span>
          </span>
        </span>
      )}
      {!quiet && <span className="tp-end">{end}</span>}
    </div>
  );
}

function QuietThread({ tile, title }: { tile?: ReactNode; title: string }) {
  return (
    <div className="tp-row">
      <span className="tp-lead">{tile}</span>
      <Bar w={words(title)} h={8} />
    </div>
  );
}

const billing = <Tile letter="B" hue="#4ade80" />;
const store = <Tile letter="S" hue="#fb923c" />;
const api = <Tile letter="A" hue="#facc15" />;

function Tools() {
  return (
    <div className="tp-tools">
      <span className="tp-search">
        <Search {...icon} />
        Search
      </span>
      <span className="tp-round">
        <ListFilter {...icon} />
      </span>
      <span className="tp-round">
        <SquarePen {...icon} />
      </span>
    </div>
  );
}

const group = (
  <div className="tp-row">
    <span className="tp-lead">
      <ListTree {...icon} />
    </span>
    <span className="tp-row-title" data-strong>
      Invoice migration
    </span>
  </div>
);
const docs = (
  <div className="tp-row">
    <span className="tp-lead">
      <Tile letter="D" hue="#60a5fa" />
    </span>
    <span className="tp-row-title" data-strong>
      Docs 2.4
    </span>
  </div>
);

function Sidebar({ s, short }: { s: Scene; short?: boolean }) {
  return (
    <div className="tp-side">
      <Tools />
      <div className="tp-tray">
        {group}
        <Thread
          tile={billing}
          title="Move the old invoices"
          strong={s.asking}
          end={<Roll align="end">{s.asking ? "Input" : "Working"}</Roll>}
        >
          <Collapse open={s.asking}>
            <div className="tp-ask">
              <p>Keep the old invoice numbers, or start again at 1?</p>
              <span
                className="tp-answer"
                data-target="keep"
                data-cursor="pointer"
                data-chosen={s.chosen || undefined}
              >
                Keep the old numbers
              </span>
              <span className="tp-answer">Start again</span>
            </div>
          </Collapse>
        </Thread>
        <Thread tile={store} title="Fix the double charge on retry" end="3d" />
        <Thread
          tile={billing}
          title="Remove duplicate rows"
          strong
          end={<span className="tp-dim">Done</span>}
        />
        <Thread tile={api} title="Check totals after the move" end="3d" />
      </div>
      <div className="tp-tray">
        {docs}
        <Thread title="Publish the release notes" end="2d" />
        <Thread title="Rewrite the getting started guide" end="2d" />
        <Thread title="Add search to the docs" end="3d" />
      </div>
      {!short && (
        <div className="tp-loose">
          <Line tile={store} title="Show totals per region" place="storefront" end="now" selected />
          <Line tile={api} title="Check the server folder" place="api" end="2d" />
        </div>
      )}
    </div>
  );
}

// The window behind is the same app in its dark theme. Only its headings are words, so the question in front stays the one thing to read.
function QuietSidebar() {
  return (
    <div className="tp-side">
      <Tools />
      <div className="tp-tray">
        {group}
        <QuietThread tile={billing} title="Move the old invoices" />
        <QuietThread tile={store} title="Fix the double charge on retry" />
        <QuietThread tile={billing} title="Remove duplicate rows" />
        <QuietThread tile={api} title="Check totals after the move" />
      </div>
      <div className="tp-tray">
        {docs}
        <QuietThread title="Publish the release notes" />
        <QuietThread title="Rewrite the getting started guide" />
        <QuietThread title="Add search to the docs" />
      </div>
      <div className="tp-loose">
        <Line
          quiet
          tile={store}
          title="Show totals per region"
          place="storefront"
          end="now"
          selected
        />
        <Line quiet tile={api} title="Check the server folder" place="api" end="2d" />
        <Line quiet tile={api} title="Cache the health check" place="api" end="4d" />
      </div>
    </div>
  );
}

export function Panels() {
  return (
    <div className="tp-panels">
      <span className="tp-round">
        <PictureInPicture2 {...icon} />
      </span>
      <span className="tp-round">
        <PanelBottom {...icon} />
      </span>
      <span className="tp-round">
        <PanelRight {...icon} />
      </span>
    </div>
  );
}

const TOTALS = [
  ["North", "312 orders", "$18,240"],
  ["South", "274 orders", "$15,910"],
  ["West", "198 orders", "$11,475"],
];

function Conversation({ front }: { front?: boolean }) {
  return (
    <div className="tp-sheet">
      <div className="tp-title">
        <Tile letter="S" hue="#fb923c" />
        <b>Show totals per region</b>
      </div>
      <Panels />
      <div className="tp-talk">
        <div className="tp-said">{front ? "Show one total per region" : <Bar w={148} h={8} />}</div>
        {front && (
          <>
            <div className="tp-worked">
              Worked for 2m 14s
              <ChevronRight size={14} strokeWidth={1.5} />
            </div>
            <div className="tp-reply" data-target="rest">
              <p>
                The checkout page now shows one total per region. Orders with no region stay in the
                grand total.
              </p>
              <div className="tp-table">
                {TOTALS.map(([region, orders, total]) => (
                  <div key={region}>
                    <span>{region}</span>
                    <span>{orders}</span>
                    <span>{total}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
      {front && (
        <div className="tp-composer">
          <span>Ask anything</span>
          <div>
            <Paperclip {...icon} />
            <Mic {...icon} />
            <span className="tp-send">
              <ArrowUp {...icon} />
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function App({ s, layout }: { s: Scene; layout: Layout }) {
  if (layout === "compact")
    return (
      <>
        <div className="tp-window tp-back">
          <div className="tp-side">
            <Tools />
            <div className="tp-tray tp-blank" />
          </div>
        </div>
        <div className="tp-window tp-light tp-front">
          <Sidebar s={s} short />
        </div>
        <div data-target="rest" className="tp-rest" />
      </>
    );
  return (
    <>
      <Window className="tp-window tp-back" sidebar={<QuietSidebar />} sidebarWidth={320}>
        <Conversation />
      </Window>
      <Window
        className="tp-window tp-light tp-front"
        sidebar={<Sidebar s={s} />}
        sidebarWidth={320}
      >
        <Conversation front />
      </Window>
    </>
  );
}

export function Hero() {
  return (
    <Stage<Scene>
      className="tp tp-hero"
      theme="dark"
      fidelity="standard"
      width={1152}
      height={640}
      compact={{ below: 760, width: 358, height: 520 }}
      initial={open}
      script={script}
      cursor={{ at: REST }}
    >
      {(s, _rect, layout) => <App s={s} layout={layout} />}
    </Stage>
  );
}
