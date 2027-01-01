import {
  floorCanvasHeight,
  type FloorPlan,
  lightFloor,
  placeFloorLabels,
  planFleetFloor,
} from "@t3tools/client-runtime/environments-floor";
import {
  FLEET_CLIENT_NODE_ID,
  type FleetDirection,
  type FleetFocus,
  type FleetGraph,
  type FleetPoint,
  type FleetRect,
  type FleetStack,
  fleetHomeId,
  fleetLinkAction,
  fleetMoreNodeId,
  nextFleetNode,
} from "@t3tools/client-runtime/environments-map";
import { useGT } from "gt-react";
import {
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type Ref,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { useRenderedAppearance } from "~/hooks/useTheme";
import { observeResize } from "~/lib/observeResize";
import { isPressMove } from "~/lib/pressPointer";
import type { EnvironmentPresentation } from "~/state/environments";
import type { FloorFrame, FloorHit, FloorScene } from "./environmentsFloor/scene";
import {
  actionText,
  cableEdge,
  EnvironmentsFloorLabels,
  type LinkDrag,
} from "./EnvironmentsFloorLabels";

const loadFloorScene = () => import("./environmentsFloor/scene");

const ARROW_ROVE: Record<string, FleetDirection> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};
/** Pixels of drag one press of Shift and an arrow stands for. */
const TURN_STEP = 40;
/** Long enough to go from a machine on the floor up to the link handle on its label. */
const HOVER_GRACE_MS = 400;
/** Canvas width a machine's label needs to say more than its name. */
const LABEL_ROOM = 70;
const LIFT = { item: 16, cable: 6 };
const NOTHING_DRAWN: FloorFrame = {
  anchors: new Map(),
  faces: [],
  fitted: true,
  pannable: false,
};

/** One pointer on the floor from its press to its release. */
interface Press {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly action:
    | { readonly kind: "turn" | "pan" | "box" }
    | { readonly kind: "link"; readonly sourceId: string };
  readonly from: FleetPoint;
  last: FleetPoint;
  moved: boolean;
}

export interface FloorHandle {
  readonly zoom: (factor: number, eased: boolean) => void;
  readonly fit: () => void;
  /** Goes to a machine, or to the closed group it is in, near enough to read. */
  readonly find: (id: string) => void;
}

interface EnvironmentsFloorProps {
  readonly ref: Ref<FloorHandle>;
  readonly graph: FleetGraph;
  readonly stacks: ReadonlyArray<FleetStack>;
  readonly environments: ReadonlyArray<EnvironmentPresentation>;
  readonly selection: FleetFocus | null;
  /** Machines ticked for a batch link. */
  readonly selected: ReadonlySet<string>;
  /** Machines a search names; the rest step back. Null when nothing is searched for. */
  readonly matches: ReadonlySet<string> | null;
  readonly onSelect: (focus: FleetFocus | null) => void;
  readonly onTick: (ids: ReadonlyArray<string>, mode: "toggle" | "add") => void;
  readonly onLink: (sourceId: string, targetId: string | null) => void;
  readonly onToggleStack: (stackId: string) => void;
  readonly onFittedChange: (fitted: boolean) => void;
  /** The browser cannot draw the floor. */
  readonly onUnavailable: () => void;
}

const boxOf = (a: FleetPoint, b: FleetPoint): FleetRect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

const touches = (box: FleetRect, rect: FleetRect) =>
  rect.x <= box.x + box.width &&
  box.x <= rect.x + rect.width &&
  rect.y <= box.y + box.height &&
  box.y <= rect.y + rect.height;

