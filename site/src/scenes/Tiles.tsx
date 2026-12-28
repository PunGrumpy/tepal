import { Laptop, Server } from "lucide-react";
import type { ReactNode } from "react";
import { Stage } from "stageshow/kit/stage";
import { icon, Panels, Tile } from "./Hero";
import "./scenes.css";

function Still({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Stage
      className={`tp ${name}`}
      theme="dark"
      fidelity="realistic"
      width={384}
      height={280}
      compact={{ below: 380, width: 340, height: 280 }}
    >
      {() => children}
    </Stage>
  );
}

export function FloatingTitle() {
  return (
    <Still name="tp-float">
      <div className="tp-page">
        <p>
          The retry job charged twice when the first call timed out but still went through. I now
          send the same key with both calls, so the second one returns the first charge.
        </p>
        <p>
          I ran the old failing case ten times and it charged once each time. The three orders from
          last week still need a refund.
        </p>
        <div className="tp-title">
          <Tile letter="S" hue="#fb923c" />
          <b>Refunds</b>
        </div>
        <Panels />
      </div>
    </Still>
  );
}

const DAYS = [
  { day: 0, parts: { low: 30, mid: 14, high: 6 } },
  { day: 1, parts: { low: 44, mid: 18, high: 10 } },
  { day: 2, parts: { low: 38, mid: 10, high: 14 } },
  { day: 3, parts: { low: 58, mid: 22, high: 8 } },
  { day: 4, parts: { low: 20, mid: 8, high: 4 } },
  { day: 5, parts: { low: 12, mid: 6, high: 2 } },
  { day: 6, parts: { low: 48, mid: 26, high: 12 } },
  { day: 7, parts: { low: 62, mid: 20, high: 14 } },
  { day: 8, parts: { low: 54, mid: 30, high: 10 } },
  { day: 9, parts: { low: 70, mid: 18, high: 12 } },
];
const METRICS = [
  { name: "Cost", value: "$41.20", scale: 1 },
  { name: "Tokens", value: "18.4M", scale: 0.86 },
  { name: "Requests", value: "312", scale: 0.7 },
];

export function Usage() {
  return (
    <Still name="tp-usage">
      <div className="tp-grid">
        {METRICS.map((metric, i) => (
          <div className="tp-metric" key={metric.name}>
            <span>{metric.name}</span>
            <b>{metric.value}</b>
            <div className="tp-bars">
              {DAYS.map(({ day, parts }) => (
                <span key={day}>
                  {Object.entries(parts).map(([name, part]) => (
                    <i
                      key={name}
                      style={{
                        height: Math.round(
                          part * 0.5 * (i % 2 ? 1 - ((day * 7) % 5) / 14 : 1) * metric.scale,
                        ),
                      }}
                    />
                  ))}
                </span>
              ))}
            </div>
          </div>
        ))}
        <div className="tp-metric">
          <span>Cache hit</span>
          <b>91%</b>
          <svg
            className="tp-rate"
            viewBox="0 0 120 54"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d="M0 16 13 12 27 14 40 8 53 20 67 24 80 11 93 9 107 6 120 7" />
          </svg>
        </div>
      </div>
    </Still>
  );
}

export function EnvironmentMap() {
  return (
    <Still name="tp-map">
      <div className="tp-region" data-spot="here">
        <span>Here</span>
        <div>
          <Laptop {...icon} />
          <p>
            <b>my-laptop</b>This device
          </p>
        </div>
      </div>
      <svg className="tp-lines" viewBox="0 0 28 280" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 140.5h6a8 8 0 0 0 8-8v-45a8 8 0 0 1 8-8h6M6 140.5a8 8 0 0 1 8 8v45a8 8 0 0 0 8 8h6" />
      </svg>
      <div className="tp-region" data-spot="home">
        <span>Home</span>
        <div>
          <Server {...icon} />
          <p>
            <b>mac-mini</b>Local network
          </p>
        </div>
      </div>
      <div className="tp-region" data-spot="cloud">
        <span>Cloud</span>
        <div>
          <Server {...icon} />
          <p>
            <b>build-box</b>Tailscale
          </p>
        </div>
      </div>
    </Still>
  );
}
