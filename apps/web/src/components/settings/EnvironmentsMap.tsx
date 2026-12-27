import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
  type ConnectionRouteKind,
  connectionRouteId,
  connectionRouteKind,
  connectionRouteLabelText,
  connectionRoutes,
  routeHttpBaseUrl,
} from "@t3tools/client-runtime/connection";
import {
  ANOTHER_ADDRESS,
  linkableMachines,
  offersLinkedEnvironments,
} from "@t3tools/client-runtime/link-request";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { PeerLinkHealth } from "@t3tools/client-runtime/state/peerLinks";
import { AuthAccessWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import { useGT, useMessages, plural, part, n } from "gt-react";
import {
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CircleXIcon,
  ClockAlertIcon,
  CloudIcon,
  LaptopIcon,
  Link2Icon,
  type LucideIcon,
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  ServerIcon,
  TriangleAlertIcon,
  UnplugIcon,
  UnfoldVerticalIcon,
  FoldVerticalIcon,
  XIcon,
} from "lucide-react";
import {
  memo,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { hasCloudPublicConfig } from "~/cloud/publicConfig";
import { isElectron } from "~/env";
import { useLiveRefresh } from "~/hooks/useLiveRefresh";
import { useNowMinute } from "~/hooks/useNowMinute";
import { useStableCallback } from "~/hooks/useStableCallback";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import {
  type EnvironmentPresentation,
  useEnvironments,
  useRelayEnvironmentDiscovery,
  useRetainedRelayEnvironments,
} from "~/state/environments";
import { environmentIdsKey } from "~/state/environmentAtomList";
import { peerLinkEnvironment, peerLinkListsAtom, usePeerLinkHosts } from "~/state/peerLinks";
import { formatEnvironmentQueryError } from "~/state/query";
import { relayEnvironmentDiscovery } from "~/state/relay";
import { preparedConnectionsAtom, useEnvironmentsWithScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { accessConfig } from "../auth/ConnectAgentSurface";
import { connectionPhaseDotClassName } from "../ConnectionStatusDot";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  buildFleetGraph,
  anchorFleetView,
  fitFleetLayout,
  fleetCanvasHeight,
  FLEET_CLIENT_NODE_ID,
  fleetEnvironmentNodeId,
  fleetFocusRects,
  fleetLinkAction,
  fleetHomeId,
  fleetLinkLines,
  fleetLinkOffer,
  fleetMainRoutes,
  fleetMoreNodeId,
  fleetNameLines,
  fleetNeighborhood,
  fleetNodesInBox,
  fleetSearch,
  fleetLayoutWidth,
  fleetShapeKey,
  fleetStackPartial,
  fleetStacks,
  fleetUsualAccess,
  type FleetDirection,
  type FleetEnvironmentInput,
  type FleetEnvironmentNode,
  type FleetFocus,
  type FleetFoldGroup,
  type FleetGraph,
  type FleetHeldView,
  type FleetLayout,
  type FleetLinkAction,
  type FleetLinkEdge,
  type FleetLinkLine,
  type FleetLinkOffer,
  type FleetNode,
  type FleetRect,
  type FleetRegion,
  type FleetRouteState,
  type FleetStack,
  type FleetViewTransform,
  isLinkEdge,
  isRouteEdge,
  layoutFleetGraph,
  linkNeedsAttention,
  linkTroubleRank,
  zoomFleetView,
  nextFleetNode,
} from "@t3tools/client-runtime/environments-map";
import {
  AccessMeter,
  canWorkOnText,
  FleetDetails,
  type FleetDetailsProps,
  HealthGlyph,
  healthLabel,
  healthTone,
  LINE_TONE,
  LinkKey,
} from "./EnvironmentsMapDetails";
import { LinkEnvironmentDialog, type LinkEnvironmentPrefill } from "./LinkedEnvironmentsSettings";
import { LinkSeveralEnvironmentsDialog } from "./LinkSeveralEnvironments";
import { savedBackendStatus } from "./SavedEnvironmentRows";
import { SettingsSearchTarget } from "./settingsLayout";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { isPressMove } from "~/lib/pressPointer";

type GT = ReturnType<typeof useGT>;
type Messages = ReturnType<typeof useMessages>;

/** The canvas takes the height its map needs; past this the fit shrinks the map instead. */
const CANVAS_HEIGHT = { min: 180, max: 2400 };
const ARROW_ROVE: Record<string, FleetDirection> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};
const NO_STACKS: ReadonlySet<string> = new Set();
const NO_SELECTION: ReadonlySet<string> = new Set();
/** Search centres a machine it cannot read where it is, at a scale it can. */
const FOUND_MIN_SCALE = 0.85;

/** What an opened stack adds fades in over the same time the view takes to make room for it. */
const APPEAR =
  "transition-opacity duration-200 ease-out starting:opacity-0 motion-reduce:transition-none";

/** Dashes repeat a link's health without colour, one pattern per kind of trouble. */
function healthDash(health: PeerLinkHealth): string | undefined {
  if (health.kind === "expired") return "1 5";
  if (health.kind === "failing") return "8 3 1 3";
  return health.kind === "unreachable" ? "4 4" : undefined;
}

/** Worst first: a machine several hosts link to wears the health of its most troubled link. */
const byTrouble = (left: FleetLinkEdge, right: FleetLinkEdge) =>
  linkTroubleRank(left.health) - linkTroubleRank(right.health);

/** A machine's outline carries its link's health too. */
function healthBorder(health: PeerLinkHealth): string {
  if (health.kind === "expired") return "border-dotted border-destructive/70";
  if (health.kind === "failing") return "border-destructive/70";
  if (health.kind === "unreachable") return "border-dashed border-foreground/35";
  return health.expiresInDays === null ? "border-border" : "border-warning/70";
}

function routeKindLabel(kind: ConnectionRouteKind, gt: GT): string {
  switch (kind) {
    case "relay":
      return "T3 Connect";
    case "loopback":
      return gt`This device`;
    case "lan":
      return "LAN";
    case "tailnet":
      return "Tailscale";
    case "vpn":
      return "VPN";
    case "ssh":
      return "SSH";
    case "public":
      return gt({ context: "how an environment is reached: over the internet" })`Public address`;
  }
}

function routeStateLabel(state: FleetRouteState, gt: GT): string {
  switch (state) {
    case "in-use":
      return gt`In use`;
    case "standby":
      return gt({ context: "a network route that is saved but not carrying traffic" })`Standby`;
    case "trying":
      return gt`Connecting`;
    case "down":
      return gt`Not connected`;
    case "idle":
      return gt`Not in use`;
    case "refused":
      return gt`Sign-in refused`;
    case "offered":
      return gt`Not added`;
  }
}

/** Asks T3 Connect for the account's machines once, as the list's own rows do on mount. */
function useConnectMachines() {
  const gt = useGT();
  const m = useMessages();
  const discovery = useRelayEnvironmentDiscovery();
  const refresh = useAtomCommand(relayEnvironmentDiscovery.refresh, { reportFailure: false });
  const discoverIfUnasked = useEffectEvent(() => {
    if (hasCloudPublicConfig() && !discovery.listed && !discovery.refreshing) void refresh();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- one T3 Connect listing when the map mounts, the request the list makes on mount
  useEffect(() => {
    discoverIfUnasked();
  }, []);
  const machines = useRetainedRelayEnvironments();
  // A failed listing is not an account with no machines: say so, with a way to ask again.
  const message = discovery.refreshing
    ? null
    : discovery.offline && !discovery.listed
      ? gt`You appear to be offline.`
      : thrownErrorMessage(Option.getOrNull(discovery.error), m);
  return {
    machines,
    problem: message === null ? null : { message, retry: () => void refresh() },
  };
}

function useFleetGraph() {
  const gt = useGT();
  const m = useMessages();
  const { environments } = useEnvironments();
  const hosts = usePeerLinkHosts();
  const nowMinute = useNowMinute();
  const hostsKey = environmentIdsKey(hosts.map((host) => host.environmentId));
  const lists = useAtomValue(peerLinkListsAtom(hostsKey));
  const registry = useContext(RegistryContext);
  // Links made from another client or the CLI bump nothing these lists read, so coming back to
  // the window asks again, as the list view does, and so does a change in which machines can be
  // asked. Listing probes every linked machine: too costly for a timer.
  useLiveRefresh(
    () => {
      for (const host of hosts) {
        const list = peerLinkEnvironment.list({ environmentId: host.environmentId, input: {} });
        if (!registry.get(list).waiting) registry.refresh(list);
      }
    },
    { key: `environments-map:${hostsKey}`, intervalMs: null, refreshOnShow: true },
  );
  const prepared = useAtomValue(
    preparedConnectionsAtom(
      environmentIdsKey(environments.map((environment) => environment.environmentId)),
    ),
  );
  const writable = useEnvironmentsWithScope(environments, AuthAccessWriteScope);
  const { machines: connect, problem: connectProblem } = useConnectMachines();
  const machines = linkableMachines({
    environments,
    threadEnvironmentId: null,
    links: [],
    connect,
  });
  const machineById = new Map(machines.map((machine) => [machine.environmentId, machine]));
  const listByHost = new Map(hosts.map((host, index) => [host.environmentId, lists[index]]));
  const inputs = environments.map((environment, index): FleetEnvironmentInput => {
    const list = listByHost.get(environment.environmentId);
    const connected = environment.connection.phase === "connected";
    const active = connected ? Option.getOrNull(prepared[index] ?? Option.none()) : null;
    const offersLinks = offersLinkedEnvironments(environment.serverConfig);
    return {
      environmentId: environment.environmentId,
      label: environment.label,
      machine: machineById.get(environment.environmentId)?.machine ?? null,
      phase: environment.connection.phase,
      enabled: environment.entry.enabled,
      routes: connectionRoutes(environment.entry).map((route) => ({
        id: connectionRouteId(route.target),
        kind: connectionRouteKind(route),
        ...(connectionRouteKind(route) === "tailnet" &&
        routeHttpBaseUrl(route)?.startsWith("https:") === true
          ? { label: connectionRouteLabelText(route, m) }
          : {}),
      })),
      activeRouteId: active === null ? null : connectionRouteId(active.target),
      refusedRouteIds: environment.refusedRouteIds,
      offersLinks,
      canWriteAccess: writable.has(environment.environmentId),
      hasLinkAddress: (machineById.get(environment.environmentId)?.urls.length ?? 0) > 0,
      outgoing:
        list === undefined
          ? { state: connected && !offersLinks ? "off" : "unknown" }
          : list._tag === "Success"
            ? { state: "loaded", links: list.value.links }
            : list._tag === "Failure"
              ? { state: "error", message: formatEnvironmentQueryError(list.cause, m) }
              : { state: "loading" },
    };
  });
  const graph = buildFleetGraph({
    clientLabel: isElectron ? gt`This app` : gt`This browser`,
    environments: inputs,
    connectMachines: machines
      .filter((machine) => machine.connectOnly)
      .map((machine) => ({
        environmentId: machine.environmentId,
        label: machine.label,
        machine: machine.machine,
        availability: connect.get(machine.environmentId)?.availability ?? "checking",
      })),
    now: DateTime.makeUnsafe(nowMinute),
  });
  return { graph, environments, connectProblem };
}

/**
 * The layout for the graph's current shape at the canvas's width; a health or status change
 * reuses the last one.
 */
function useFleetLayout(
  graph: FleetGraph,
  stacks: ReadonlyArray<FleetStack>,
  shapeKey: string,
  canvasWidth: number | null,
) {
  const width = canvasWidth === null ? undefined : fleetLayoutWidth(canvasWidth);
  const key = `${shapeKey}\n${width}`;
  const [laid, setLaid] = useState(() => ({ key, layout: layoutFleetGraph(graph, stacks, width) }));
  if (laid.key === key) return laid;
  const next = { key, layout: layoutFleetGraph(graph, stacks, width) };
  setLaid(next);
  return next;
}

interface LinkRequest {
  readonly serial: number;
  readonly environmentId: EnvironmentId;
  readonly prefill: LinkEnvironmentPrefill;
  readonly open: boolean;
}

interface BatchRequest {
  readonly serial: number;
  readonly environmentId: EnvironmentId;
  readonly preset: ReadonlyArray<EnvironmentId>;
  /** The machines were dropped on or selected for this link, so the dialog lists only them. */
  readonly presetOnly: boolean;
  readonly open: boolean;
}

/** A drop the client cannot link in one go, explained where it happened. */
type CodeOnlyDrop = Extract<FleetLinkAction, { kind: "code-only" }>;

/**
 * Every machine this app knows about, how it reaches each one, and which of them are linked.
 * Selecting a machine shows the controls the list has for it.
 */
export function EnvironmentsMap(
  props: Pick<
    FleetDetailsProps,
    "renderSavedEnvironment" | "renderConnectMachine" | "onAddEnvironment"
  > & { readonly footerId?: string },
) {
  const { graph, environments, connectProblem } = useFleetGraph();
  const [expanded, setExpanded] = useState(NO_STACKS);
  const stacks = fleetStacks(graph, expanded);
  const key = fleetShapeKey(graph, stacks);
  const [picked, setPicked] = useState<FleetFocus | null>(null);
  // Machines ticked for a batch link: apart from `picked`, which is what the details show.
  const [ticked, setTicked] = useState(NO_SELECTION);
  // The machine a search landed on inside a stack, for the stack's list to scroll to.
  const [found, setFound] = useState<string | null>(null);
  const [linkRequest, setLinkRequest] = useState<LinkRequest | null>(null);
  const [batchRequest, setBatchRequest] = useState<BatchRequest | null>(null);
  const [dropped, setDropped] = useState<CodeOnlyDrop | null>(null);
  const selection =
    picked === null
      ? null
      : (picked.kind === "stack"
            ? stacks
            : picked.kind === "node"
              ? graph.nodes
              : graph.edges
          ).some((item) => item.id === picked.id)
        ? picked
        : null;
  // A machine that left the map leaves the selection with it.
  const selected =
    ticked.size === 0
      ? NO_SELECTION
      : new Set(graph.nodes.filter((node) => ticked.has(node.id)).map((node) => node.id));
  const toggleStack = (stackId: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(stackId)) next.add(stackId);
      return next;
    });
  const tick = (ids: ReadonlyArray<string>, mode: "toggle" | "add") =>
    setTicked((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (mode === "toggle" && next.delete(id)) continue;
        next.add(id);
      }
      return next;
    });
  const openLinkDialog = (
    environmentId: EnvironmentId,
    offer: Extract<FleetLinkOffer, { kind: "link" }> | null,
  ) => {
    setDropped(null);
    setLinkRequest((current) => ({
      serial: (current?.serial ?? 0) + 1,
      environmentId,
      open: true,
      prefill:
        offer === null
          ? { choice: null }
          : offer.target.kind === "machine"
            ? { choice: offer.target.environmentId }
            : {
                choice: ANOTHER_ADDRESS,
                address: offer.target.addresses[0] ?? "",
                ...(offer.target.addresses.length > 1
                  ? { alternateAddresses: offer.target.addresses.slice(1) }
                  : {}),
                ...(offer.target.saved ? { saved: true } : {}),
                ...(offer.target.expected ? { expected: offer.target.expected } : {}),
                ...(offer.target.through ? { through: offer.target.through } : {}),
              },
    }));
  };
  /** One link from `sourceId` to `targetId`, whatever is selected. */
  const requestOneLink = (sourceId: string, targetId: string) => {
    const offer = fleetLinkOffer(graph, sourceId, targetId);
    if (offer.kind === "link") openLinkDialog(offer.sourceEnvironmentId, offer);
  };
  // One way in for every gesture: the handle, a drop, the details and the toolbar.
  const requestLink = (sourceId: string, targetId: string | null) => {
    const action = fleetLinkAction(graph, stacks, selected, sourceId, targetId);
    if (action === null) return;
    if (action.kind === "code-only") {
      setDropped(action);
      return;
    }
    if (action.kind === "batch") {
      setDropped(null);
      setBatchRequest((current) => ({
        serial: (current?.serial ?? 0) + 1,
        environmentId: action.sourceEnvironmentId,
        preset: action.environmentIds,
        presetOnly: true,
        open: true,
      }));
      return;
    }
    openLinkDialog(action.sourceEnvironmentId, action.offer);
  };
  const requestBatch = (sourceId: string) => {
    const source = graph.nodes.find((node) => node.id === sourceId);
    if (source?.kind !== "environment" || source.linking !== "ready") return;
    const action = fleetLinkAction(graph, stacks, selected, sourceId, null);
    setDropped(null);
    setBatchRequest((current) => ({
      serial: (current?.serial ?? 0) + 1,
      environmentId: source.environmentId,
      preset: action?.kind === "batch" ? action.environmentIds : [],
      presetOnly: false,
      open: true,
    }));
  };
  const select = (focus: FleetFocus | null) => {
    setPicked(focus);
    setFound(null);
  };
  return (
    <>
      <FleetCanvas
        graph={graph}
        stacks={stacks}
        shapeKey={key}
        environments={environments}
        selection={selection}
        selected={selected}
        onSelect={select}
        onTick={tick}
        onClearTicked={() => setTicked(NO_SELECTION)}
        onLink={requestLink}
        onLinkSeveral={requestBatch}
        dropped={dropped}
        onLinkOne={requestOneLink}
        onDismissDropped={() => setDropped(null)}
        onToggleStack={toggleStack}
        onFind={(stackId, memberId) => {
          setPicked({ kind: "stack", id: stackId });
          setFound(memberId);
        }}
      />
      <SettingsSearchTarget id={props.footerId}>
        <FleetDetails
          {...props}
          graph={graph}
          stacks={stacks}
          environments={environments}
          connectProblem={connectProblem}
          selection={selection}
          found={found}
          onSelect={select}
          onLinkFrom={(sourceId) => requestLink(sourceId, null)}
          onLinkBack={(edge) => requestOneLink(edge.to, edge.from)}
          onToggleStack={toggleStack}
        />
      </SettingsSearchTarget>
      {linkRequest ? (
        <LinkEnvironmentDialog
          key={linkRequest.serial}
          environmentId={linkRequest.environmentId}
          open={linkRequest.open}
          prefill={linkRequest.prefill}
          onOpenChange={(open) =>
            setLinkRequest((current) => (current === null ? null : { ...current, open }))
          }
        />
      ) : null}
      {batchRequest ? (
        <LinkSeveralEnvironmentsDialog
          key={batchRequest.serial}
          environmentId={batchRequest.environmentId}
          open={batchRequest.open}
          preset={batchRequest.preset}
          presetOnly={batchRequest.presetOnly}
          onOpenChange={(open) =>
            setBatchRequest((current) => (current === null ? null : { ...current, open }))
          }
        />
      ) : null}
    </>
  );
}