const pointRect = (point: FleetPoint): FleetRect => ({ ...point, width: 0, height: 0 });

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Puts every label where the frame left its anchor, joined to it by a line. */
function placeLabels(
  stage: HTMLElement,
  leads: { readonly lines: SVGPathElement | null; readonly dots: SVGPathElement | null },
  frame: FloorFrame,
  kept: ReadonlyMap<string, FleetPoint>,
): { readonly rects: ReadonlyMap<string, FleetRect>; readonly kept: Map<string, FleetPoint> } {
  const canvas = { width: stage.clientWidth, height: stage.clientHeight };
  const elements = new Map<string, HTMLElement>();
  const labels = [];
  for (const element of stage.querySelectorAll<HTMLElement>("[data-floor-label]")) {
    const id = element.dataset.floorLabel ?? "";
    const anchor = frame.anchors.get(id);
    elements.set(id, element);
    if (anchor === undefined) continue;
    labels.push({
      id,
      anchor,
      width: element.offsetWidth,
      height: element.offsetHeight,
      lift: element.dataset.floorKind === "cable" ? LIFT.cable : LIFT.item,
    });
  }
  // The fitted view is always laid out afresh, so coming back to it undoes what turning pushed.
  const placed = placeFloorLabels(labels, canvas, frame.fitted ? new Map() : kept, frame.faces);
  const rects = new Map<string, FleetRect>();
  const offsets = new Map<string, FleetPoint>();
  let lines = "";
  let dots = "";
  for (const { id, anchor } of labels) {
    const rect = placed.get(id);
    const element = elements.get(id);
    if (element === undefined) continue;
    // Out of view it has no place, but the arrow keys can still go to it.
    if (element.dataset.floorKind === "item") rects.set(id, rect ?? pointRect(anchor));
    if (rect === undefined) continue;
    offsets.set(id, { x: rect.x - anchor.x, y: rect.y - anchor.y });
    const x = Math.round(rect.x);
    const y = Math.round(rect.y);
    element.style.transform = `translate(${x}px, ${y}px)`;
    const edge =
      anchor.y > y + rect.height + 2 ? y + rect.height : anchor.y < y - 2 ? y : undefined;
    if (edge === undefined) continue;
    const inset = Math.min(12, rect.width / 2);
    lines += `M${clamp(anchor.x, x + inset, x + rect.width - inset)} ${edge}L${anchor.x} ${anchor.y}`;
    dots += `M${anchor.x} ${anchor.y}h0`;
  }
  for (const [id, element] of elements) element.toggleAttribute("data-off", !placed.has(id));
  leads.lines?.setAttribute("d", lines);
  leads.dots?.setAttribute("d", dots);
  return { rects, kept: offsets };
}

const connectedIds = (graph: FleetGraph) =>
  new Map(
    graph.nodes.flatMap((node) =>
      node.kind === "environment" ? [[node.id, node.phase === "connected"] as const] : [],
    ),
  );

/**
 * The machines standing on a floor around this app. The canvas is only a picture: each label over
 * it is the button for its machine, and the body under the label answers to the pointer the same.
 */
