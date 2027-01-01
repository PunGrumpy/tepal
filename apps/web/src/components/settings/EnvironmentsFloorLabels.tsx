import { type ConnectionRouteKind } from "@t3tools/client-runtime/connection";
import { type FloorCable, type FloorPlan } from "@t3tools/client-runtime/environments-floor";
import {
  FLEET_CLIENT_NODE_ID,
  type FleetEnvironmentNode,
  type FleetFocus,
  type FleetFoldGroup,
  type FleetGraph,
  type FleetLinkAction,
  type FleetLinkEdge,
  type FleetNode,
  type FleetRouteEdge,
  type FleetRouteState,
  type FleetStack,
  fleetEnvironmentNodeId,
  fleetMainRoutes,
  fleetMoreNodeId,
  fleetStackPartial,
  isLinkEdge,
  isRouteEdge,
  linkNeedsAttention,
  linkTroubleRank,
} from "@t3tools/client-runtime/environments-map";
import { n, part, plural, useGT, useMessages } from "gt-react";
import { CheckIcon, FoldVerticalIcon, PlusIcon, UnfoldVerticalIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import type { EnvironmentPresentation } from "~/state/environments";
import { textDirection } from "~/textDirection";
import { accessConfig } from "../auth/ConnectAgentSurface";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { canWorkOnText, healthLabel } from "./EnvironmentsMapDetails";
import { savedBackendStatus } from "./SavedEnvironmentRows";

type GT = ReturnType<typeof useGT>;
type Messages = ReturnType<typeof useMessages>;

export function routeKindLabel(kind: ConnectionRouteKind, gt: GT): string {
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

type Tone = "muted" | "warning" | "destructive";

const TONE: Record<Tone, string> = {
  muted: "text-muted-foreground",
  warning: "text-warning-foreground",
  destructive: "text-destructive-foreground",
};

/** A state short enough for a label. The reason behind it is in the details and the name. */
function connectionState(
  node: FleetEnvironmentNode,
  environment: EnvironmentPresentation | undefined,
  refused: boolean,
  gt: GT,
): { readonly text: string; readonly tone: Tone } {
  if (!node.enabled && node.phase !== "unsupported") {
    return { text: gt({ context: "environment switched off" })`Off`, tone: "muted" };
  }
  if (refused) return { text: gt`Sign-in refused`, tone: "destructive" };
  switch (node.phase) {
    case "connected":
      return { text: gt`Connected`, tone: "muted" };
    case "connecting":
      return { text: gt`Connecting…`, tone: "warning" };
    case "reconnecting":
      return {
        text: environment?.connection.awaitingApproval
          ? gt`Waiting for approval`
          : gt`Reconnecting…`,
        tone: "warning",
      };
    case "unsupported":
      return { text: gt`Client not supported`, tone: "warning" };
    case "error":
      return { text: gt`Connection failed`, tone: "destructive" };
    case "offline":
      return { text: gt`Offline`, tone: "destructive" };
    case "available":
      return { text: gt`Not connected`, tone: "muted" };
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

const linkSummary = (edge: FleetLinkEdge, gt: GT, m: Messages) =>
  `${m(accessConfig[edge.link.access].label)}, ${healthLabel(edge.health, gt)}`;

export const needsCodeText = (count: number, gt: GT) =>
  gt`${plural(
    { count },
    {
      one: part`${n} machine needs a pairing code`,
      other: part`${n} machines each need a pairing code`,
    },
  )}`;

/** What letting go of a link handle over `target` would do. */
export function actionText(action: FleetLinkAction | null, target: string, gt: GT): string {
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
  if (offer.path !== "pairing-code") {
    return offer.renews ? gt`Renew link to ${{ target }}` : gt`Link to ${{ target }}`;
  }
  return offer.renews
    ? gt`Renew link to ${{ target }} with a pairing code`
    : gt`Link to ${{ target }} with a pairing code`;
}

/** Worst first: a machine several hosts link to wears the health of its most troubled link. */
const byTrouble = (left: FleetLinkEdge, right: FleetLinkEdge) =>
  linkTroubleRank(left.health) - linkTroubleRank(right.health);

/** The link a cable stands for when it is pointed at: the one selected, else the worst. */
export function cableEdge(
  graph: FleetGraph,
  cable: FloorCable,
  selection: FleetFocus | null,
): FleetLinkEdge | undefined {
  const edges = graph.edges.filter(isLinkEdge).filter((edge) => cable.edgeIds.includes(edge.id));
  return (
    (selection?.kind === "edge" ? edges.find((edge) => edge.id === selection.id) : undefined) ??
    edges.toSorted(byTrouble)[0]
  );
}

const PILL =
  "group/pill flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-popover text-xs whitespace-nowrap text-popover-foreground shadow-sm/5 outline-none hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:focus-visible:ring-background forced-colors:focus-visible:outline-2 forced-colors:aria-pressed:outline-2";

/** The floor writes a label's transform, and takes `data-off` away while its anchor is in view. */
const LABEL =
  "group/label pointer-events-auto absolute top-0 left-0 transition-opacity duration-150 hover:z-1 focus-within:z-1 data-off:pointer-events-none data-off:opacity-0 motion-reduce:transition-none";

interface LabelText {
  readonly name: string;
  readonly state: string | null;
  readonly tone: Tone;
  readonly spoken: string;
}

function ItemLabel({
  id,
  text,
  pressed,
  ringed,
  ticked,
  faded,
  tabStop,
  room,
  children,
}: {
  readonly id: string;
  readonly text: LabelText;
  readonly pressed: boolean;
  /** A drop here would link, or the selected machine is inside. */
  readonly ringed: boolean;
  readonly ticked: boolean;
  readonly faded: boolean;
  readonly tabStop: boolean;
  /** For a control in the pill, or half outside it. */
  readonly room?: "inside" | "beside";
  readonly children?: ReactNode;
}) {
  const gt = useGT();
  const [cutOff, setCutOff] = useState(false);
  return (
    <div
      data-floor-label={id}
      data-floor-kind="item"
      data-off=""
      className={cn(
        LABEL,
        room === "beside" && "pe-3.5",
        faded && "opacity-50 forced-colors:opacity-60",
      )}
    >
      <SharedTooltipTrigger
        disabled={!cutOff}
        label={text.name}
        render={
          <button
            type="button"
            data-fleet-item=""
            data-fleet-node={id}
            aria-label={
              ticked
                ? gt({ context: "a machine ticked on a map" })`${{ label: text.spoken }}, selected`
                : text.spoken
            }
            aria-pressed={pressed}
            tabIndex={tabStop ? 0 : -1}
            className={cn(
              PILL,
              "min-h-6.5 px-2.5",
              room === "inside" && "pe-7.5",
              (ringed || ticked) && "border-primary ring-1 ring-primary forced-colors:outline-2",
            )}
          />
        }
      >
        <span
          ref={(name) => {
            if (name === null) return;
            return observeResize(name, () => setCutOff(name.scrollWidth > name.clientWidth));
          }}
          className="max-w-40 truncate font-medium"
          dir={textDirection(text.name)}
        >
          {text.name}
        </span>{" "}
        {text.state === null ? null : (
          <span
            className={cn(
              "max-w-44 truncate tabular-nums group-aria-pressed/pill:text-inherit",
              TONE[text.tone],
            )}
          >
            {text.state}
          </span>
        )}
      </SharedTooltipTrigger>
      {ticked ? (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-1.5 -left-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground forced-colors:border"
        >
          <CheckIcon className="size-2.5" strokeWidth={3} />
        </span>
      ) : null}
      {children}
    </div>
  );
}

export interface LinkDrag {
  readonly sourceId: string;
  /** The machine under the pointer, when letting go there would link to it. */
  readonly overId: string | null;
}

export function EnvironmentsFloorLabels({
  graph,
  stacks,
  plan,
  environments,
  selection,
  selected,
  matches,
  hoveredId,
  linkDrag,
  canDrop,
  roving,
  brief,
  onToggleStack,
}: {
  readonly graph: FleetGraph;
  readonly stacks: ReadonlyArray<FleetStack>;
  readonly plan: FloorPlan;
  readonly environments: ReadonlyArray<EnvironmentPresentation>;
  readonly selection: FleetFocus | null;
  readonly selected: ReadonlySet<string>;
  readonly matches: ReadonlySet<string> | null;
  /** The item under the pointer, on its label or on the floor. */
  readonly hoveredId: string | null;
  readonly linkDrag: LinkDrag | null;
  /** Machines the link being dragged can be dropped on; null while none is. */
  readonly canDrop: ReadonlySet<string> | null;
  readonly roving: string;
  /** Too little room for how each connected machine is reached; its lane and details still say it. */
  readonly brief: boolean;
  readonly onToggleStack: (stackId: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const environmentById = new Map(
    environments.map((environment) => [
      fleetEnvironmentNodeId(environment.environmentId),
      environment,
    ]),
  );
  const links = graph.edges.filter(isLinkEdge);
  const routeEdges = graph.edges.filter(isRouteEdge);
  const mainRoutes = fleetMainRoutes(graph);
  const labelOf = (id: string) => nodeById.get(id)?.label ?? "";
  const itemIds = new Set(plan.items.map((item) => item.id));
  const groupIds = new Set(stacks.flatMap((stack) => [stack.id, fleetMoreNodeId(stack.id)]));
  const shownInStack = new Set(stacks.flatMap((stack) => (stack.expanded ? stack.shownIds : [])));
  const tabStop = itemIds.has(roving) ? roving : FLEET_CLIENT_NODE_ID;
  const isSelected = (kind: FleetFocus["kind"], id: string) =>
    selection?.kind === kind && selection.id === id;

  const nodeText = (node: FleetNode): LabelText => {
    if (node.kind === "client") {
      return { name: node.label, state: null, tone: "muted", spoken: node.label };
    }
    if (node.kind === "connect") {
      const status = connectAvailabilityText(node.availability, gt);
      return {
        name: node.label,
        state: `${gt`Not added`} · ${status}`,
        tone: "muted",
        spoken: gt`${{ label: node.label }}, on your T3 Connect account, not added to this app. ${{ status }}`,
      };
    }
    if (node.kind === "target") {
      const incoming = links.filter((edge) => edge.to === node.id);
      // Several links in are told apart by the machine selected: what that one may do here.
      const own = incoming.find((edge) => isSelected("node", edge.from));
      const shown = own ?? (incoming.length === 1 ? incoming[0] : undefined);
      const first = shown ?? incoming.toSorted(byTrouble)[0];
      return {
        name: node.label,
        state:
          first === undefined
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
                : m(accessConfig[first.link.access].label),
        tone:
          first === undefined || !linkNeedsAttention(first.health)
            ? "muted"
            : first.health.kind === "reachable"
              ? "warning"
              : "destructive",
        spoken: [
          node.label,
          gt`known only through a link`,
          ...incoming.map(
            (edge) =>
              gt`from ${{ source: labelOf(edge.from) }}: ${{ summary: linkSummary(edge, gt, m) }}`,
          ),
        ].join(", "),
      };
    }
    const environment = environmentById.get(node.id);
    const routes = routeEdges.filter((edge) => edge.to === node.id);
    const state = connectionState(
      node,
      environment,
      routes.length > 0 && routes.every((edge) => edge.state === "refused"),
      gt,
    );
    const main = mainRoutes.get(node.id);
    const routeText = (edge: FleetRouteEdge) =>
      `${edge.routeLabel ?? routeKindLabel(edge.routeKind, gt)}: ${routeStateLabel(edge.state, gt)}`;
    const outgoing = links.filter((edge) => edge.from === node.id).length;
    const note = linksNoteText(node.outgoing, gt);
    return {
      name: node.label,
      ...(main?.state === "in-use"
        ? {
            state: `${main.routeLabel ?? routeKindLabel(main.routeKind, gt)}${routes.length > 1 ? ` +${routes.length - 1}` : ""}`,
            tone: "muted",
          }
        : { state: state.text, tone: state.tone }),
      // The label's state is short; the name starts with it, then carries the reason and the rest.
      spoken: [
        node.label,
        ...(main?.state === "in-use" ? [routeText(main)] : []),
        node.phase === "connected"
          ? `${state.text}, ${note ?? canWorkOnText(outgoing, gt)}`
          : gt`${{ status: environment ? savedBackendStatus(environment, m).text : state.text }}. Links unknown`,
        ...routes.filter((edge) => edge !== main || edge.state !== "in-use").map(routeText),
      ].join(", "),
    };
  };

  const stackText = (stack: FleetStack): LabelText => {
    const count = stack.memberIds.length;
    const range =
      stack.firstLabel === stack.lastLabel
        ? stack.firstLabel
        : `${stack.firstLabel} … ${stack.lastLabel}`;
    if (stack.group !== null) {
      const group = foldGroupLabel(stack.group, gt);
      return {
        name: group,
        state: `${count} · ${range}`,
        tone: "muted",
        spoken: gt`${{ group }}: ${{ count }} environments with no links, ${{ range }}`,
      };
    }
    const [only] = stack.sources;
    const summary =
      stack.sources.length === 1 && only !== undefined
        ? gt`${{ access: m(accessConfig[only.access].label) }}. ${{ reachable: stack.reachable }} of ${{ count }} reachable`
        : gt`${{ reachable: stack.reachable }} of ${{ count }} reachable, from ${{ sources: stack.sources.length }} environments`;
    const machines = gt`${plural(
      { machines: count },
      {
        one: part`${n} machine`,
        other: part`${n} machines`,
      },
    )}`;
    const partial = fleetStackPartial(stack);
    const reachable = gt({
      context: "on a card for a group of linked machines: how many of them answer right now",
    })`${plural(
      { reachable: stack.reachable },
      {
        "=0": "None reachable",
        other: part`${n} reachable`,
      },
    )}`;
    return {
      name: range,
      state: partial ? `${machines} · ${reachable}` : machines,
      tone: partial ? "warning" : "muted",
      spoken: gt`${{ range }}, ${{ count }} machines linked from ${{
        sources: stack.sources.map((source) => labelOf(source.sourceId)).join(", "),
      }}. ${{ summary }}`,
    };
  };

  return (
    <>
      {/* Pointer shortcuts only: each link is also a row in its machine's details. */}
      {plan.cables.map((cable) => {
        const chosen = selection?.kind === "edge" && cable.edgeIds.includes(selection.id);
        const grouped = groupIds.has(cable.from) || groupIds.has(cable.to);
        // A group says itself how many of its machines answer.
        if (!chosen && (grouped || cable.health === "ok")) return null;
        const edge = cableEdge(graph, cable, selection);
        if (edge === undefined) return null;
        const troubled = linkNeedsAttention(edge.health);
        return (
          <div
            key={cable.id}
            data-floor-label={cable.id}
            data-floor-kind="cable"
            data-off=""
            className={cn(LABEL, linkDrag !== null && "opacity-50")}
          >
            <button
              type="button"
              data-fleet-item=""
              tabIndex={-1}
              aria-pressed={chosen}
              aria-label={gt`Link from ${{ source: labelOf(edge.from) }} to ${{ target: labelOf(edge.to) }}: ${{ summary: linkSummary(edge, gt, m) }}`}
              className={cn(PILL, "min-h-6 px-2")}
            >
              <span
                className={cn(
                  "group-aria-pressed/pill:text-inherit",
                  TONE[
                    !troubled
                      ? "muted"
                      : edge.health.kind === "reachable"
                        ? "warning"
                        : "destructive"
                  ],
                )}
              >
                {healthLabel(edge.health, gt)}
              </span>
            </button>
          </div>
        );
      })}
      {plan.items.map(({ id }) => {
        const stack = stacks.find((entry) => entry.id === id || fleetMoreNodeId(entry.id) === id);
        if (stack !== undefined) {
          const faded =
            canDrop !== null
              ? !canDrop.has(id)
              : matches !== null && !stack.memberIds.some((member) => matches.has(member));
          const hidden = stack.memberIds.length - stack.shownIds.length;
          if (id !== stack.id) {
            // The rest are never drawn: the details list every machine, and can be searched.
            const more = gt({
              context: "a card standing for the machines of a group that are not drawn",
            })`and ${{ count: hidden }} more`;
            return (
              <ItemLabel
                key={id}
                id={id}
                text={{ name: more, state: null, tone: "muted", spoken: more }}
                pressed={false}
                ringed={false}
                ticked={false}
                faded={faded}
                tabStop={id === tabStop}
              />
            );
          }
          const ToggleIcon = stack.expanded ? FoldVerticalIcon : UnfoldVerticalIcon;
          return (
            <ItemLabel
              key={id}
              id={id}
              text={stackText(stack)}
              pressed={isSelected("stack", id)}
              ringed={
                linkDrag?.overId === id ||
                (selection?.kind === "node" &&
                  !itemIds.has(selection.id) &&
                  stack.memberIds.includes(selection.id))
              }
              ticked={false}
              faded={faded}
              tabStop={id === tabStop}
              room="inside"
            >
              <button
                type="button"
                data-fleet-item=""
                tabIndex={id === tabStop ? 0 : -1}
                aria-label={
                  stack.expanded
                    ? gt`Collapse these machines`
                    : hidden > 0
                      ? gt`Show the first ${{ shown: stack.shownIds.length }} machines on the map`
                      : gt`Show each machine on the map`
                }
                aria-expanded={stack.expanded}
                className={cn(
                  "absolute end-0.5 top-1/2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  isSelected("stack", id)
                    ? "text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => onToggleStack(id)}
              >
                <ToggleIcon aria-hidden className="size-3.5" />
              </button>
            </ItemLabel>
          );
        }
        const node = nodeById.get(id);
        if (node === undefined) return null;
        const text = nodeText(node);
        const linkable = node.kind === "environment" && node.linking === "ready";
        // One of an open group is one of many: only trouble is worth the room.
        const short =
          shownInStack.has(id) ||
          (brief && node.kind === "environment" && node.phase === "connected");
        return (
          <ItemLabel
            key={id}
            id={id}
            text={short && text.tone === "muted" ? { ...text, state: null } : text}
            pressed={isSelected("node", id)}
            ringed={linkDrag?.overId === id}
            ticked={selected.has(id)}
            faded={
              canDrop !== null
                ? id !== linkDrag?.sourceId && !canDrop.has(id)
                : matches !== null && !matches.has(id)
            }
            tabStop={id === tabStop}
            {...(linkable ? { room: "beside" } : {})}
          >
            {linkable ? (
              <button
                type="button"
                data-fleet-item=""
                data-floor-link={id}
                tabIndex={id === tabStop ? 0 : -1}
                aria-label={gt`Link ${{ label: node.label }} to another machine`}
                className={cn(
                  "group/handle absolute end-0 top-1/2 flex size-6 -translate-y-1/2 cursor-crosshair touch-none items-center justify-center rounded-full outline-none transition-opacity duration-150 motion-reduce:transition-none",
                  // Shown on the machine under the pointer; always there without a pointer that hovers.
                  hoveredId !== id &&
                    linkDrag?.sourceId !== id &&
                    !isSelected("node", id) &&
                    "pointer-fine:not-focus-visible:not-group-hover/label:not-group-focus-within/label:opacity-0",
                )}
              >
                <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-popover transition-[scale] duration-150 group-hover/handle:scale-110 group-focus-visible/handle:ring-ring motion-reduce:transition-none forced-colors:border">
                  <PlusIcon aria-hidden className="size-3.5" />
                </span>
              </button>
            ) : null}
          </ItemLabel>
        );
      })}
    </>
  );
}