interface FleetSceneProps {
  readonly graph: FleetGraph;
  readonly stacks: ReadonlyArray<FleetStack>;
  readonly layout: FleetLayout;
  readonly environments: ReadonlyArray<EnvironmentPresentation>;
  readonly selection: FleetFocus | null;
  /** Machines ticked for a batch link. */
  readonly selected: ReadonlySet<string>;
  readonly onSelect: (focus: FleetFocus | null) => void;
  readonly onTick: (ids: ReadonlyArray<string>, mode: "toggle" | "add") => void;
  readonly onLink: (sourceId: string, targetId: string | null) => void;
  readonly onToggleStack: (stackId: string) => void;
}

interface FleetCanvasProps extends Omit<FleetSceneProps, "layout"> {
  /** The graph's shape. The canvas lays it out at its own width. */
  readonly shapeKey: string;
  readonly onClearTicked: () => void;
  readonly onLinkSeveral: (sourceId: string) => void;
  readonly dropped: CodeOnlyDrop | null;
  readonly onLinkOne: (sourceId: string, targetId: string) => void;
  readonly onDismissDropped: () => void;
  /** A search landed on a machine drawn only inside a stack. */
  readonly onFind: (stackId: string, memberId: string) => void;
}

function FleetCanvas({
  shapeKey: graphKey,
  onClearTicked,
  onLinkSeveral,
  dropped,
  onLinkOne,
  onDismissDropped,
  onFind,
  ...scene
}: FleetCanvasProps) {
  const gt = useGT();
  const { graph, stacks, selection, selected, onSelect, onTick } = scene;
  const [canvas, setCanvas] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  const { key: layoutKey, layout } = useFleetLayout(graph, stacks, graphKey, width);
  const [query, setQuery] = useState("");
  // A held view lasts while the map keeps its shape, whatever the width; otherwise it fits itself.
  const [manual, setManual] = useState<FleetHeldView | null>(null);
  // What was last drawn, to tell a stack opening or closing from any other change of shape.
  const [drawn, setDrawn] = useState({ graphKey, layoutKey, layout, stacks });
  const [dragging, setDragging] = useState(false);
  // The selection box, in canvas pixels, while Shift is held through a drag on empty canvas.
  const [box, setBox] = useState<FleetRect | null>(null);
  const drag = useRef<{
    readonly pointerId: number;
    readonly pointerType: string;
    readonly key: string;
    readonly mode: "pan" | "box";
    readonly x: number;
    readonly y: number;
    readonly left: number;
    readonly top: number;
    readonly origin: FleetViewTransform;
    moved: boolean;
  } | null>(null);
  if (drawn.layoutKey !== layoutKey) {
    setDrawn({ graphKey, layoutKey, layout, stacks });
    if (drawn.graphKey !== graphKey) {
      const toggled = stacks.find((stack) =>
        drawn.stacks.some((was) => was.id === stack.id && was.expanded !== stack.expanded),
      );
      const before = toggled === undefined ? undefined : drawn.layout.stacks.get(toggled.id);
      const after = toggled === undefined ? undefined : layout.stacks.get(toggled.id);
      if (width !== null && before !== undefined && after !== undefined) {
        // The stack stays where it is and the rest makes room, in the one render that opens it.
        const was = manual?.key === drawn.graphKey ? manual : null;
        const from = {
          width,
          height: was?.height ?? fleetCanvasHeight(drawn.layout, width, CANVAS_HEIGHT),
        };
        setManual(
          anchorFleetView({
            key: graphKey,
            from: {
              key: drawn.graphKey,
              held: was,
              view: was?.view ?? fitFleetLayout(drawn.layout, from),
              size: from,
              face: before.face,
            },
            stack: after,
            layout,
            bounds: CANVAS_HEIGHT,
          }),
        );
      } else if (manual !== null && manual.key !== "") {
        // Any other new shape drops the held view for good: returning to an old shape must
        // fit, not restore a pan made before the map changed.
        setManual({ ...manual, key: "" });
      }
    }
  }
  const held = manual?.key === graphKey ? manual : null;
  // Not measured: the height follows from the layout and the view, so it never feeds back.
  const size =
    width === null
      ? null
      : { width, height: held?.height ?? fleetCanvasHeight(layout, width, CANVAS_HEIGHT) };
  const view = held?.view ?? (size === null ? null : fitFleetLayout(layout, size));
  const glide = manual !== null && (held === null || held.glide);
  // A finger scrolls the page past a map that is all in view, and moves one that is not.
  const pannable =
    view !== null &&
    size !== null &&
    (layout.width * view.scale > size.width || layout.height * view.scale > size.height);
  const setView = (next: FleetViewTransform, eased: boolean) => {
    if (size === null) return;
    setManual({ key: graphKey, view: next, height: size.height, glide: eased, undo: null });
  };
  const zoom = (
    factor: number,
    anchor?: { readonly x: number; readonly y: number },
    eased = true,
  ) => {
    if (view === null || size === null) return;
    setView(
      zoomFleetView(
        view,
        factor,
        anchor ?? { x: size.width / 2, y: size.height / 2 },
        fitFleetLayout(layout, size).scale,
      ),
      eased,
    );
  };
  // Keeps the entry so the scene eases back to the fit; its stale key marks it as not held.
  const fit = () => setManual((current) => (current === null ? null : { ...current, key: "" }));
  const onWheel = useEffectEvent((event: WheelEvent) => {
    // Plain scrolling stays the page's; a pinch or Ctrl/Cmd + wheel zooms the map.
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    zoom(
      Math.exp(-event.deltaY * 0.01),
      { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
      false,
    );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the canvas with ResizeObserver, and React's wheel listener is passive so it cannot stop the page zooming
  useEffect(() => {
    if (canvas === null) return;
    const stopObserving = observeResize(canvas, ([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      stopObserving();
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [canvas]);

  // Reads the view inside the updater so the scene's props stay the same while panning.
  const reveal = useStableCallback((rect: FleetRect) => {
    if (size === null) return;
    setManual((current) => {
      const shown = current?.key === graphKey ? current.view : fitFleetLayout(layout, size);
      const left = rect.x * shown.scale + shown.x;
      const top = rect.y * shown.scale + shown.y;
      const inside =
        left >= 0 &&
        top >= 0 &&
        left + rect.width * shown.scale <= size.width &&
        top + rect.height * shown.scale <= size.height;
      if (inside) return current;
      return {
        key: graphKey,
        height: size.height,
        glide: true,
        undo: null,
        view: {
          scale: shown.scale,
          x: size.width / 2 - (rect.x + rect.width / 2) * shown.scale,
          y: size.height / 2 - (rect.y + rect.height / 2) * shown.scale,
        },
      };
    });
  });
  const centre = (rect: FleetRect) => {
    if (size === null || view === null) return;
    const left = rect.x * view.scale + view.x;
    const top = rect.y * view.scale + view.y;
    if (
      view.scale >= FOUND_MIN_SCALE &&
      left >= 0 &&
      top >= 0 &&
      left + rect.width * view.scale <= size.width &&
      top + rect.height * view.scale <= size.height
    ) {
      return;
    }
    const scale = Math.max(view.scale, FOUND_MIN_SCALE);
    setView(
      {
        scale,
        x: size.width / 2 - (rect.x + rect.width / 2) * scale,
        y: size.height / 2 - (rect.y + rect.height / 2) * scale,
      },
      true,
    );
  };

  const matchIds = fleetSearch(graph, query);
  const matches = query.trim() === "" ? null : new Set(matchIds);
  const goToFirstMatch = () => {
    const first = matchIds[0];
    if (first === undefined) return;
    const rect = layout.nodes.get(first);
    if (rect !== undefined) {
      onSelect({ kind: "node", id: first });
      centre(rect);
      canvas
        ?.querySelector<HTMLElement>(`[data-fleet-node="${CSS.escape(first)}"]`)
        ?.focus({ preventScroll: true });
      return;
    }
    // Folded away: its stack's list in the details scrolls to it.
    const stack = stacks.find((entry) => entry.memberIds.includes(first));
    const face = stack === undefined ? undefined : layout.stacks.get(stack.id)?.face;
    if (stack === undefined || face === undefined) return;
    onFind(stack.id, first);
    centre(face);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // One pointer owns a drag: a second finger neither restarts it nor ends it.
    if (event.button !== 0 || view === null || drag.current !== null) return;
    if ((event.target as Element).closest("[data-fleet-item]")) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    drag.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      key: layoutKey,
      mode: event.shiftKey ? "box" : "pan",
      x: event.clientX,
      y: event.clientY,
      left: bounds.left,
      top: bounds.top,
      origin: view,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const boxAt = (current: NonNullable<typeof drag.current>, event: PointerEvent): FleetRect => ({
    x: Math.min(current.x, event.clientX) - current.left,
    y: Math.min(current.y, event.clientY) - current.top,
    width: Math.abs(event.clientX - current.x),
    height: Math.abs(event.clientY - current.y),
  });
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (current === null || !isPressMove(current, event)) return;
    // The map was laid out again mid-drag, so the origin belongs to a view that is gone.
    if (current.key !== layoutKey) {
      drag.current = null;
      setDragging(false);
      setBox(null);
      return;
    }
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.moved && Math.hypot(dx, dy) < 4) return;
    current.moved = true;
    if (current.mode === "box") {
      setBox(boxAt(current, event));
      return;
    }
    setDragging(true);
    setView({ ...current.origin, x: current.origin.x + dx, y: current.origin.y + dy }, false);
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const current = drag.current;
    if (current === null || current.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    setBox(null);
    if (cancelled) return;
    if (!current.moved) {
      if (current.mode === "pan") onSelect(null);
      return;
    }
    if (current.mode !== "box" || current.key !== layoutKey) return;
    const drawn = boxAt(current, event);
    // The box is in screen space: a zoom made mid-drag moved the map under it.
    const origin = view ?? current.origin;
    onTick(
      fleetNodesInBox(layout, {
        x: (drawn.x - origin.x) / origin.scale,
        y: (drawn.y - origin.y) / origin.scale,
        width: drawn.width / origin.scale,
        height: drawn.height / origin.scale,
      }),
      "add",
    );
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") zoom(1.25);
    else if (event.key === "-") zoom(0.8);
    else if (event.key === "0") fit();
    else if (event.key === "Escape" && selection !== null) {
      // Base UI's dialog closes on a document Esc listener.
      event.stopPropagation();
      onSelect(null);
    } else return;
    event.preventDefault();
  };

  const sources = graph.nodes.filter(
    (node): node is FleetEnvironmentNode => node.kind === "environment" && node.linking === "ready",
  );
  // The environment in the details is the one the user means; a lone one needs no asking.
  const source =
    sources.find((node) => selection?.kind === "node" && node.id === selection.id) ??
    (sources.length === 1 ? sources[0] : undefined);
  const selectSeveral = gt`Shift-click or Shift-drag to select several`;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-t-2xl bg-background/50 px-1.5 pt-1.5 pb-1.5">
        <div className="w-48">
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            {/* Native search inputs clear on Escape even during IME composition. */}
            <InputGroupInput
              size="sm"
              type="text"
              role="searchbox"
              enterKeyHint="search"
              value={query}
              aria-label={gt`Find a machine on the map`}
              placeholder={gt`Find a machine`}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // Enter and Escape that belong to an IME must not drive the map or close Settings.
                if (event.nativeEvent.isComposing || event.keyCode === 229) {
                  event.stopPropagation();
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  goToFirstMatch();
                } else if (event.key === "Escape" && query !== "") {
                  event.preventDefault();
                  event.stopPropagation();
                  setQuery("");
                }
              }}
            />
          </InputGroup>
        </div>
        <p role="status" className="min-w-0 text-2xs text-muted-foreground">
          {matches === null
            ? null
            : matchIds.length === 0
              ? gt`No machine by that name`
              : gt({ context: "how many machines a search by name found" })`${plural(
                  { count: matchIds.length },
                  {
                    one: part`${n} match`,
                    other: part`${n} matches`,
                  },
                )}`}
        </p>
        <div className="ml-auto flex items-center gap-2">
          {selected.size > 0 ? (
            <span className="flex items-center gap-1 text-2xs text-foreground">
              <span role="status" className="tabular-nums">
                {gt({ context: "how many machines are selected on a map" })`${plural(
                  { count: selected.size },
                  {
                    one: part`${n} selected`,
                    other: part`${n} selected`,
                  },
                )}`}
              </span>
              <Button size="xs" variant="ghost-muted" onClick={onClearTicked}>
                {gt({ context: "clears the selection of machines" })`Clear`}
              </Button>
            </span>
          ) : null}
          {sources.length === 0 ? null : source !== undefined ? (
            <SharedTooltipTrigger
              render={
                <Button size="xs" variant="outline" onClick={() => onLinkSeveral(source.id)}>
                  {gt`Link several…`}
                </Button>
              }
              label={selectSeveral}
            />
          ) : (
            <Menu>
              <SharedTooltipTrigger
                render={
                  <MenuTrigger
                    render={
                      <Button size="xs" variant="outline">
                        {gt`Link several…`}
                      </Button>
                    }
                  />
                }
                label={selectSeveral}
              />
              <MenuPopup align="end">
                {sources.map((node) => (
                  <MenuItem key={node.id} onClick={() => onLinkSeveral(node.id)}>
                    {gt({
                      context: "menu item: link several machines from this environment",
                    })`From ${{ source: node.label }}`}
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
          )}
          {/* Beside the canvas, not over it: nothing on the map can end up under the controls. */}
          <div className="flex items-center">
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Zoom out`}
              onClick={() => zoom(0.8)}
            >
              <MinusIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Zoom in`}
              onClick={() => zoom(1.25)}
            >
              <PlusIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Fit the map to view`}
              disabled={held === null}
              onClick={fit}
            >
              <MaximizeIcon />
            </Button>
          </div>
          <Popover>
            <PopoverTrigger
              render={
                <Button size="icon-xs" variant="ghost" aria-label={gt`How to use the map`}>
                  <CircleHelpIcon />
                </Button>
              }
            />
            <PopoverPopup align="end" width="sm" padding="compact">
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                <li>{gt`Select a machine to manage it.`}</li>
                {sources.length === 0 ? null : (
                  <>
                    <li>{gt`Drag a plus onto a machine to link them.`}</li>
                    <li>{selectSeveral}</li>
                  </>
                )}
                <li>{gt`A link reaches one machine and stops there.`}</li>
              </ul>
              <FleetLegend graph={graph} />
            </PopoverPopup>
          </Popover>
        </div>
      </div>
      {dropped === null ? null : (
        <CodeOnlyNotice
          graph={graph}
          dropped={dropped}
          onLinkOne={onLinkOne}
          onDismiss={onDismissDropped}
        />
      )}
      <div
        ref={setCanvas}
        data-dragging={dragging || undefined}
        data-glide={glide || undefined}
        data-pannable={pannable || undefined}
        className="relative min-h-45 cursor-grab touch-pan-y overflow-clip data-pannable:touch-none bg-background/50 select-none data-dragging:cursor-grabbing data-glide:transition-[height] data-glide:duration-200 data-glide:ease-out motion-reduce:transition-none"
        style={
          view === null || size === null
            ? undefined
            : {
                height: size.height,
              }
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => endDrag(event, false)}
        onPointerCancel={(event) => endDrag(event, true)}
        onLostPointerCapture={(event) => endDrag(event, true)}
        // Safari does not focus a clicked button, so its keys would skip the map.
        onClick={(event) =>
          (event.target as Element)
            .closest<HTMLElement>("button[data-fleet-item]")
            ?.focus({ preventScroll: true })
        }
        onKeyDown={onKeyDown}
      >
        {view === null ? null : (
          <div
            data-fleet-scene
            className="absolute top-0 left-0 origin-top-left in-data-dragging:will-change-transform in-data-glide:transition-transform in-data-glide:duration-200 in-data-glide:ease-out motion-reduce:transition-none"
            style={{
              width: layout.width,
              height: layout.height,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            }}
          >
            <FleetScene {...scene} layout={layout} matches={matches} onReveal={reveal} />
          </div>
        )}
        {box === null ? null : (
          <div
            aria-hidden
            style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
            className="pointer-events-none absolute rounded-sm border border-primary bg-primary/10 forced-colors:border-2"
          />
        )}
      </div>
    </div>
  );
}

/** How the lines are read, with the access a link grants when the map does not name it. */
function FleetLegend({ graph }: { readonly graph: FleetGraph }) {
  const gt = useGT();
  const m = useMessages();
  const usual = fleetUsualAccess(graph);
  const row = "flex items-center gap-2";
  return (
    <ul
      aria-label={gt`How to read the lines`}
      className="mt-2.5 space-y-1 border-t border-border/60 pt-2.5 text-xs text-muted-foreground"
    >
      <li className={row}>
        <LinkKey direction="out" />
        {gt({ context: "map legend: machines the machine in focus is linked to" })`It can work on`}
      </li>
      <li className={row}>
        <LinkKey direction="in" />
        {gt({ context: "map legend: machines linked to the machine in focus" })`Can work on it`}
      </li>
      <li className={row}>
        <LinkKey direction="out" dash="4 4" />
        {gt`Not answering`}
      </li>
      {usual === null ? null : (
        <li className={row}>
          <AccessMeter access={usual} className="text-foreground/70" />
          {gt({
            context: "map legend: the access level of every link that does not name another",
          })`${{ access: m(accessConfig[usual].label) }}, unless a link says otherwise`}
        </li>
      )}
    </ul>
  );
}

/** A state short enough for a card. The reason behind it is in the details and the name. */
function connectionStateText(
  node: FleetEnvironmentNode,
  environment: EnvironmentPresentation | undefined,
  refused: boolean,
  gt: GT,
): string {
  if (!node.enabled && node.phase !== "unsupported") {
    return gt({ context: "environment switched off" })`Off`;
  }
  if (refused) return gt`Sign-in refused`;
  switch (node.phase) {
    case "connected":
      return gt`Connected`;
    case "connecting":
      return gt`Connecting…`;
    case "reconnecting":
      return environment?.connection.awaitingApproval
        ? gt`Waiting for approval`
        : gt`Reconnecting…`;
    case "unsupported":
      return gt`Client not supported`;
    case "error":
      return gt`Connection failed`;
    case "offline":
      return gt`Offline`;
    case "available":
      return gt`Not connected`;
  }
}

/** What stands where a connected environment's links would, when they cannot be listed. */
function linksNoteText(outgoing: FleetEnvironmentNode["outgoing"], gt: GT): string | null {
  switch (outgoing) {
    case "loading":
      return gt`Loading links…`;
    case "error":
      return gt`Links could not be loaded`;
    case "off":
      return gt`Linked environments is off`;
    case "unknown":
      return gt`Links not readable from here`;
    case "loaded":
      return null;
  }
}

function connectAvailabilityText(
  availability: Extract<FleetNode, { kind: "connect" }>["availability"],
  gt: GT,
): string {
  switch (availability) {
    case "online":
      return gt`Relay online`;
    case "offline":
      return gt`Relay offline`;
    case "checking":
      return gt`Checking relay status…`;
    case "error":
      return gt`Relay status unavailable`;
  }
}

function linkSummary(edge: FleetLinkEdge, gt: GT, m: Messages): string {
  return `${m(accessConfig[edge.link.access].label)}, ${healthLabel(edge.health, gt)}`;
}

/** A link in words, for the pointer and for assistive tech. */
const linkName = (
  edge: FleetLinkEdge,
  labelOf: (id: string) => string,
  gt: GT,
  m: Messages,
): string =>
  gt`Link from ${{ source: labelOf(edge.from) }} to ${{ target: labelOf(edge.to) }}: ${{ summary: linkSummary(edge, gt, m) }}`;

/**
 * Says in place why a drop cannot be linked in one go, and offers what works: one machine at
 * a time, with a pairing code from it.
 */
function CodeOnlyNotice({
  graph,
  dropped,
  onLinkOne,
  onDismiss,
}: {
  readonly graph: FleetGraph;
  readonly dropped: CodeOnlyDrop;
  readonly onLinkOne: (sourceId: string, targetId: string) => void;
  readonly onDismiss: () => void;
}) {
  const gt = useGT();
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const source = byId.get(dropped.sourceId);
  const machines = dropped.machineIds.flatMap((id) => byId.get(id) ?? []);
  if (source === undefined || machines.length === 0) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/60 bg-background/50 px-3 py-2 text-xs"
    >
      <p className="min-w-0 flex-1 basis-64 text-muted-foreground">
        {needsCodeText(machines.length, gt)}
      </p>
      {/* Linking through an environment that already reaches these machines would be offered here. */}
      <Menu>
        <MenuTrigger
          render={
            <Button size="xs" variant="outline">
              {gt`Link one with a code…`}
            </Button>
          }
        />
        <MenuPopup align="end">
          {machines.map((machine) => (
            <MenuItem key={machine.id} onClick={() => onLinkOne(dropped.sourceId, machine.id)}>
              <span dir={textDirection(machine.label)}>{machine.label}</span>
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
      <Button size="icon-xs" variant="ghost" aria-label={gt`Dismiss`} onClick={onDismiss}>
        <XIcon />
      </Button>
    </div>
  );
}

const needsCodeText = (count: number, gt: GT) =>
  gt`${plural(
    { count },
    {
      one: part`${n} machine needs a pairing code`,
      other: part`${n} machines each need a pairing code`,
    },
  )}`;

function actionText(action: FleetLinkAction | null, target: string, gt: GT): string {
  if (action === null) return gt`Cannot link to this`;
  if (action.kind === "code-only") return needsCodeText(action.machineIds.length, gt);
  if (action.kind === "batch") {
    return gt`${plural(
      { count: action.environmentIds.length },
      {
        one: part`Link to ${n} machine`,
        other: part`Link to ${n} machines`,
      },
    )}`;
  }
  const { offer } = action;
  if (offer === null) return gt`Cannot link to this`;
  if (offer.path === "code-less") {
    return offer.renews ? gt`Renew link to ${{ target }}` : gt`Link to ${{ target }}`;
  }
  if (offer.path === "through-link") {
    return offer.renews ? gt`Renew link to ${{ target }}` : gt`Link to ${{ target }}`;
  }
  return offer.renews
    ? gt`Renew link to ${{ target }} with a pairing code`
    : gt`Link to ${{ target }} with a pairing code`;
}

function foldGroupLabel(group: FleetFoldGroup, gt: GT): string {
  switch (group) {
    case "offline":
      return gt`Offline`;
    case "off":
      return gt({ context: "environments the user has switched off in this app" })`Switched off`;
    case "update":
      return gt({
        context: "environments running a version this app cannot talk to",
      })`Need an update`;
    case "not-added":
      return gt`Not added`;
  }
}

type FleetCardFocus = Exclude<FleetFocus, { kind: "edge" }>;

/** What the pointer is on. A link on a card is that card's, so the lines stay with the card. */
type FleetHover =
  | FleetCardFocus
  | { readonly kind: "edge"; readonly id: string; readonly cardId: string | null };

const lineDash = (line: FleetLinkLine) =>
  line.edge === null ? undefined : healthDash(line.edge.health);

/** Servers go by the name of what they all are: a region of rented machines is the cloud. */
function regionTitle(
  region: FleetRegion,
  nodeById: ReadonlyMap<string, FleetNode>,
  gt: GT,
): { readonly label: string; readonly icon: LucideIcon } {
  switch (region.id) {
    case "servers": {
      const cloud = region.nodeIds.every((id) => {
        const node = nodeById.get(id);
        return node !== undefined && "machine" in node && node.machine === "cloud";
      });
      return cloud
        ? {
            label: gt({ context: "group of machines on a map: rented virtual machines" })`Cloud`,
            icon: CloudIcon,
          }
        : {
            label: gt({ context: "group of machines on a map" })`Servers`,
            icon: ServerIcon,
          };
    }
    case "computers":
      return {
        label: gt({ context: "group of machines on a map: desktops and laptops" })`Computers`,
        icon: LaptopIcon,
      };
    case "away":
      return { label: gt`Not connected`, icon: UnplugIcon };
    case "linked":
      return { label: gt`Linked machines`, icon: Link2Icon };
  }
}

/** Whether a linked machine answers, as a mark that reads without its colour. */
function LinkMark({ health }: { readonly health: PeerLinkHealth }) {
  const className = "size-4 shrink-0";
  if (health.kind === "expired") {
    return <CircleXIcon aria-hidden className={cn(className, "text-destructive")} />;
  }
  if (health.kind === "failing") {
    return <CircleAlertIcon aria-hidden className={cn(className, "text-destructive")} />;
  }
  if (health.kind === "unreachable") {
    return <CircleAlertIcon aria-hidden className={cn(className, "text-warning")} />;
  }
  return health.expiresInDays === null ? (
    <CircleCheckIcon aria-hidden className={cn(className, "text-success")} />
  ) : (
    <ClockAlertIcon aria-hidden className={cn(className, "text-warning")} />
  );
}

/** The top of a machine's card: what it is, how it is reached or doing, and its name. */
function CardHead({
  icon,
  label,
  cardWidth,
  mark,
  dimmed = false,
  children,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly cardWidth: number;
  readonly mark: ReactNode;
  readonly dimmed?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <span className={cn("flex w-full items-center gap-3", dimmed && "opacity-60")}>
      <span aria-hidden className="shrink-0 text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs leading-4 text-muted-foreground">{children}</span>
        <span
          className={cn(
            "text-sm leading-5 font-semibold",
            fleetNameLines(label, cardWidth) === 1
              ? "block truncate"
              : "line-clamp-2 wrap-anywhere",
          )}
          dir={textDirection(label)}
        >
          {label}
        </span>
      </span>
      <span aria-hidden className="flex w-4 shrink-0 justify-center">
        {mark}
      </span>
    </span>
  );
}

/** The links a card leaves out still say when one of them is in trouble. */
function MoreLinksMark({ edges }: { readonly edges: ReadonlyArray<FleetLinkEdge> }) {
  const worst = edges.toSorted(byTrouble)[0];
  return worst !== undefined && linkNeedsAttention(worst.health) ? (
    <LinkMark health={worst.health} />
  ) : (
    <span aria-hidden className="size-4 shrink-0" />
  );
}

interface LinkDrag {
  readonly sourceId: string;
  readonly x: number;
  readonly y: number;
  readonly overId: string | null;
}

const FleetScene = memo(function FleetScene({
  graph,
  stacks,
  layout,
  environments,
  selection,
  selected,
  matches,
  onSelect,
  onTick,
  onLink,
  onToggleStack,
  onReveal,
}: FleetSceneProps & {
  /** Machines a search names; the rest step back. Null when nothing is searched for. */
  readonly matches: ReadonlySet<string> | null;
  readonly onReveal: (rect: FleetRect) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [hover, setHover] = useState<FleetHover | null>(null);
  const [roving, setRoving] = useState(FLEET_CLIENT_NODE_ID);
  const [linkDrag, setLinkDrag] = useState<LinkDrag | null>(null);
  const handleDrag = useRef<{
    readonly pointerId: number;
    readonly pointerType: string;
    readonly x: number;
    readonly y: number;
    moved: boolean;
  } | null>(null);
  // A drag ends with a click on the handle it started from; that click must not open the dialog.
  const swallowClick = useRef(false);
  // The lines show one machine's links: the one pointed at, else the selected one, else this
  // one. Pointing at a line keeps it where it is and lets the others step back.
  const pointed = hover?.kind === "edge" ? hover.cardId : hover?.id;
  const homeId = fleetHomeId(graph);
  const home: FleetFocus | null = homeId === null ? null : { kind: "node", id: homeId };
  const focus: FleetFocus | null =
    pointed === undefined || pointed === null || pointed === FLEET_CLIENT_NODE_ID
      ? (selection ?? home)
      : { kind: stacks.some((stack) => stack.id === pointed) ? "stack" : "node", id: pointed };
  const lines =
    linkDrag !== null || focus === null
      ? []
      : fleetLinkLines(graph, stacks, layout, focus)
          // A dashed line goes under a solid one where they share a run.
          .toSorted(
            (a, b) => Number(lineDash(b) !== undefined) - Number(lineDash(a) !== undefined),
          );
  const pointedEdge = hover?.kind === "edge" ? hover.id : null;
  // Machines step back once something is selected; a passing pointer only moves the lines.
  const chosen =
    linkDrag !== null || selection === null ? null : fleetNeighborhood(graph, stacks, selection);
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const environmentById = new Map(
    environments.map((environment) => [
      fleetEnvironmentNodeId(environment.environmentId),
      environment,
    ]),
  );
  const links = graph.edges.filter(isLinkEdge);
  const usualAccess = fleetUsualAccess(graph);
  const labelOf = (id: string) => nodeById.get(id)?.label ?? "";
  const routeEdges = graph.edges.filter(isRouteEdge);
  const focusRects = fleetFocusRects(layout);
  const tabStop = focusRects.has(roving) ? roving : FLEET_CLIENT_NODE_ID;
  const isSelected = (kind: FleetFocus["kind"], id: string) =>
    selection?.kind === kind && selection.id === id;
  const fade = (dimmed: boolean) =>
    cn(
      "transition-opacity duration-150 motion-reduce:transition-none",
      dimmed && "opacity-50 forced-colors:opacity-60",
    );
  const mainRoutes = fleetMainRoutes(graph);
  const dragAction = (targetId: string) =>
    linkDrag === null
      ? null
      : fleetLinkAction(graph, stacks, selected, linkDrag.sourceId, targetId);
  // A stack fades as a whole, by the links and machines it stands for.
  const nodeDimmed = (id: string) =>
    layout.stacks.has(id)
      ? false
      : linkDrag !== null
        ? id !== linkDrag.sourceId && dragAction(id) === null
        : (chosen !== null && !chosen.nodes.has(id)) || (matches !== null && !matches.has(id));
  const stackDimmed = (stack: FleetStack) =>
    linkDrag !== null
      ? false
      : (chosen !== null && !stack.memberIds.some((id) => chosen.nodes.has(id))) ||
        (matches !== null && !stack.memberIds.some((id) => matches.has(id)));
  // A machine drawn on its own can be ticked for a batch link; the client and stacks cannot.
  const tickable = (id: string) => id !== FLEET_CLIENT_NODE_ID && layout.nodes.has(id);
  // A machine shown in the details but folded into a stack marks the stack it is in.
  const holdsSelection = (stack: FleetStack) =>
    selection?.kind === "node" &&
    !layout.nodes.has(selection.id) &&
    stack.memberIds.includes(selection.id);
  const hoverProps = (target: FleetHover) => ({
    onPointerEnter: () => setHover(target),
    onPointerLeave: () => setHover(null),
  });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const direction = ARROW_ROVE[event.key];
    const from = (event.target as HTMLElement).closest<HTMLElement>("[data-fleet-node]");
    if (event.key === " " && from !== null && tickable(from.dataset.fleetNode ?? "")) {
      // Space ticks the machine for a batch link; Enter still opens its details.
      event.preventDefault();
      if (!event.repeat) onTick([from.dataset.fleetNode ?? ""], "toggle");
      return;
    }
    if (direction === undefined || from === null) return;
    event.preventDefault();
    const next = nextFleetNode(focusRects, from.dataset.fleetNode ?? "", direction);
    const rect = next === null ? undefined : focusRects.get(next);
    if (next === null || rect === undefined) return;
    event.currentTarget
      .querySelector<HTMLElement>(`[data-fleet-node="${CSS.escape(next)}"]`)
      ?.focus({ preventScroll: true });
    onReveal(rect);
  };

  const focusProps = (target: FleetCardFocus, rect: FleetRect, label: string) => ({
    type: "button" as const,
    "data-fleet-item": "",
    "data-fleet-node": target.id,
    "aria-label": selected.has(target.id)
      ? gt({ context: "a machine ticked on a map" })`${{ label }}, selected`
      : label,
    "aria-pressed": isSelected(target.kind, target.id),
    tabIndex: target.id === tabStop ? 0 : -1,
    style: { left: rect.x, top: rect.y, width: rect.width, height: rect.height },
    onClick: (event: MouseEvent<HTMLElement>) => {
      if ((event.shiftKey || event.metaKey || event.ctrlKey) && tickable(target.id)) {
        onTick([target.id], "toggle");
        return;
      }
      onSelect(isSelected(target.kind, target.id) ? null : target);
    },
    // The keydown ticked the machine; without this the button would also click.
    onKeyUp: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === " " && tickable(target.id)) event.preventDefault();
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      setRoving(target.id);
      setHover(target);
      // Tabbing back in can land on a machine panned out of view; a click cannot.
      if (event.currentTarget.matches(":focus-visible")) onReveal(rect);
    },
    onBlur: () => setHover(null),
    ...hoverProps(target),
  });
  const nodeClass = (id: string) =>
    cn(
      "absolute flex cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:border-primary aria-pressed:bg-accent forced-colors:focus-visible:outline-2 forced-colors:aria-pressed:outline-2",
      fade(nodeDimmed(id)),
      linkDrag?.overId === id && "ring-2 ring-primary ring-inset",
    );

  const toScene = (event: PointerEvent<HTMLElement>) => {
    const bounds = event.currentTarget.closest("[data-fleet-scene]")?.getBoundingClientRect();
    if (!bounds || bounds.width === 0) return null;
    const scale = bounds.width / layout.width;
    return { x: (event.clientX - bounds.left) / scale, y: (event.clientY - bounds.top) / scale };
  };
  const dropTargetAt = (sourceId: string, event: PointerEvent<HTMLElement>) => {
    const over = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-fleet-node]")?.dataset.fleetNode;
    return over !== undefined && fleetLinkAction(graph, stacks, selected, sourceId, over) !== null
      ? over
      : null;
  };
  const handleProps = (sourceId: string) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || handleDrag.current !== null) return;
      swallowClick.current = false;
      handleDrag.current = {
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.clientX,
        y: event.clientY,
        moved: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const current = handleDrag.current;
      if (current === null || !isPressMove(current, event)) return;
      if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 4) {
        return;
      }
      current.moved = true;
      const point = toScene(event);
      if (point === null) return;
      setLinkDrag({ sourceId, ...point, overId: dropTargetAt(sourceId, event) });
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const current = handleDrag.current;
      if (current === null || current.pointerId !== event.pointerId) return;
      handleDrag.current = null;
      if (!current.moved) return;
      swallowClick.current = true;
      // Asked again at release: the map can move under a pointer that has stopped.
      const overId = dropTargetAt(sourceId, event);
      setLinkDrag(null);
      if (overId !== null) onLink(sourceId, overId);
    },
    onLostPointerCapture: () => {
      if (handleDrag.current === null) return;
      handleDrag.current = null;
      setLinkDrag(null);
    },
    onClick: () => {
      if (swallowClick.current) {
        swallowClick.current = false;
        return;
      }
      onLink(sourceId, null);
    },
  });

  const dragSource = linkDrag === null ? undefined : layout.ports.get(linkDrag.sourceId);
  const dragOver = linkDrag?.overId ?? null;
  const connected = (id: string) => {
    const node = nodeById.get(id);
    return node?.kind === "environment" && node.phase === "connected";
  };
  // Only the machine the lines belong to wears their colour, so it is plain whose links they are.
  const owner = linkDrag === null && focus?.kind === "node" ? focus.id : null;

  return (
    <div
      role="group"
      aria-label={gt`Map of your machines`}
      aria-description={gt`Arrow keys move between machines. Enter opens a machine's details, with its routes and links. Space selects a machine for linking several at once. Tab from an environment reaches its link button. Plus and minus zoom, zero fits the map.`}
      onKeyDown={onKeyDown}
    >
      {layout.regions.map((region) => {
        const { label, icon: Icon } = regionTitle(region, nodeById, gt);
        return (
          <div key={region.id} aria-hidden>
            <div
              style={{
                left: region.rect.x,
                top: region.rect.y,
                width: region.rect.width,
                height: region.rect.height,
              }}
              className="absolute rounded-2xl border border-border bg-foreground/2"
            />
            <span
              style={{ left: region.tag.x, top: region.tag.y }}
              className="absolute flex h-7 -translate-1/2 items-center gap-1.5 rounded-full border border-border border-t-foreground/20 bg-card px-3 text-sm whitespace-nowrap text-foreground"
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              {label}
            </span>
          </div>
        );
      })}
      {stacks.map((stack) => {
        const geometry = layout.stacks.get(stack.id);
        if (geometry === undefined) return null;
        const { face, tray, more } = geometry;
        const count = stack.memberIds.length;
        const range =
          stack.firstLabel === stack.lastLabel
            ? stack.firstLabel
            : `${stack.firstLabel} … ${stack.lastLabel}`;
        const rangeLabel =
          stack.firstLabel === stack.lastLabel ? (
            <span dir={textDirection(stack.firstLabel)}>{stack.firstLabel}</span>
          ) : (
            <>
              <span dir={textDirection(stack.firstLabel)}>{stack.firstLabel}</span> …{" "}
              <span dir={textDirection(stack.lastLabel)}>{stack.lastLabel}</span>
            </>
          );
        const group = stack.group === null ? null : foldGroupLabel(stack.group, gt);
        const [only] = stack.sources;
        const summary =
          group !== null
            ? range
            : stack.sources.length === 1 && only !== undefined
              ? gt`${{ access: m(accessConfig[only.access].label) }}. ${{ reachable: stack.reachable }} of ${{ count }} reachable`
              : gt`${{ reachable: stack.reachable }} of ${{ count }} reachable, from ${{ sources: stack.sources.length }} environments`;
        const spoken =
          group !== null
            ? gt`${{ group }}: ${{ count }} environments with no links, ${{ range }}`
            : gt`${{ range }}, ${{ count }} machines linked from ${{
                sources: stack.sources
                  .map((source) => nodeById.get(source.sourceId)?.label ?? "")
                  .join(", "),
              }}. ${{ summary }}`;
        const partial = fleetStackPartial(stack);
        // The room the card adds below its name when some machines do not answer.
        const partialBand = partial ? 24 : 0;
        const ToggleIcon = stack.expanded ? FoldVerticalIcon : UnfoldVerticalIcon;
        const hidden = count - stack.shownIds.length;
        return (
          <div key={stack.id} className={fade(stackDimmed(stack))}>
            {/* The card is the same open or closed, so it does not change under the pointer. */}
            {[8, 4].map((lift) => (
              <div
                key={lift}
                aria-hidden
                style={{
                  left: face.x + lift,
                  top: face.y - lift,
                  width: face.width,
                  height: face.height,
                }}
                className={cn(
                  "absolute rounded-xl border border-border bg-card transition-opacity duration-200 ease-out motion-reduce:transition-none",
                  group !== null && "border-dashed",
                  stack.expanded && "opacity-0",
                )}
              />
            ))}
            {tray === null ? null : (
              <div
                aria-hidden
                style={{ left: tray.x, top: tray.y, width: tray.width, height: tray.height }}
                className={cn(
                  "absolute rounded-xl border border-border/70 bg-foreground/3",
                  APPEAR,
                )}
              />
            )}
            <button
              {...focusProps({ kind: "stack", id: stack.id }, face, spoken)}
              className={cn(
                nodeClass(stack.id),
                "flex-col items-stretch overflow-clip rounded-xl border bg-card hover:border-foreground/40",
                partialBand > 0 ? "border-warning/60" : "border-border",
                group !== null && "border-dashed",
                holdsSelection(stack) && "ring-2 ring-primary ring-inset forced-colors:outline-2",
              )}
            >
              <span className="flex min-h-0 min-w-0 flex-1 flex-col justify-center px-3.5 pr-11">
                <span className="flex items-center gap-1.5">
                  <span
                    dir="auto"
                    className="truncate text-sm leading-5 font-semibold text-foreground"
                  >
                    {group ?? rangeLabel}
                  </span>
                  {group === null ? null : (
                    <span className="shrink-0 rounded-full bg-muted px-1.5 text-xs leading-4 text-muted-foreground tabular-nums forced-colors:border">
                      {count}
                    </span>
                  )}
                </span>
                {group !== null ? (
                  <span className="block truncate text-xs leading-4 text-muted-foreground">
                    {rangeLabel}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-xs leading-4 text-muted-foreground">
                    {only !== undefined && stack.sources.length === 1 ? (
                      <AccessMeter access={only.access} className="text-foreground/70" />
                    ) : null}
                    <span className="whitespace-nowrap tabular-nums">
                      {gt`${plural(
                        { machines: count },
                        {
                          one: part`${n} machine`,
                          other: part`${n} machines`,
                        },
                      )}`}
                    </span>
                  </span>
                )}
              </span>
              {partialBand === 0 ? null : (
                // The headline of a stack that is partly down: its own band, never cut short.
                <span
                  style={{ height: partialBand }}
                  className="flex shrink-0 items-center gap-1.5 border-t border-warning/30 bg-warning/16 px-3.5 text-xs leading-none font-medium text-warning-foreground forced-colors:border-t-2"
                >
                  <TriangleAlertIcon aria-hidden className="size-3 shrink-0 text-warning" />
                  <span className="shrink-0 whitespace-nowrap tabular-nums">
                    {gt({
                      context:
                        "on a card for a group of linked machines: how many of them answer right now",
                    })`${plural(
                      { reachable: stack.reachable },
                      {
                        "=0": "None reachable",
                        other: part`${n} reachable`,
                      },
                    )}`}
                  </span>
                  <span className="h-1 min-w-0 flex-1 overflow-clip rounded-full bg-warning/25 forced-colors:hidden">
                    <span
                      className="block h-full rounded-full bg-warning"
                      style={{ width: `${(stack.reachable / count) * 100}%` }}
                    />
                  </span>
                </span>
              )}
            </button>
            <button
              type="button"
              data-fleet-item=""
              tabIndex={stack.id === tabStop ? 0 : -1}
              aria-label={
                stack.expanded
                  ? gt`Collapse these machines`
                  : hidden > 0
                    ? gt`Show the first ${{ shown: stack.shownIds.length }} machines on the map`
                    : gt`Show each machine on the map`
              }
              aria-expanded={stack.expanded}
              style={{
                left: face.x + face.width - 36,
                top: face.y + (face.height - partialBand) / 2 - 12,
              }}
              className="absolute flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              onClick={() => onToggleStack(stack.id)}
            >
              <ToggleIcon aria-hidden className="size-4" />
            </button>
            {more === null ? null : (
              // The rest are never drawn: the details list every machine, and can be searched.
              <button
                type="button"
                data-fleet-item=""
                data-fleet-node={fleetMoreNodeId(stack.id)}
                tabIndex={fleetMoreNodeId(stack.id) === tabStop ? 0 : -1}
                style={{ left: more.x, top: more.y, width: more.width, height: more.height }}
                className={cn(
                  "absolute flex cursor-pointer items-center rounded-md border border-dashed border-foreground/30 px-2 text-xs leading-none text-muted-foreground outline-none hover:border-foreground/55 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  APPEAR,
                )}
                onClick={() => onSelect({ kind: "stack", id: stack.id })}
                onFocus={() => setRoving(fleetMoreNodeId(stack.id))}
              >
                <span className="truncate">
                  {gt({
                    context: "a card standing for the machines of a group that are not drawn",
                  })`and ${{ count: hidden }} more`}
                </span>
              </button>
            )}
          </div>
        );
      })}
      {graph.nodes.map((node) => {
        const rect = layout.nodes.get(node.id);
        if (rect === undefined) return null;
        const target = { kind: "node", id: node.id } as const;
        if (node.kind === "client") {
          return (
            <button
              key={node.id}
              {...focusProps(target, rect, node.label)}
              className="absolute flex cursor-pointer flex-col items-center justify-between rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:bg-accent"
            >
              <span
                className="max-w-full truncate text-sm leading-5 font-semibold text-foreground"
                dir={textDirection(node.label)}
              >
                {node.label}
              </span>
              <span className="flex size-9 items-center justify-center rounded-full bg-info/30">
                <span className="flex size-6 items-center justify-center rounded-full bg-info">
                  <span className="size-3.5 rounded-full bg-white forced-colors:border" />
                </span>
              </span>
            </button>
          );
        }
        if (rect.height < 32) {
          // Inside an open group: its name and state; the details have the rest.
          const worst = links.filter((edge) => edge.to === node.id).toSorted(byTrouble)[0];
          const state =
            node.kind === "target"
              ? worst === undefined
                ? ""
                : linkSummary(worst, gt, m)
              : node.kind === "connect"
                ? connectAvailabilityText(node.availability, gt)
                : connectionStateText(node, environmentById.get(node.id), false, gt);
          return (
            <button
              key={node.id}
              {...focusProps(target, rect, `${node.label}, ${state}`)}
              className={cn(
                nodeClass(node.id),
                "items-center gap-1.5 rounded-lg border border-border bg-card px-2 text-foreground hover:border-foreground/40",
                APPEAR,
              )}
            >
              {node.kind === "target" && worst !== undefined ? (
                <HealthGlyph health={worst.health} />
              ) : (
                <span
                  aria-hidden
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    node.kind === "environment" && node.enabled
                      ? connectionPhaseDotClassName(node.phase)
                      : "bg-muted-foreground/40",
                  )}
                />
              )}
              <span className="truncate text-xs leading-4" dir={textDirection(node.label)}>
                {node.label}
              </span>
            </button>
          );
        }
        const card = cn(
          nodeClass(node.id),
          "flex-col rounded-xl border border-border border-t-foreground/20 bg-card px-3.5 py-3 text-card-foreground hover:border-foreground/40",
          owner === node.id && "border-info border-t-info hover:border-info",
        );
        if (node.kind === "target") {
          const incoming = links.filter((edge) => edge.to === node.id);
          // One link in names its access here. Several are told apart by the machine in focus:
          // hovering or selecting a host shows what that host may do on this machine.
          const focused = incoming.filter((edge) =>
            lines.some((line) => line.edge?.id === edge.id && line.direction === "out"),
          );
          const shown =
            incoming.length === 1 ? incoming[0] : focused.length === 1 ? focused[0] : undefined;
          const first = shown ?? incoming.toSorted(byTrouble)[0];
          return (
            <button
              key={node.id}
              {...focusProps(
                target,
                rect,
                [
                  node.label,
                  gt`known only through a link`,
                  ...incoming.map(
                    (edge) =>
                      gt`from ${{ source: labelOf(edge.from) }}: ${{ summary: linkSummary(edge, gt, m) }}`,
                  ),
                ].join(", "),
              )}
              className={cn(
                card,
                first && linkNeedsAttention(first.health) && healthBorder(first.health),
              )}
            >
              <CardHead
                icon={<Link2Icon className="size-6" strokeWidth={1.15} />}
                label={node.label}
                cardWidth={rect.width}
                mark={first ? <LinkMark health={first.health} /> : null}
              >
                {first === undefined
                  ? null
                  : shown === undefined
                    ? gt({
                        context:
                          "how many machines hold a link to this machine; pairs with '# links out'",
                      })`${plural(
                        { count: incoming.length },
                        {
                          one: part`${n} link in`,
                          other: part`${n} links in`,
                        },
                      )}`
                    : linkNeedsAttention(first.health)
                      ? healthLabel(first.health, gt)
                      : m(accessConfig[first.link.access].label)}
              </CardHead>
            </button>
          );
        }
        if (node.kind === "connect") {
          return (
            <button
              key={node.id}
              {...focusProps(
                target,
                rect,
                gt`${{ label: node.label }}, on your T3 Connect account, not added to this app. ${{ status: connectAvailabilityText(node.availability, gt) }}`,
              )}
              className={cn(card, "border-dashed border-foreground/25")}
            >
              <CardHead
                icon={
                  <EnvironmentMachineIcon
                    kind={node.machine ?? "server"}
                    className="size-6"
                    strokeWidth={1.15}
                  />
                }
                label={node.label}
                cardWidth={rect.width}
                mark={null}
              >
                {gt`Not added`} · {connectAvailabilityText(node.availability, gt)}
              </CardHead>
            </button>
          );
        }
        const environment = environmentById.get(node.id);
        const routes = routeEdges.filter((edge) => edge.to === node.id);
        const state = connectionStateText(
          node,
          environment,
          routes.length > 0 && routes.every((edge) => edge.state === "refused"),
          gt,
        );
        const note = node.phase === "connected" ? linksNoteText(node.outgoing, gt) : null;
        const outgoing = links.filter((edge) => edge.from === node.id);
        const workOn = canWorkOnText(outgoing.length, gt);
        // The card's state is short; the name carries the reason and what it leaves unknown.
        const spoken =
          node.phase === "connected"
            ? `${state}, ${note ?? workOn}`
            : gt`${{ status: environment ? savedBackendStatus(environment, m).text : state }}. Links unknown`;
        const main = mainRoutes.get(node.id);
        const active = main?.state === "in-use" ? main : undefined;
        const dimmed = !node.enabled || node.phase === "unsupported";
        const port = layout.ports.get(node.id);
        const list = layout.lists.get(node.id);
        const worst = outgoing.toSorted(byTrouble)[0];
        return (
          <div key={node.id} className="group/machine">
            <button
              {...focusProps(
                target,
                rect,
                [
                  node.label,
                  spoken,
                  ...routes.map(
                    (edge) =>
                      `${edge.routeLabel ?? routeKindLabel(edge.routeKind, gt)}: ${routeStateLabel(edge.state, gt)}`,
                  ),
                ].join(", "),
              )}
              className={cn(
                card,
                dimmed && "border-dashed",
                linkDrag?.overId === node.id && "border-primary",
              )}
            >
              <CardHead
                icon={
                  <EnvironmentMachineIcon
                    kind={node.machine ?? "server"}
                    className="size-6"
                    strokeWidth={1.15}
                  />
                }
                label={node.label}
                cardWidth={rect.width}
                dimmed={dimmed}
                mark={
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full forced-colors:border",
                      node.enabled
                        ? connectionPhaseDotClassName(node.phase)
                        : "bg-muted-foreground/40",
                    )}
                  />
                }
              >
                {active === undefined
                  ? state
                  : `${active.routeLabel ?? routeKindLabel(active.routeKind, gt)}${routes.length > 1 ? ` +${routes.length - 1}` : ""}`}
              </CardHead>
              {list !== undefined && list.rows.size > 0 ? (
                <span className="mt-2.5 block pl-9 text-xs leading-4 text-muted-foreground">
                  {gt({
                    context: "on a machine's card, above the list of machines it is linked to",
                  })`Can work on`}
                </span>
              ) : list !== undefined ? (
                <span className="mt-1 flex h-4 items-center gap-1.5 pl-9 text-xs leading-4 text-muted-foreground">
                  {workOn}
                  {worst !== undefined && linkNeedsAttention(worst.health) ? (
                    <LinkMark health={worst.health} />
                  ) : null}
                </span>
              ) : note === null ? null : (
                <span
                  className={cn(
                    "mt-1 block w-full truncate pl-9 text-xs leading-4",
                    node.outgoing === "error" ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {note}
                </span>
              )}
            </button>
            {/* Pointer shortcuts only: each link is also a row in its machine's details. */}
            {outgoing.map((edge) => {
              const row = list?.rows.get(edge.id);
              if (row === undefined) return null;
              return (
                <button
                  key={edge.id}
                  type="button"
                  data-fleet-item=""
                  tabIndex={-1}
                  aria-pressed={isSelected("edge", edge.id)}
                  aria-label={linkName(edge, labelOf, gt, m)}
                  style={{ left: row.x, top: row.y, width: row.width, height: row.height }}
                  className={cn(
                    "absolute flex cursor-pointer items-center gap-2 rounded-md px-1.5 text-left text-sm leading-5 text-foreground outline-none hover:bg-accent aria-pressed:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    fade(nodeDimmed(node.id)),
                  )}
                  onClick={() =>
                    onSelect(isSelected("edge", edge.id) ? null : { kind: "edge", id: edge.id })
                  }
                  {...hoverProps({ kind: "edge", id: edge.id, cardId: node.id })}
                >
                  <LinkMark health={edge.health} />
                  <span className="min-w-0 flex-1 truncate" dir={textDirection(labelOf(edge.to))}>
                    {labelOf(edge.to)}
                  </span>
                  {/* The usual access is said once, in the help. A dropped connection is the
                      mark's to say, and the other machine's card gives the reason. */}
                  {linkNeedsAttention(edge.health) && edge.health.kind !== "unreachable" ? (
                    <span className={cn("shrink-0 text-xs", healthTone(edge.health))}>
                      {healthLabel(edge.health, gt)}
                    </span>
                  ) : edge.link.access === usualAccess ? null : (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {m(accessConfig[edge.link.access].label)}
                    </span>
                  )}
                </button>
              );
            })}
            {list?.more == null ? null : (
              <button
                type="button"
                data-fleet-item=""
                tabIndex={-1}
                style={{
                  left: list.more.rect.x,
                  top: list.more.rect.y,
                  width: list.more.rect.width,
                  height: list.more.rect.height,
                }}
                className={cn(
                  "absolute flex cursor-pointer items-center gap-2 rounded-md px-1.5 text-left text-sm leading-5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  fade(nodeDimmed(node.id)),
                )}
                onClick={() => onSelect(target)}
                {...hoverProps(target)}
              >
                <MoreLinksMark
                  edges={outgoing.filter((edge) => list.more?.edgeIds.includes(edge.id))}
                />
                {gt({
                  context: "a card standing for the machines of a group that are not drawn",
                })`and ${{ count: list.more.edgeIds.length }} more`}
              </button>
            )}
            {port !== undefined && node.linking === "ready" ? (
              <button
                type="button"
                data-fleet-item=""
                tabIndex={node.id === tabStop ? 0 : -1}
                aria-label={gt`Link ${{ label: node.label }} to another machine`}
                style={{ left: port.x - 10, top: port.y - 10 }}
                onFocus={(event) => {
                  // Its own bounds: it straddles the card's edge, so the card can be in view
                  // while half the handle is not.
                  if (event.currentTarget.matches(":focus-visible")) {
                    onReveal({ x: port.x - 10, y: port.y - 10, width: 20, height: 20 });
                  }
                }}
                className={cn(
                  "absolute z-1 flex size-5 cursor-crosshair touch-none items-center justify-center rounded-full bg-primary text-primary-foreground outline-none hover:scale-110 focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-inset motion-safe:transition-transform motion-safe:duration-150 forced-colors:border",
                  // Shown on the machine under the pointer; always there without a pointer that hovers.
                  linkDrag?.sourceId !== node.id &&
                    !isSelected("node", node.id) &&
                    "pointer-fine:not-focus-visible:not-group-hover/machine:not-group-focus-within/machine:opacity-0",
                )}
                {...handleProps(node.id)}
              >
                <PlusIcon aria-hidden className="size-3.5" />
              </button>
            ) : null}
          </div>
        );
      })}
      {/* Over the boxes, which the lines cross to reach their cards; only a line's end is hit. */}
      <svg
        width={layout.width}
        height={layout.height}
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        fill="none"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {layout.regions.map(({ id, route, nodeIds }) => {
          if (route === null) return null;
          const { x, y } = route.arrow;
          const live = nodeIds.some(connected);
          return (
            <g
              key={id}
              stroke="currentColor"
              className={live ? LINE_TONE.out : "text-foreground/30"}
            >
              <path d={route.d} strokeDasharray={live ? undefined : "4 4"} />
              <path d={`M${x - 4.5} ${y - 5}L${x} ${y}L${x + 4.5} ${y - 5}`} />
            </g>
          );
        })}
        {lines.map((line) => {
          const { edge, arrow } = line;
          const back = arrow.x + arrow.side * 5;
          return (
            <g
              key={line.key}
              stroke="currentColor"
              className={cn(
                LINE_TONE[line.direction],
                pointedEdge !== null && edge?.id !== pointedEdge && "opacity-30",
              )}
            >
              <path d={line.d} strokeDasharray={lineDash(line)} />
              <path
                d={`M${back} ${arrow.y - 4.5}L${arrow.x} ${arrow.y}L${back} ${arrow.y + 4.5}`}
              />
              {edge === null ? null : (
                <path
                  aria-hidden
                  data-fleet-item=""
                  d={line.end}
                  stroke="transparent"
                  strokeWidth="14"
                  strokeLinecap="butt"
                  className="pointer-events-auto cursor-pointer"
                  onClick={() =>
                    onSelect(isSelected("edge", edge.id) ? null : { kind: "edge", id: edge.id })
                  }
                  {...hoverProps({ kind: "edge", id: edge.id, cardId: null })}
                >
                  <title>{linkName(edge, labelOf, gt, m)}</title>
                </path>
              )}
            </g>
          );
        })}
        {linkDrag !== null && dragSource !== undefined ? (
          <path
            d={`M${dragSource.x} ${dragSource.y}C${dragSource.x + dragSource.side * 48} ${dragSource.y} ${linkDrag.x - dragSource.side * 48} ${linkDrag.y} ${linkDrag.x} ${linkDrag.y}`}
            stroke="currentColor"
            strokeDasharray="5 4"
            className="text-primary"
          />
        ) : null}
      </svg>
      {[...selected].map((id) => {
        const rect = layout.nodes.get(id);
        if (rect === undefined) return null;
        return (
          <span
            key={id}
            aria-hidden
            style={{
              left: rect.x - 3,
              top: rect.y - 3,
              width: rect.width + 6,
              height: rect.height + 6,
            }}
            className="pointer-events-none absolute rounded-2xl border-2 border-primary bg-primary/6"
          >
            <span className="absolute -top-2 -left-2 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground forced-colors:border">
              <CheckIcon className="size-2.5" strokeWidth={3} />
            </span>
          </span>
        );
      })}
      {linkDrag !== null ? (
        <DragHint x={linkDrag.x} y={linkDrag.y}>
          {dragOver !== null
            ? actionText(dragAction(dragOver), nodeById.get(dragOver)?.label ?? "", gt)
            : gt`Drop on a machine to link`}
        </DragHint>
      ) : null}
    </div>
  );
});

function DragHint({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <p
      role="status"
      style={{ left: x + 14, top: y + 14 }}
      className="pointer-events-none absolute z-10 rounded-md border border-border bg-popover px-2 py-1 text-2xs whitespace-nowrap text-popover-foreground shadow-sm/5"
    >
      {children}
    </p>
  );
}