export function EnvironmentsFloor({
  ref,
  graph,
  stacks,
  environments,
  selection,
  selected,
  matches,
  onSelect,
  onTick,
  onLink,
  onToggleStack,
  onFittedChange,
  onUnavailable,
}: EnvironmentsFloorProps) {
  const gt = useGT();
  const appearance = useRenderedAppearance();
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [scene, setScene] = useState<FloorScene | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [pannable, setPannable] = useState(false);
  const [hover, setHover] = useState<FloorHit | null>(null);
  const [roving, setRoving] = useState(FLEET_CLIENT_NODE_ID);
  const [linkDrag, setLinkDrag] = useState<LinkDrag | null>(null);
  const [dragging, setDragging] = useState(false);
  // The selection box, in canvas pixels, while Shift is held through a drag on the floor.
  const [box, setBox] = useState<FleetRect | null>(null);
  const press = useRef<Press | null>(null);
  // A drag from a handle ends with a click on it; that click must not open the dialog.
  const swallowClick = useRef(false);
  const frame = useRef(NOTHING_DRAWN);
  const placed = useRef<ReturnType<typeof placeLabels>>({ rects: new Map(), kept: new Map() });
  const lines = useRef<SVGPathElement>(null);
  const dots = useRef<SVGPathElement>(null);
  const dragLine = useRef<SVGPathElement>(null);
  const dragHint = useRef<HTMLParagraphElement>(null);
  const pointer = useRef<{ clientX: number; clientY: number; mouse: boolean } | null>(null);
  const looking = useRef<number | null>(null);
  const leaving = useRef<number | null>(null);
  const wasConnected = useRef<ReadonlyMap<string, boolean> | null>(null);

  const plan: FloorPlan = planFleetFloor(graph, stacks);
  const height = width === null ? null : floorCanvasHeight(plan, width);
  const itemIds = new Set(plan.items.map((item) => item.id));
  const stackOf = (id: string) =>
    stacks.find((stack) => stack.id === id || fleetMoreNodeId(stack.id) === id);
  /** What stands for a machine: itself, or the closed group it is in. */
  const drawnFocus = (id: string): FleetFocus => {
    const stack = itemIds.has(id)
      ? undefined
      : stacks.find((entry) => entry.memberIds.includes(id));
    return stack === undefined ? { kind: "node", id } : { kind: "stack", id: stack.id };
  };
  const focusOf = (hit: FloorHit): FleetFocus | null => {
    if (hit.kind === "item") {
      const stack = stackOf(hit.id);
      return stack === undefined ? { kind: "node", id: hit.id } : { kind: "stack", id: stack.id };
    }
    const cable = plan.cables.find((entry) => entry.id === hit.id);
    if (cable === undefined) return null;
    // One cable to a group stands for many links: the group's details list them.
    const group = stackOf(cable.to) ?? stackOf(cable.from);
    if (group !== undefined) return { kind: "stack", id: group.id };
    const edge = cableEdge(graph, cable, selection);
    return edge === undefined ? null : { kind: "edge", id: edge.id };
  };

  const homeId = fleetHomeId(graph);
  const pointed = ((): FleetFocus | null => {
    if (hover === null || hover.id === FLEET_CLIENT_NODE_ID) return null;
    if (hover.kind === "item") return { kind: "node", id: hover.id };
    const id = plan.cables.find((cable) => cable.id === hover.id)?.edgeIds[0];
    return id === undefined ? null : { kind: "edge", id };
  })();
  const light = lightFloor(plan, {
    selection: selection?.kind === "node" ? drawnFocus(selection.id) : selection,
    pointed,
    home: homeId === null ? null : drawnFocus(homeId).id,
  });
  const canDrop =
    linkDrag === null
      ? null
      : new Set(
          plan.items
            .map((item) => item.id)
            .filter(
              (id) => fleetLinkAction(graph, stacks, selected, linkDrag.sourceId, id) !== null,
            ),
        );
  // A machine drawn on its own can be ticked for a batch link; the client and groups cannot.
  const tickable = (id: string) =>
    id !== FLEET_CLIENT_NODE_ID && itemIds.has(id) && stackOf(id) === undefined;

  const pointIn = (at: { readonly clientX: number; readonly clientY: number }): FleetPoint => {
    const bounds = stage?.getBoundingClientRect();
    return { x: at.clientX - (bounds?.left ?? 0), y: at.clientY - (bounds?.top ?? 0) };
  };
  const place = () => {
    if (stage === null) return;
    placed.current = placeLabels(
      stage,
      { lines: lines.current, dots: dots.current },
      frame.current,
      placed.current.kept,
    );
  };
  const onFrame = useStableCallback((next: FloorFrame) => {
    const last = frame.current;
    frame.current = next;
    if (last.anchors !== next.anchors) place();
    if (last.fitted !== next.fitted) onFittedChange(next.fitted);
    if (last.pannable !== next.pannable) setPannable(next.pannable);
  });
  const onSceneFailed = useEffectEvent(onUnavailable);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- owns the WebGL scene on the canvas, loaded as its own chunk
  useEffect(() => {
    if (canvas === null) return;
    let live = true;
    let created: FloorScene | null = null;
    void loadFloorScene()
      .then(({ createFloorScene }) => {
        if (!live) return;
        created = createFloorScene(canvas, { onFrame });
        setScene(created);
      })
      .catch(() => {
        if (live) onSceneFailed();
      });
    return () => {
      live = false;
      setScene(null);
      created?.dispose();
    };
  }, [canvas, onFrame]);
  // Before paint and in this order, so a floor that changes shape and height is drawn as one.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the plan and theme to the WebGL scene
  useLayoutEffect(() => {
    scene?.update(plan, appearance);
  }, [scene, plan, appearance]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands what is lit to the WebGL scene
  useLayoutEffect(() => {
    scene?.light(light);
  }, [scene, light]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sizes the WebGL scene, which then draws
  useLayoutEffect(() => {
    if (scene !== null && width !== null && height !== null) scene.resize(width, height);
  }, [scene, width, height]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- plays the scene's cheer when a connection comes up
  useEffect(() => {
    const now = connectedIds(graph);
    for (const [id, connected] of now) {
      if (connected && wasConnected.current?.get(id) === false) scene?.act(id, "cheer");
    }
    wasConnected.current = now;
  }, [scene, graph]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a render can add or resize labels, which are placed by measuring the DOM
  useLayoutEffect(() => place());

  const onWheel = useEffectEvent((event: WheelEvent) => {
    // Plain scrolling stays the page's; a pinch or Ctrl/Cmd + wheel zooms the map.
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    scene?.zoom(Math.exp(-event.deltaY * 0.01), pointIn(event), false);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the floor with ResizeObserver, and React's wheel listener is passive so it cannot stop the page zooming
  useEffect(() => {
    if (stage === null) return;
    const stopObserving = observeResize(stage, ([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      stopObserving();
      stage.removeEventListener("wheel", onWheel);
      if (looking.current !== null) cancelAnimationFrame(looking.current);
      if (leaving.current !== null) window.clearTimeout(leaving.current);
      looking.current = null;
      leaving.current = null;
    };
  }, [stage]);

  const focusLabel = (id: string) =>
    stage
      ?.querySelector<HTMLElement>(`[data-fleet-node="${CSS.escape(id)}"]`)
      ?.focus({ preventScroll: true });
  useImperativeHandle(ref, () => ({
    zoom: (factor, eased) => scene?.zoom(factor, undefined, eased),
    fit: () => scene?.fit(),
    find: (id) => {
      // Focus first: it brings the label into view as it is, and the search wants it nearer.
      focusLabel(id);
      scene?.reveal(drawnFocus(id).id, true);
    },
  }));

  /** What is under the pointer: a label, else what the scene drew there. */
  const hitAt = (at: { readonly clientX: number; readonly clientY: number }): FloorHit | null => {
    const under = document.elementFromPoint(at.clientX, at.clientY);
    if (stage === null || under === null || !stage.contains(under)) return null;
    const label = under.closest<HTMLElement>("[data-floor-label]");
    if (label === null) return scene?.hitAt(pointIn(at)) ?? null;
    return {
      kind: label.dataset.floorKind === "cable" ? "cable" : "item",
      id: label.dataset.floorLabel ?? "",
    };
  };
  const pointAt = (hit: FloorHit | null) => {
    if (hit === null) {
      leaving.current ??= window.setTimeout(() => {
        leaving.current = null;
        setHover(null);
      }, HOVER_GRACE_MS);
      return;
    }
    if (leaving.current !== null) window.clearTimeout(leaving.current);
    leaving.current = null;
    setHover((current) => (current?.kind === hit.kind && current.id === hit.id ? current : hit));
  };
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    pointer.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      mouse: event.pointerType === "mouse",
    };
    looking.current ??= requestAnimationFrame(() => {
      looking.current = null;
      const at = pointer.current;
      if (at === null || press.current !== null) return;
      if (at.mouse) scene?.lookAt(pointIn(at));
      const hit = hitAt(at);
      stage?.toggleAttribute("data-over", hit !== null);
      pointAt(hit);
    });
  };

  const activate = (
    hit: FloorHit,
    event: Pick<MouseEvent, "shiftKey" | "metaKey" | "ctrlKey">,
    byPointer: boolean,
  ) => {
    if (byPointer && hit.kind === "item") scene?.act(hit.id, "poke");
    if (
      hit.kind === "item" &&
      (event.shiftKey || event.metaKey || event.ctrlKey) &&
      tickable(hit.id)
    ) {
      onTick([hit.id], "toggle");
      return;
    }
    const focus = focusOf(hit);
    if (focus === null) return;
    const again = selection?.kind === focus.kind && selection.id === focus.id;
    // "And N more" only ever opens its group's list.
    const isMore = hit.kind === "item" && hit.id !== focus.id;
    onSelect(again && !isMore ? null : focus);
  };

  const drawLinkDrag = (sourceId: string, to: FleetPoint) => {
    const source = placed.current.rects.get(sourceId);
    if (source !== undefined) {
      dragLine.current?.setAttribute(
        "d",
        `M${source.x + source.width - 12} ${source.y + source.height / 2}L${to.x} ${to.y}`,
      );
    }
    if (dragHint.current !== null) {
      const room = (stage?.clientWidth ?? 0) - dragHint.current.offsetWidth - 6;
      dragHint.current.style.transform = `translate(${Math.min(to.x + 14, room)}px, ${to.y + 14}px)`;
    }
  };
  const dropTargetAt = (sourceId: string, event: PointerEvent) => {
    const hit = hitAt(event);
    return hit?.kind === "item" &&
      fleetLinkAction(graph, stacks, selected, sourceId, hit.id) !== null
      ? hit.id
      : null;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // One pointer owns a drag: a second finger neither restarts it nor ends it.
    if (event.button !== 0 || press.current !== null) return;
    const target = event.target as Element;
    const handle = target.closest<HTMLElement>("[data-floor-link]");
    if (handle === null && target.closest("[data-fleet-item]")) return;
    swallowClick.current = false;
    const from = pointIn(event);
    press.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      action:
        handle !== null
          ? { kind: "link", sourceId: handle.dataset.floorLink ?? "" }
          : { kind: event.shiftKey ? "box" : frame.current.pannable ? "pan" : "turn" },
      from,
      last: from,
      moved: false,
    };
    (handle ?? event.currentTarget).setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = press.current;
    if (current === null) {
      follow(event);
      return;
    }
    if (!isPressMove(current, event)) return;
    const to = pointIn(event);
    if (!current.moved && Math.hypot(to.x - current.from.x, to.y - current.from.y) < 4) return;
    const { action, last } = current;
    current.moved = true;
    current.last = to;
    if (action.kind === "link") {
      const { sourceId } = action;
      const overId = dropTargetAt(sourceId, event);
      drawLinkDrag(sourceId, to);
      setLinkDrag((was) => (was?.overId === overId ? was : { sourceId, overId }));
      return;
    }
    if (action.kind === "box") {
      setBox(boxOf(current.from, to));
      return;
    }
    setDragging(true);
    if (action.kind === "turn") scene?.turn(to.x - last.x);
    else scene?.pan(to.x - last.x, to.y - last.y);
  };
  const endPress = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const current = press.current;
    if (current === null || current.pointerId !== event.pointerId) return;
    const { action, moved } = current;
    press.current = null;
    setDragging(false);
    setBox(null);
    setLinkDrag(null);
    dragLine.current?.setAttribute("d", "");
    if (cancelled) return;
    if (action.kind === "link") {
      // Not moved, it is a click, which the handle gets as any button does.
      if (!moved) return;
      swallowClick.current = true;
      // Asked again at release: the floor can move under a pointer that has stopped.
      const overId = dropTargetAt(action.sourceId, event);
      if (overId !== null) onLink(action.sourceId, overId);
      return;
    }
    if (!moved) {
      const hit = hitAt(event);
      if (hit === null) {
        if (action.kind !== "box") onSelect(null);
        return;
      }
      activate(hit, event, true);
      if (hit.kind === "item") focusLabel(hit.id);
      return;
    }
    if (action.kind !== "box") return;
    const drawn = boxOf(current.from, pointIn(event));
    onTick(
      [...placed.current.rects].flatMap(([id, rect]) => {
        const anchor = frame.current.anchors.get(id);
        return tickable(id) &&
          (touches(drawn, rect) || (anchor !== undefined && touches(drawn, pointRect(anchor))))
          ? [id]
          : [];
      }),
      "add",
    );
  };
  const onPointerLeave = () => {
    pointer.current = null;
    stage?.removeAttribute("data-over");
    scene?.lookAt(null);
    pointAt(null);
  };

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const swallowed = swallowClick.current && event.detail > 0;
    swallowClick.current = false;
    // Safari does not focus a clicked button, so its keys would skip the map.
    target.closest<HTMLElement>("button[data-fleet-item]")?.focus({ preventScroll: true });
    const sourceId = target.closest<HTMLElement>("[data-floor-link]")?.dataset.floorLink;
    if (sourceId !== undefined) {
      if (!swallowed) onLink(sourceId, null);
      return;
    }
    const id = target.closest<HTMLElement>("[data-fleet-node]")?.dataset.fleetNode;
    if (id !== undefined) {
      activate({ kind: "item", id }, event, event.detail > 0);
      return;
    }
    const cable = target.closest<HTMLElement>("[data-floor-kind=cable]")?.dataset.floorLabel;
    if (cable !== undefined) activate({ kind: "cable", id: cable }, event, event.detail > 0);
  };

  const nodeUnder = (event: { readonly target: EventTarget }) =>
    (event.target as Element).closest<HTMLElement>("[data-fleet-node]")?.dataset.fleetNode;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const from = nodeUnder(event);
    const direction = ARROW_ROVE[event.key];
    if (event.shiftKey && (direction === "left" || direction === "right")) {
      scene?.turn(direction === "left" ? -TURN_STEP : TURN_STEP);
    } else if (event.key === " " && from !== undefined && tickable(from)) {
      // Space ticks the machine for a batch link; Enter still opens its details.
      if (!event.repeat) onTick([from], "toggle");
    } else if (direction !== undefined && from !== undefined) {
      const next = nextFleetNode(placed.current.rects, from, direction);
      if (next !== null) focusLabel(next);
    } else if (event.key === "+" || event.key === "=") scene?.zoom(1.25, undefined, false);
    else if (event.key === "-") scene?.zoom(0.8, undefined, false);
    else if (event.key === "0") scene?.fit(false);
    else if (event.key === "Escape" && selection !== null) {
      // Base UI's dialog closes on a document Esc listener.
      event.stopPropagation();
      onSelect(null);
    } else return;
    event.preventDefault();
  };
  // The keydown ticked the machine; without this the button would also click.
  const onKeyUp = (event: KeyboardEvent<HTMLDivElement>) => {
    const id = nodeUnder(event);
    if (event.key === " " && id !== undefined && tickable(id)) event.preventDefault();
  };
  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const id = target.closest<HTMLElement>("[data-floor-kind=item]")?.dataset.floorLabel;
    if (id === undefined) return;
    setRoving(id);
    pointAt({ kind: "item", id });
    // Tabbing back in can land on a machine panned out of view; a click cannot.
    if (target.matches(":focus-visible")) scene?.reveal(id);
  };

  const dropTarget = linkDrag?.overId ?? null;
  return (
    <div
      ref={setStage}
      role="group"
      tabIndex={-1}
      aria-label={gt`Map of your machines`}
      aria-description={`${gt`Arrow keys move between machines. Enter opens a machine's details, with its routes and links. Space selects a machine for linking several at once. Tab from an environment reaches its link button. Plus and minus zoom, zero fits the map.`} ${gt`Shift with the left or right arrow turns the map.`}`}
      data-dragging={dragging || undefined}
      data-pannable={pannable || undefined}
      className="relative min-h-45 cursor-grab touch-pan-y overflow-clip outline-none select-none data-dragging:cursor-grabbing data-over:not-data-dragging:cursor-pointer data-pannable:touch-none"
      style={height === null ? undefined : { height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => endPress(event, false)}
      onPointerCancel={(event) => endPress(event, true)}
      onLostPointerCapture={(event) => endPress(event, true)}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onFocus={onFocus}
      onBlur={() => pointAt(null)}
    >
      <canvas ref={setCanvas} aria-hidden className="absolute inset-0 size-full" />
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full text-muted-foreground"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
      >
        <path ref={lines} />
        <path ref={dots} strokeWidth="5" />
      </svg>
      <div className="pointer-events-none absolute inset-0">
        <EnvironmentsFloorLabels
          graph={graph}
          stacks={stacks}
          plan={plan}
          environments={environments}
          selection={selection}
          selected={selected}
          matches={matches}
          hoveredId={hover?.kind === "item" ? hover.id : null}
          linkDrag={linkDrag}
          canDrop={canDrop}
          brief={width !== null && width < plan.items.length * LABEL_ROOM}
          roving={roving}
          onToggleStack={onToggleStack}
        />
      </div>
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 z-1 size-full text-primary"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="5 4"
      >
        <path ref={dragLine} />
      </svg>
      <p
        ref={dragHint}
        role="status"
        className="pointer-events-none absolute top-0 left-0 z-2 rounded-md border border-border bg-popover px-2 py-1 text-2xs whitespace-nowrap text-popover-foreground shadow-sm/5 empty:hidden"
      >
        {linkDrag === null
          ? null
          : dropTarget === null
            ? gt`Drop on a machine to link`
            : actionText(
                fleetLinkAction(graph, stacks, selected, linkDrag.sourceId, dropTarget),
                graph.nodes.find((node) => node.id === dropTarget)?.label ?? "",
                gt,
              )}
      </p>
      {box === null ? null : (
        <div
          aria-hidden
          style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
          className="pointer-events-none absolute z-1 rounded-sm border border-primary bg-primary/10 forced-colors:border-2"
        />
      )}
    </div>
  );
}
