import { ArrowUp, ChevronRight, CircleDot, Cloud, createLucideIcon, FileDiff, Folder, GitBranch, GitPullRequest, ListFilter, ListTree, Mic, Paperclip, PictureInPicture2, Search, Settings, SquarePen } from 'lucide-react'
import type { ReactNode } from 'react'
import { Collapse, Roll, Stage, Window, type Act, type Layout } from '../kit'
import './scenes.css'

type Scene = { asking: boolean; chosen: boolean }
const open: Scene = { asking: true, chosen: false }
const REST = { at: 'rest', x: 0.7, y: 0.5 }

// The loop opens and closes on the question, because that is what most visitors see first.
async function script(act: Act<Scene>) {
  await act.wait(2600)
  act.mark('answer')
  await act.move({ at: 'keep', x: 0.72, y: 0.6 })
  await act.wait(250)
  await act.click()
  await act.set({ chosen: true })
  await act.wait(260)
  act.mark('resume')
  await act.set({ asking: false })
  await act.wait(500)
  await act.move(REST)
  await act.wait(1600)
  await act.snap({ chosen: false })
  act.mark('ask')
  await act.set({ asking: true })
  await act.wait(900)
}

export const icon = { size: 16, strokeWidth: 1.5 } as const

// Tepal draws its own panel icons (apps/web/src/icons/lucide.ts).
const panel = (name: string, d: string) => createLucideIcon(name, [
  ['rect', { x: '2', y: '4', width: '20', height: '16', rx: '4', key: 'frame' }],
  ['path', { d, key: 'side' }],
])
const PanelRight = panel('panel-right', 'M16.5 9v6')
const PanelBottom = panel('panel-bottom', 'M8 15h8')

export function Tile({ letter, hue }: { letter: string; hue: string }) {
  return <span className="tp-tile" style={{ '--hue': hue } as React.CSSProperties}><span>{letter}</span></span>
}

function Thread({ tile, title, end, strong, children, target }: { tile?: ReactNode; title: string; end: ReactNode; strong?: boolean; children?: ReactNode; target?: string }) {
  return (
    <div className="tp-thread">
      <div className="tp-row" data-target={target}>
        <span className="tp-lead">{tile}</span>
        <span className="tp-row-title" data-strong={strong || undefined}>{title}</span>
        <span className="tp-end" data-strong={strong || undefined}>{end}</span>
      </div>
      {children}
    </div>
  )
}

function Line({ tile, title, place, end, selected }: { tile: ReactNode; title: string; place: string; end: string; selected?: boolean }) {
  return (
    <div className="tp-line" data-selected={selected || undefined}>
      <span className="tp-lead">{tile}</span>
      <span className="tp-line-text"><span className="tp-row-title" data-strong={selected || undefined}>{title}</span><span className="tp-place"><span>{place}</span><Cloud size={13} strokeWidth={1.5} /><span>my-laptop</span></span></span>
      <span className="tp-end">{end}</span>
    </div>
  )
}

const billing = <Tile letter="B" hue="#4ade80" />
const store = <Tile letter="S" hue="#fb923c" />
const api = <Tile letter="A" hue="#facc15" />

function Sidebar({ s }: { s: Scene }) {
  return (
    <div className="tp-side">
      <div className="tp-tools">
        <span className="tp-search"><Search {...icon} />Search</span>
        <span className="tp-round"><ListFilter {...icon} /></span>
        <span className="tp-round"><SquarePen {...icon} /></span>
      </div>
      <div className="tp-tray">
        <div className="tp-row"><span className="tp-lead"><ListTree {...icon} /></span><span className="tp-row-title" data-strong>Invoice migration</span></div>
        <Thread tile={billing} title="Move the old invoices" strong={s.asking} end={<Roll align="end">{s.asking ? 'Input' : 'Working'}</Roll>}>
          <Collapse open={s.asking}>
            <div className="tp-ask">
              <p>Keep the old invoice numbers, or start again at 1?</p>
              <span className="tp-answer" data-target="keep" data-cursor="pointer" data-chosen={s.chosen || undefined}>Keep the old numbers</span>
              <span className="tp-answer">Start again</span>
            </div>
          </Collapse>
        </Thread>
        <Thread tile={store} title="Fix the double charge on retry" end="3d" />
        <Thread tile={billing} title="Remove duplicate rows" strong end={<span className="tp-dim">Done</span>} />
      </div>
      <div className="tp-tray">
        <div className="tp-row"><span className="tp-lead"><Tile letter="D" hue="#60a5fa" /></span><span className="tp-row-title" data-strong>Docs 2.4</span></div>
        <Thread title="Publish the release notes" end="2d" />
        <Thread title="Rewrite the getting started guide" end="2d" />
        <Thread title="Add search to the docs" end="3d" />
      </div>
      <Line tile={store} title="Show totals per region" place="storefront" end="now" selected />
      <Line tile={api} title="Check the server folder" place="api" end="2d" />
      <Line tile={api} title="Cache the health check" place="api" end="4d" />
    </div>
  )
}

function Conversation() {
  return (
    <div className="tp-sheet" data-target="rest">
      <div className="tp-title"><Tile letter="S" hue="#fb923c" /><b>Show totals per region</b><span>storefront</span></div>
      <div className="tp-panels">
        <span className="tp-round"><PictureInPicture2 {...icon} /></span>
        <span className="tp-round"><PanelBottom {...icon} /></span>
        <span className="tp-round"><PanelRight {...icon} /></span>
      </div>
      <div className="tp-talk">
        <div className="tp-said">Show one total per region at checkout</div>
        <div className="tp-worked">Worked for 2m 14s<ChevronRight size={14} strokeWidth={1.5} /></div>
        <div className="tp-reply">
          <b>Done</b>
          <p>Checkout now shows one total per region, and the tests pass.</p>
          <div className="tp-table">
            <span data-head>Region</span><span data-head>Orders</span><span data-head>Total</span>
            <span>Europe</span><span>1,204</span><span>$48,160</span>
            <span>Americas</span><span>982</span><span>$39,280</span>
            <span>Asia</span><span>1,467</span><span>$58,680</span>
          </div>
        </div>
      </div>
      <div className="tp-composer">
        <span>Ask anything. @ files, $ skills, / commands</span>
        <div><Paperclip {...icon} /><Mic {...icon} /><span className="tp-send"><ArrowUp {...icon} /></span></div>
      </div>
      <div className="tp-card">
        <div><Cloud {...icon} />my-laptop</div>
        <div><Folder {...icon} />Local checkout</div>
        <hr />
        <div><GitBranch {...icon} />totals-per-region</div>
        <div><FileDiff {...icon} />Changes<span className="tp-diff"><i>+48</i> -6</span></div>
        <div><GitPullRequest {...icon} />No pull request</div>
        <hr />
        <div><CircleDot {...icon} />Add an issue</div>
        <div><Settings {...icon} />Add a script</div>
      </div>
    </div>
  )
}

function App({ s, layout }: { s: Scene; layout: Layout }) {
  if (layout === 'compact')
    return <div className="tp-window"><Sidebar s={s} /><div data-target="rest" className="tp-rest" /></div>
  return <Window className="tp-window" sidebar={<Sidebar s={s} />} sidebarWidth={320}><Conversation /></Window>
}

export function Hero() {
  return (
    <Stage<Scene>
      className="tp tp-hero" theme="dark" fidelity="realistic"
      width={1152} height={620} compact={{ below: 760, width: 358, height: 460 }}
      initial={open} script={script}
      cursor={{ at: REST }}
    >
      {(s, _rect, layout) => <App s={s} layout={layout} />}
    </Stage>
  )
}
