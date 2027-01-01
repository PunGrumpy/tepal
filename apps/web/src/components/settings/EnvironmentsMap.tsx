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
import { AuthAccessWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import { useGT, useMessages, plural, part, n } from "gt-react";
import { CircleHelpIcon, MaximizeIcon, MinusIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import {
  type ComponentProps,
  type MouseEvent,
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
import { textDirection } from "~/textDirection";
import {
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
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  buildFleetGraph,
  type FleetEnvironmentInput,
  type FleetEnvironmentNode,
  type FleetFocus,
  type FleetGraph,
  type FleetLinkAction,
  type FleetLinkOffer,
  fleetLinkAction,
  fleetLinkOffer,
  fleetMainRoutes,
  fleetSearch,
  fleetStacks,
  fleetUsualAccess,
  isLinkEdge,
} from "@t3tools/client-runtime/environments-map";
import { EnvironmentsFloor, type FloorHandle } from "./EnvironmentsFloor";
import { needsCodeText, routeKindLabel } from "./EnvironmentsFloorLabels";
import {
  AccessMeter,
  FleetDetails,
  type FleetDetailsProps,
  LinkKey,
} from "./EnvironmentsMapDetails";
import { LinkEnvironmentDialog, type LinkEnvironmentPrefill } from "./LinkedEnvironmentsSettings";
import { LinkSeveralEnvironmentsDialog } from "./LinkSeveralEnvironments";
import { SettingsSearchTarget } from "./settingsLayout";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const NO_STACKS: ReadonlySet<string> = new Set();
const NO_SELECTION: ReadonlySet<string> = new Set();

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
  > & {
    readonly footerId?: string;
    /** The browser cannot draw the map, so the list has to do. */
    readonly onUnavailable: () => void;
  },
) {
  const { graph, environments, connectProblem } = useFleetGraph();
  const [expanded, setExpanded] = useState(NO_STACKS);
  const stacks = fleetStacks(graph, expanded);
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
      <FleetMap
        graph={graph}
        stacks={stacks}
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
        onUnavailable={props.onUnavailable}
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
interface FleetMapProps extends Omit<
  ComponentProps<typeof EnvironmentsFloor>,
  "ref" | "matches" | "onFittedChange"
> {
  readonly onClearTicked: () => void;
  readonly onLinkSeveral: (sourceId: string) => void;
  readonly dropped: CodeOnlyDrop | null;
  readonly onLinkOne: (sourceId: string, targetId: string) => void;
  readonly onDismissDropped: () => void;
  /** A search landed on a machine drawn only inside a stack. */
  readonly onFind: (stackId: string, memberId: string) => void;
}

/** The floor with its toolbar: finding, ticking and linking machines, and the camera. */
function FleetMap({
  onClearTicked,
  onLinkSeveral,
  dropped,
  onLinkOne,
  onDismissDropped,
  onFind,
  ...scene
}: FleetMapProps) {
  const gt = useGT();
  const { graph, stacks, selection, selected, onSelect } = scene;
  const floor = useRef<FloorHandle>(null);
  const [query, setQuery] = useState("");
  const [fitted, setFitted] = useState(true);

  const matchIds = fleetSearch(graph, query);
  const matches = query.trim() === "" ? null : new Set(matchIds);
  const goToFirstMatch = () => {
    const first = matchIds[0];
    if (first === undefined) return;
    // Folded away: its stack's list in the details scrolls to it.
    const stack = stacks.find(
      (entry) =>
        entry.memberIds.includes(first) && !(entry.expanded && entry.shownIds.includes(first)),
    );
    if (stack === undefined) onSelect({ kind: "node", id: first });
    else onFind(stack.id, first);
    floor.current?.find(first);
  };
  // A button pressed from the keyboard moves the camera at once.
  const zoom = (factor: number, event: MouseEvent) => floor.current?.zoom(factor, event.detail > 0);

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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1.5 pt-1.5 pb-1.5">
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
              onClick={(event) => zoom(0.8, event)}
            >
              <MinusIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Zoom in`}
              onClick={(event) => zoom(1.25, event)}
            >
              <PlusIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Fit the map to view`}
              disabled={fitted}
              onClick={() => floor.current?.fit()}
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
                <li>{gt`Drag the map to turn it.`}</li>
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
      <EnvironmentsFloor {...scene} ref={floor} matches={matches} onFittedChange={setFitted} />
    </div>
  );
}

/** The floor's lane patterns, small enough to sit in a line of text. */
const LANE_KEY: Record<ConnectionRouteKind, ReactNode> = {
  loopback: <path d="M2 5H20" strokeWidth="4" />,
  lan: <path d="M2 5H20" />,
  tailnet: (
    <>
      <path d="M2 5H20" strokeWidth="1" />
      <path d="M4 5h0M11 5h0M18 5h0" strokeWidth="4.4" />
    </>
  ),
  vpn: (
    <>
      <path d="M2 5H20" strokeWidth="1" />
      <path d="M4.5 5h3M14.5 5h3" strokeWidth="5" />
    </>
  ),
  public: <path d="M2 3H20M2 7H20" />,
  ssh: <path d="M3 2 6 5 3 8M9.5 2l3 3-3 3M16 2l3 3-3 3" />,
  relay: (
    <>
      <path d="M2 8H20" strokeWidth="1" />
      <path d="M2.5 8a3 3 0 0 1 6 0M8.5 8a3 3 0 0 1 6 0M14.5 8a3 3 0 0 1 6 0" />
    </>
  ),
};

function LaneKey({ kind }: { readonly kind: ConnectionRouteKind }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 22 10"
      className="h-2.5 w-[22px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {LANE_KEY[kind]}
    </svg>
  );
}

/** How the lines are read, with the access a link grants when the map does not name it. */
function FleetLegend({ graph }: { readonly graph: FleetGraph }) {
  const gt = useGT();
  const m = useMessages();
  const usual = fleetUsualAccess(graph);
  const kinds = new Set([...fleetMainRoutes(graph).values()].map((route) => route.routeKind));
  const linked = graph.edges.some(isLinkEdge);
  const row = "flex items-center gap-2";
  return (
    <ul
      aria-label={gt`How to read the lines`}
      className="mt-2.5 space-y-1 border-t border-border/60 pt-2.5 text-xs text-muted-foreground"
    >
      {[...kinds].map((kind) => (
        <li key={kind} className={row}>
          <LaneKey kind={kind} />
          {routeKindLabel(kind, gt)}
        </li>
      ))}
      {linked ? (
        <>
          <li className={row}>
            <LinkKey direction="out" />
            {gt({
              context: "map legend: machines the machine in focus is linked to",
            })`It can work on`}
          </li>
          <li className={row}>
            <LinkKey direction="in" />
            {gt({ context: "map legend: machines linked to the machine in focus" })`Can work on it`}
          </li>
          <li className={row}>
            <LinkKey direction="out" dash="4 4" />
            {gt`Not answering`}
          </li>
          <li className={row}>
            <svg
              aria-hidden
              viewBox="0 0 19 10"
              className="h-2.5 w-[19px] shrink-0"
              stroke="currentColor"
              strokeLinecap="round"
            >
              <path d="M2 2.5H17" strokeWidth="3" />
              <path d="M1 8H18" />
            </svg>
            {gt`A thin cable is read only`}
          </li>
        </>
      ) : null}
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
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/60 px-3 py-2 text-xs"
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
