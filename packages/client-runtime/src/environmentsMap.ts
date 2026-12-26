import type { ConnectionRouteKind, EnvironmentConnectionPhase } from "./connection/index.ts";
import { linkBackOffer } from "./linkBatch.ts";
import { peerLinkHealth, type PeerLinkHealth } from "./state/peerLinks.ts";
import { AuthMcpClientAccess } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import type { PeerLinkSummary } from "@t3tools/contracts/peerLink";
import { normalizeSearchText } from "@t3tools/shared/searchRanking";
import type * as DateTime from "effect/DateTime";

export const FLEET_CLIENT_NODE_ID = "client";

/** What this client knows of the links an environment holds to others. */
export type FleetOutgoingLinks =
  | { readonly state: "loaded"; readonly links: ReadonlyArray<PeerLinkSummary> }
  | { readonly state: "loading" }
  | { readonly state: "error"; readonly message: string }
  /** Connected, but linked environments is off or unsupported there. */
  | { readonly state: "off" }
  /** Not connected, or not allowed to read: it may hold links this client cannot see. */
  | { readonly state: "unknown" };

export interface FleetRouteInput {
  readonly id: string;
  readonly kind: ConnectionRouteKind;
  /** The route's own label when it says more than its kind, such as "Tailscale HTTPS". */
  readonly label?: string;
}

export interface FleetEnvironmentInput {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly machine: EnvironmentMachineKind | null;
  readonly phase: EnvironmentConnectionPhase;
  /** Switched on in this client. A switched-off environment is saved but never dialled. */
  readonly enabled: boolean;
  /** Saved routes, preferred first. */
  readonly routes: ReadonlyArray<FleetRouteInput>;
  /** The route carrying the connection, when the client is connected and knows it. */
  readonly activeRouteId: string | null;
  readonly refusedRouteIds: ReadonlyArray<string>;
  readonly outgoing: FleetOutgoingLinks;
  /** Linked environments is supported and switched on there. */
  readonly offersLinks: boolean;
  /** This client's session there may create links from it and pairing codes on it. */
  readonly canWriteAccess: boolean;
  /** An address another machine can reach it at, so a link to it needs no typed address. */
  readonly hasLinkAddress: boolean;
}

/** A machine on the user's T3 Connect account that this client has not saved. */
export interface FleetConnectMachineInput {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly machine: EnvironmentMachineKind | null;
  readonly availability: "checking" | "online" | "offline" | "error";
}

/**
 * How a route is doing, from what the client knows: which one carries the connection, which the
 * host refused, and the environment's phase. It never probes a route to find out.
 */
export type FleetRouteState =
  | "in-use"
  | "standby"
  | "trying"
  /** The environment cannot be reached right now, over any route. */
  | "down"
  /** Not dialled: the environment is switched off, or needs an update first. */
  | "idle"
  | "refused"
  /** A T3 Connect machine this client could add; no route is saved yet. */
  | "offered";

/** Why an environment can or cannot be the source of a new link. */
export type FleetLinking = "ready" | "disconnected" | "off" | "forbidden";

export type FleetNode =
  | { readonly id: string; readonly kind: "client"; readonly label: string }
  | {
      readonly id: string;
      readonly kind: "environment";
      readonly environmentId: EnvironmentId;
      readonly label: string;
      readonly machine: EnvironmentMachineKind | null;
      readonly phase: EnvironmentConnectionPhase;
      readonly enabled: boolean;
      readonly routeCount: number;
      readonly outgoing: FleetOutgoingLinks["state"];
      readonly outgoingError: string | null;
      readonly linking: FleetLinking;
      /** The client can mint a pairing code there itself, so linking to it asks for none. */
      readonly mintable: boolean;
      readonly canWriteAccess: boolean;
      readonly hasLinkAddress: boolean;
    }
  | {
      readonly id: string;
      readonly kind: "connect";
      readonly environmentId: EnvironmentId;
      readonly label: string;
      readonly machine: EnvironmentMachineKind | null;
      readonly availability: FleetConnectMachineInput["availability"];
    }
  /** Seen only as another environment's link target; the client is not connected to it. */
  | {
      readonly id: string;
      readonly kind: "target";
      readonly environmentId: EnvironmentId;
      readonly label: string;
      /** Where the first environment linking to it reaches it. */
      readonly address: string | null;
    };

export type FleetEnvironmentNode = Extract<FleetNode, { kind: "environment" }>;

export type FleetEdge =
  | {
      readonly id: string;
      readonly kind: "route";
      readonly from: string;
      readonly to: string;
      readonly routeId: string;
      readonly routeKind: ConnectionRouteKind;
      readonly routeLabel?: string;
      readonly state: FleetRouteState;
    }
  | {
      readonly id: string;
      readonly kind: "link";
      readonly from: string;
      readonly to: string;
      readonly sourceEnvironmentId: EnvironmentId;
      readonly link: PeerLinkSummary;
      readonly health: PeerLinkHealth;
    };

export type FleetRouteEdge = Extract<FleetEdge, { kind: "route" }>;
export type FleetLinkEdge = Extract<FleetEdge, { kind: "link" }>;

export interface FleetGraph {
  readonly nodes: ReadonlyArray<FleetNode>;
  readonly edges: ReadonlyArray<FleetEdge>;
}

export const fleetEnvironmentNodeId = (environmentId: EnvironmentId) => `env:${environmentId}`;

function routeState(environment: FleetEnvironmentInput, routeId: string): FleetRouteState {
  if (environment.refusedRouteIds.includes(routeId)) return "refused";
  if (!environment.enabled) return "idle";
  switch (environment.phase) {
    case "connected":
      return routeId === environment.activeRouteId ? "in-use" : "standby";
    case "connecting":
      return "trying";
    case "unsupported":
    case "available":
      return "idle";
    case "reconnecting":
    case "error":
    case "offline":
      return "down";
  }
}

function linking(environment: FleetEnvironmentInput): FleetLinking {
  if (environment.phase !== "connected") return "disconnected";
  if (!environment.offersLinks) return "off";
  return environment.canWriteAccess ? "ready" : "forbidden";
}

/**
 * One node per machine however often it is named: an environment listed twice, a link repeated
 * in a list, a T3 Connect machine the client also saved, and a link to a machine the client
 * knows all land on the same node. Each saved route is its own edge from the client.
 */
export function buildFleetGraph(input: {
  readonly clientLabel: string;
  readonly environments: ReadonlyArray<FleetEnvironmentInput>;
  readonly connectMachines?: ReadonlyArray<FleetConnectMachineInput>;
  readonly now: DateTime.Utc;
}): FleetGraph {
  const nodes = new Map<string, FleetNode>([
    [FLEET_CLIENT_NODE_ID, { id: FLEET_CLIENT_NODE_ID, kind: "client", label: input.clientLabel }],
  ]);
  const edges = new Map<string, FleetEdge>();
  const environments = input.environments.filter(
    (environment, index, all) =>
      all.findIndex((other) => other.environmentId === environment.environmentId) === index,
  );
  for (const environment of environments) {
    const id = fleetEnvironmentNodeId(environment.environmentId);
    nodes.set(id, {
      id,
      kind: "environment",
      environmentId: environment.environmentId,
      label: environment.label,
      machine: environment.machine,
      phase: environment.phase,
      enabled: environment.enabled,
      routeCount: environment.routes.length,
      outgoing: environment.outgoing.state,
      outgoingError: environment.outgoing.state === "error" ? environment.outgoing.message : null,
      linking: linking(environment),
      mintable:
        environment.phase === "connected" &&
        environment.canWriteAccess &&
        environment.hasLinkAddress,
      canWriteAccess: environment.canWriteAccess,
      hasLinkAddress: environment.hasLinkAddress,
    });
    for (const route of environment.routes) {
      const edgeId = `route:${id}:${route.id}`;
      if (edges.has(edgeId)) continue;
      edges.set(edgeId, {
        id: edgeId,
        kind: "route",
        from: FLEET_CLIENT_NODE_ID,
        to: id,
        routeId: route.id,
        routeKind: route.kind,
        ...(route.label === undefined ? {} : { routeLabel: route.label }),
        state: routeState(environment, route.id),
      });
    }
  }
  for (const machine of input.connectMachines ?? []) {
    const id = fleetEnvironmentNodeId(machine.environmentId);
    if (nodes.has(id)) continue;
    nodes.set(id, {
      id,
      kind: "connect",
      environmentId: machine.environmentId,
      label: machine.label,
      machine: machine.machine,
      availability: machine.availability,
    });
    edges.set(`route:${id}:offer`, {
      id: `route:${id}:offer`,
      kind: "route",
      from: FLEET_CLIENT_NODE_ID,
      to: id,
      routeId: "offer",
      routeKind: "relay",
      state: "offered",
    });
  }
  for (const environment of environments) {
    if (environment.outgoing.state !== "loaded") continue;
    const from = fleetEnvironmentNodeId(environment.environmentId);
    for (const link of environment.outgoing.links) {
      const to = fleetEnvironmentNodeId(link.environmentId);
      const id = `link:${from}>${to}`;
      if (to === from || edges.has(id)) continue;
      if (!nodes.has(to)) {
        nodes.set(to, {
          id: to,
          kind: "target",
          environmentId: link.environmentId,
          label: link.label,
          address: link.urls[0] ?? null,
        });
      }
      edges.set(id, {
        id,
        kind: "link",
        from,
        to,
        sourceEnvironmentId: environment.environmentId,
        link,
        health: peerLinkHealth(link, input.now),
      });
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

export const isLinkEdge = (edge: FleetEdge): edge is FleetLinkEdge => edge.kind === "link";
export const isRouteEdge = (edge: FleetEdge): edge is FleetRouteEdge => edge.kind === "route";

/**
 * By machine, the one route that stands for how this client reaches it: the route in use, else
 * the first one saved that the host has not refused.
 */
export function fleetMainRoutes(graph: FleetGraph): ReadonlyMap<string, FleetRouteEdge> {
  const rank = (edge: FleetRouteEdge) =>
    edge.state === "in-use" ? 0 : edge.state === "refused" ? 2 : 1;
  const mains = new Map<string, FleetRouteEdge>();
  for (const edge of graph.edges.filter(isRouteEdge)) {
    const held = mains.get(edge.to);
    if (held === undefined || rank(edge) < rank(held)) mains.set(edge.to, edge);
  }
  return mains;
}

/** The access most links grant; of two as common, the wider one. */
export function fleetUsualAccess(graph: FleetGraph): AuthMcpClientAccess | null {
  const counts = new Map<AuthMcpClientAccess, number>();
  for (const { link } of graph.edges.filter(isLinkEdge)) {
    counts.set(link.access, (counts.get(link.access) ?? 0) + 1);
  }
  let usual: AuthMcpClientAccess | null = null;
  for (const access of ACCESS_ORDER) {
    if ((counts.get(access) ?? 0) >= Math.max(1, counts.get(usual ?? access) ?? 0)) usual = access;
  }
  return usual;
}

/** Two machines linked to each other at the same access: the details show the two together. */
export interface FleetTwoWayLink {
  /** The link from the machine listed first. */
  readonly forward: FleetLinkEdge;
  readonly back: FleetLinkEdge;
}

/**
 * Every two-way link, under the id of each of its two links. Links at different access levels
 * say different things, so they stay apart.
 */
export function fleetTwoWayLinks(graph: FleetGraph): ReadonlyMap<string, FleetTwoWayLink> {
  const links = new Map(graph.edges.filter(isLinkEdge).map((edge) => [edge.id, edge]));
  const pairs = new Map<string, FleetTwoWayLink>();
  for (const forward of links.values()) {
    const back = links.get(`link:${forward.to}>${forward.from}`);
    if (back === undefined || back.link.access !== forward.link.access || pairs.has(forward.id)) {
      continue;
    }
    const pair = { forward, back };
    pairs.set(forward.id, pair).set(back.id, pair);
  }
  return pairs;
}

/** Worst first: expired, failing, not answering, expiring soon, fine. */
export const linkTroubleRank = (health: PeerLinkHealth) =>
  health.kind === "expired"
    ? 0
    : health.kind === "failing"
      ? 1
      : health.kind === "unreachable"
        ? 2
        : health.expiresInDays === null
          ? 4
          : 3;

/**
 * Whether the map offers to link a one-way link's target back to its source: the same rule
 * the link dialogs use, read from what the map knows of the two machines.
 */
export function fleetLinkBackOffered(graph: FleetGraph, edge: FleetLinkEdge): boolean {
  const source = graph.nodes.find((node) => node.id === edge.from);
  const target = graph.nodes.find((node) => node.id === edge.to);
  if (source?.kind !== "environment" || target?.kind !== "environment") return false;
  const offer = linkBackOffer({
    source: {
      environmentId: source.environmentId,
      connected: source.phase === "connected",
      writable: source.canWriteAccess,
      urls: source.hasLinkAddress ? [""] : [],
    },
    target: {
      connected: target.phase === "connected",
      offersLinks: target.linking !== "off",
      writable: target.canWriteAccess,
      links:
        target.outgoing === "loaded"
          ? graph.edges
              .filter(isLinkEdge)
              .filter((other) => other.from === target.id)
              .map((other) => other.link)
          : null,
    },
  });
  return offer.kind === "offered";
}

/**
 * The setup in two numbers. `links` is null when the total is not known: a list still loading,
 * none read, or one failed among several. A failed or unread list is not "no links".
 */
export function fleetSummary(graph: FleetGraph): {
  readonly machines: number;
  readonly links: number | null;
  readonly loading: boolean;
} {
  const connected = graph.nodes.filter(
    (node) => node.kind === "environment" && node.phase === "connected",
  ) as FleetEnvironmentNode[];
  const loading = connected.some((node) => node.outgoing === "loading");
  const known =
    !loading &&
    connected.some((node) => node.outgoing === "loaded") &&
    !connected.some((node) => node.outgoing === "error");
  return {
    machines: graph.nodes.length - 1,
    links: known ? graph.edges.filter(isLinkEdge).length : null,
    loading,
  };
}

/** Whether a link wants the user's attention: anything but reachable with time left. */
export const linkNeedsAttention = (health: PeerLinkHealth) =>
  health.kind !== "reachable" || health.expiresInDays !== null;

const ACCESS_ORDER = AuthMcpClientAccess.literals;
const labelOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Why an environment with no links is folded away: what the client knows of it, never a probe. */
export type FleetFoldGroup = "offline" | "off" | "update" | "not-added";

/**
 * Machines drawn as a single node, each still listed in the details. `targets` are machines
 * known only through links, all linked from the same environments at the same access levels:
 * a thousand VMs under two hosts cost one node and two lines. `environments` are ones this app
 * is not connected to and that take part in no link, grouped by why.
 */
export interface FleetStack {
  readonly id: string;
  readonly kind: "targets" | "environments";
  /** The environments linking to every member, uppermost first. Empty for `environments`. */
  readonly sources: ReadonlyArray<{
    readonly sourceId: string;
    readonly access: AuthMcpClientAccess;
  }>;
  readonly group: FleetFoldGroup | null;
  /** In name order, so the first and last name the range. */
  readonly memberIds: ReadonlyArray<string>;
  readonly edgeIds: ReadonlyArray<string>;
  /** Members every one of whose links answers. */
  readonly reachable: number;
  readonly firstLabel: string;
  readonly lastLabel: string;
  readonly expanded: boolean;
  /** The members an open stack draws on the map; the rest are in the details only. */
  readonly shownIds: ReadonlyArray<string>;
}

/** Below this many machines a group of link targets is clearer drawn one by one. */
const FLEET_STACK_MIN = 5;
/** Environments fold only once the client knows more than this many. */
const FLEET_FOLD_ENVIRONMENTS_OVER = 12;
/** A folded group of environments needs at least this many; fewer stay as cards. */
const FLEET_FOLD_MIN = 3;
/** An open stack draws this many machines at most, then one card for the rest. */
export const FLEET_STACK_SHOWN_MAX = 24;

export const fleetMoreNodeId = (stackId: string) => `more:${stackId}`;

function foldGroup(node: FleetNode): FleetFoldGroup | null {
  if (node.kind === "connect") return "not-added";
  if (node.kind !== "environment") return null;
  if (node.phase === "unsupported") return "update";
  if (!node.enabled) return "off";
  // One still dialling stays a card: it is about to change, and the user is watching it.
  return node.phase === "offline" || node.phase === "error" || node.phase === "available"
    ? "offline"
    : null;
}

const FOLD_ORDER: ReadonlyArray<FleetFoldGroup> = ["offline", "off", "update", "not-added"];

export function fleetStacks(graph: FleetGraph, expanded: ReadonlySet<string>): FleetStack[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const order = new Map(graph.nodes.map((node, index) => [node.id, index]));
  const label = (id: string) => byId.get(id)?.label ?? "";
  const byLabel = (left: string, right: string) =>
    labelOrder.compare(label(left), label(right)) || (left < right ? -1 : 1);
  const links = graph.edges.filter(isLinkEdge);
  const incoming = new Map<string, FleetLinkEdge[]>();
  for (const link of links) {
    if (byId.get(link.to)?.kind !== "target") continue;
    const into = incoming.get(link.to);
    if (into === undefined) incoming.set(link.to, [link]);
    else into.push(link);
  }
  // Keyed by the exact set of (host, access) links in, so every member is drawn by the same lines.
  const groups = new Map<string, Array<{ id: string; links: FleetLinkEdge[] }>>();
  for (const [id, unsorted] of incoming) {
    const into = unsorted.slice().sort((a, b) => order.get(a.from)! - order.get(b.from)!);
    const key = `stack:${into.map((link) => `${link.from}:${link.link.access}`).join("|")}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [{ id, links: into }]);
    else group.push({ id, links: into });
  }
  const make = (
    id: string,
    kind: FleetStack["kind"],
    memberIds: ReadonlyArray<string>,
    rest: Pick<FleetStack, "sources" | "group" | "edgeIds" | "reachable">,
  ): FleetStack => ({
    id,
    kind,
    ...rest,
    memberIds,
    firstLabel: label(memberIds[0]!),
    lastLabel: label(memberIds.at(-1)!),
    expanded: expanded.has(id),
    shownIds:
      memberIds.length > FLEET_STACK_SHOWN_MAX
        ? memberIds.slice(0, FLEET_STACK_SHOWN_MAX)
        : memberIds,
  });
  const stacks: FleetStack[] = [];
  for (const [id, unsorted] of groups) {
    if (unsorted.length < FLEET_STACK_MIN) continue;
    const members = unsorted.slice().sort((left, right) => byLabel(left.id, right.id));
    stacks.push(
      make(
        id,
        "targets",
        members.map((member) => member.id),
        {
          sources: members[0]!.links.map((link) => ({
            sourceId: link.from,
            access: link.link.access,
          })),
          group: null,
          edgeIds: members.flatMap((member) => member.links.map((link) => link.id)),
          reachable: members.filter((member) =>
            member.links.every((link) => link.health.kind === "reachable"),
          ).length,
        },
      ),
    );
  }
  const hosts = graph.nodes.filter(
    (node) => node.kind === "environment" || node.kind === "connect",
  );
  if (hosts.length <= FLEET_FOLD_ENVIRONMENTS_OVER) return stacks;
  const linked = new Set(links.flatMap((link) => [link.from, link.to]));
  const routesOf = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.kind !== "route") continue;
    const routes = routesOf.get(edge.to);
    if (routes === undefined) routesOf.set(edge.to, [edge.id]);
    else routes.push(edge.id);
  }
  for (const group of FOLD_ORDER) {
    const memberIds = hosts
      .filter((host) => !linked.has(host.id) && foldGroup(host) === group)
      .map((host) => host.id)
      .slice()
      .sort(byLabel);
    if (memberIds.length < FLEET_FOLD_MIN) continue;
    stacks.push(
      make(`fold:${group}`, "environments", memberIds, {
        sources: [],
        group,
        edgeIds: memberIds.flatMap((id) => routesOf.get(id) ?? []),
        reachable: 0,
      }),
    );
  }
  return stacks;
}

export type FleetFocus =
  | { readonly kind: "node"; readonly id: string }
  | { readonly kind: "edge"; readonly id: string }
  | { readonly kind: "stack"; readonly id: string };

export interface FleetNeighborhood {
  readonly nodes: ReadonlySet<string>;
  readonly edges: ReadonlySet<string>;
}

/**
 * What a node reaches and what reaches it, one hop only, plus how this client gets there. A link
 * does not chain: A linked to B and B linked to C gives A's agents nothing on C, so following
 * links further would lie.
 */
export function fleetNeighborhood(
  graph: FleetGraph,
  stacks: ReadonlyArray<FleetStack>,
  focus: FleetFocus,
): FleetNeighborhood {
  const nodes = new Set<string>();
  const edges = new Set<string>();
  const sources = new Set<string>();
  const stack = focus.kind === "stack" ? stacks.find((entry) => entry.id === focus.id) : undefined;
  const stackEdges = new Set(stack?.edgeIds);
  // A two-way link is one line: either of its links brings the other with it.
  const pair = focus.kind === "edge" ? fleetTwoWayLinks(graph).get(focus.id) : undefined;
  for (const edge of graph.edges) {
    const touches =
      focus.kind === "stack"
        ? stackEdges.has(edge.id)
        : focus.kind === "edge"
          ? edge.id === focus.id || edge.id === pair?.forward.id || edge.id === pair?.back.id
          : edge.from === focus.id || edge.to === focus.id;
    if (!touches) continue;
    edges.add(edge.id);
    nodes.add(edge.from).add(edge.to);
    if (edge.kind === "link" && (focus.kind !== "node" || edge.to === focus.id)) {
      sources.add(edge.from);
    }
  }
  // The client reaches the focus through whichever environment holds the link to it.
  for (const edge of graph.edges) {
    if (edge.kind !== "route" || !sources.has(edge.to)) continue;
    edges.add(edge.id);
    nodes.add(edge.from);
  }
  if (focus.kind === "node" && graph.nodes.some((node) => node.id === focus.id)) {
    nodes.add(focus.id);
  }
  return { nodes, edges };
}

/** What linking `sourceId` to `targetId` would take, or why the map does not offer it. */
export type FleetLinkOffer =
  | {
      readonly kind: "unavailable";
      readonly reason:
        | "not-an-environment"
        | "same-machine"
        | "source-disconnected"
        | "source-off"
        | "source-forbidden";
    }
  | {
      readonly kind: "link";
      readonly sourceEnvironmentId: EnvironmentId;
      /**
       * `code-less`: the client mints the pairing code on the target with its own session there.
       * `pairing-code`: the user brings one from the target.
       * `through-link`: a machine that links to the target at full access gets the code there.
       */
      readonly path: "code-less" | "pairing-code" | "through-link";
      /** The pair is already linked, so linking again renews it. */
      readonly renews: boolean;
      readonly target:
        | { readonly kind: "machine"; readonly environmentId: EnvironmentId }
        /** A machine the client has no entry for: only an address another host uses. */
        | {
            readonly kind: "address";
            /** The source's own saved addresses when it links there already, else another host's. */
            readonly addresses: ReadonlyArray<string>;
            /** The addresses are the source's own, so a code from any path links at them. */
            readonly saved: boolean;
            /**
             * The machine the addresses must answer as. Only set when the source's links are
             * known, so naming it never lets a link the source already has move elsewhere.
             */
            readonly expected?: { readonly environmentId: EnvironmentId; readonly label: string };
            /** The linked machine itself, and the one that can get a pairing code from it. */
            readonly through?: {
              readonly viaEnvironmentId: EnvironmentId;
              readonly environmentId: EnvironmentId;
              readonly label: string;
            };
          };
    };

export function fleetLinkOffer(
  graph: FleetGraph,
  sourceId: string,
  targetId: string,
): FleetLinkOffer {
  const source = graph.nodes.find((node) => node.id === sourceId);
  const target = graph.nodes.find((node) => node.id === targetId);
  if (source?.kind !== "environment" || target === undefined || target.kind === "client") {
    return { kind: "unavailable", reason: "not-an-environment" };
  }
  if (source.id === target.id) return { kind: "unavailable", reason: "same-machine" };
  if (source.linking !== "ready") {
    return { kind: "unavailable", reason: `source-${source.linking}` as const };
  }
  const own = graph.edges.find(
    (edge): edge is FleetLinkEdge =>
      edge.kind === "link" && edge.from === source.id && edge.to === target.id,
  );
  const base = {
    kind: "link",
    sourceEnvironmentId: source.environmentId,
    renews: own !== undefined && own.health.kind !== "expired",
  } as const;
  if (target.kind === "target") {
    const known = source.outgoing === "loaded";
    // Only a full-access link may mint a code there, and only a session that manages access on
    // the machine holding that link may ask it to.
    // A code got through a link always names the machine, so it too needs the source's links.
    const via = graph.edges.find(
      (edge): edge is FleetLinkEdge =>
        known &&
        edge.kind === "link" &&
        edge.to === target.id &&
        edge.from !== source.id &&
        edge.link.access === "full-access" &&
        edge.health.kind === "reachable" &&
        graph.nodes.some(
          (node) =>
            node.id === edge.from &&
            node.kind === "environment" &&
            node.phase === "connected" &&
            node.canWriteAccess,
        ),
    );
    // A link the source has keeps its own addresses, even if the client thinks it expired.
    const ownUrls = own?.link.urls.filter((url) => url.trim() !== "") ?? [];
    return {
      ...base,
      path: via === undefined ? "pairing-code" : "through-link",
      target: {
        kind: "address",
        addresses: own !== undefined ? ownUrls : target.address === null ? [] : [target.address],
        saved: ownUrls.length > 0,
        // A link the source has without an address of its own names no machine at another's.
        ...(known && (own === undefined || ownUrls.length > 0)
          ? { expected: { environmentId: target.environmentId, label: target.label } }
          : {}),
        ...(via === undefined
          ? {}
          : {
              through: {
                viaEnvironmentId: via.sourceEnvironmentId,
                environmentId: target.environmentId,
                label: target.label,
              },
            }),
      },
    };
  }
  return {
    ...base,
    path: target.kind === "environment" && target.mintable ? "code-less" : "pairing-code",
    target: { kind: "machine", environmentId: target.environmentId },
  };
}

/** Some of a stack's linked machines do not answer: its card grows a line to say how many do. */
export const fleetStackPartial = (stack: FleetStack) =>
  stack.kind === "targets" && stack.reachable < stack.memberIds.length;

/** Changes exactly when the layout would: machines, their names, their links and open stacks. */
export function fleetShapeKey(graph: FleetGraph, stacks: ReadonlyArray<FleetStack>): string {
  return [
    ...graph.nodes.map((node) =>
      [
        node.kind,
        node.id,
        node.label,
        "machine" in node ? node.machine : "",
        node.kind === "environment" && fleetLinksNoted(node),
      ].join("\u0000"),
    ),
    ...graph.edges.filter(isLinkEdge).map((edge) => edge.id),
    ...stacks.map((stack) =>
      [stack.id, stack.expanded, fleetStackPartial(stack), stack.memberIds.join()].join("\u0000"),
    ),
  ].join("\n");
}

export interface FleetRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface FleetPoint {
  readonly x: number;
  readonly y: number;
}

/** The boxes machines are drawn in: by what they are, then the ones this app is not connected to. */
export type FleetRegionId = "servers" | "computers" | "away" | "linked";

export interface FleetRegion {
  readonly id: FleetRegionId;
  readonly rect: FleetRect;
  /** The middle of its name, which straddles its top edge. */
  readonly tag: FleetPoint;
  /** How this app reaches it: one line for all its machines, ending just above its name. */
  readonly route: { readonly d: string; readonly arrow: FleetPoint } | null;
  /** The machines drawn in it on their own. */
  readonly nodeIds: ReadonlyArray<string>;
}

/** Where a machine's links leave and reach its card, and on which side the gutter lies. */
export interface FleetPort extends FleetPoint {
  readonly side: 1 | -1;
}

/** The machines an environment can work on, written on its card. */
export interface FleetCardLinks {
  /** One row for each link shown, by link. Empty on a crowded map, which only counts them. */
  readonly rows: ReadonlyMap<string, FleetRect>;
  readonly more: { readonly edgeIds: ReadonlyArray<string>; readonly rect: FleetRect } | null;
}

export interface FleetStackGeometry {
  /** The whole footprint: the sheets of a closed stack, or an open one's card and its tray. */
  readonly rect: FleetRect;
  /** The stack's card. Opening the stack leaves it where it is, and the tray grows out below. */
  readonly face: FleetRect;
  /** The panel an open stack draws its machines in, below its card. */
  readonly tray: FleetRect | null;
  /** In an open stack, the card standing for the machines it does not draw. */
  readonly more: FleetRect | null;
}

export interface FleetLayout {
  readonly regions: ReadonlyArray<FleetRegion>;
  /** Every machine drawn on its own. Members of a closed stack are not here. */
  readonly nodes: ReadonlyMap<string, FleetRect>;
  readonly stacks: ReadonlyMap<string, FleetStackGeometry>;
  /** By environment, the links its card lists. */
  readonly lists: ReadonlyMap<string, FleetCardLinks>;
  /** By machine or stack. An environment's link handle sits on its port. */
  readonly ports: ReadonlyMap<string, FleetPort>;
  /** The middle of the empty column every link between two machines runs in. */
  readonly gutter: number;
  readonly width: number;
  readonly height: number;
}

const CLIENT = { width: 168, height: 64 };
/** From the bottom of this app's beacon to the first regions. */
const TRUNK = { height: 62, turn: 16 };
/** Two columns of cards need this much; a narrower map stacks its regions. */
const TWO_COLUMNS_MIN = 560;
const MAP_WIDTH = { max: 960, unmeasured: 760, stacked: 480, lone: 360 };
/** The only region this app connects to takes both columns once it has this many cards. */
const REGION_SPREADS_AT = 4;
/** The empty column between two regions, or right of them when they are stacked. */
const GUTTER = { between: 60, beside: 34, besideLane: 10 };
/** `top` leaves room for the half of its name that lies inside. */
const REGION = { pad: 12, top: 28, gap: 34, tag: 28 };
const CARD_GAP = 10;
/** Everything on a card starts at `text`, past its icon. */
const CARD = { padY: 13, text: 51, right: 39, eyebrow: 16, line: 20 };
/** `trim` is the room inside and under the last row, which the card's own edge already gives. */
const LIST = { gap: 10, label: 16, first: 4, row: 24, pitch: 26, trim: 4, shown: 5 };
/** With more environments than this, a card counts its links instead of listing them. */
const LISTS_UP_TO = 8;
/** `partial` is the room a stack adds to say how many of its machines answer. */
const STACK = { height: 60, partial: 24, lift: 8 };
const CHIP = { width: 124, height: 28, gap: 6 };
const TRAY = { pad: 8, gap: 4 };
/** A machine's links out run this far on one side of the gutter's middle, its links in on the other. */
const LANE = 7;
/** How far a line stays clear of the cards it joins: its start, and its arrowhead. */
const CLEAR = { start: 4, tip: 7 };
const CORNER = 8;

/** The width of a semibold Latin letter; one of a wide script takes about two. */
const NAME_LETTER = 7.2;
const WIDE =
  /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|\p{Extended_Pictographic}/u;
const nameWidth = (label: string) =>
  [...label].reduce(
    (sum, char) => sum + (/\p{M}/u.test(char) ? 0 : WIDE.test(char) ? 2 : 1) * NAME_LETTER,
    0,
  );

/** How many lines a card this wide gives a name: an estimate, so the card also cuts it there. */
export const fleetNameLines = (label: string, cardWidth: number): 1 | 2 =>
  nameWidth(label) > cardWidth - CARD.text - CARD.right ? 2 : 1;

/** Horizontal, a vertical run at `viaX`, then horizontal again, with rounded turns. */
function elbowPath(x0: number, y0: number, viaX: number, x1: number, y1: number): string {
  const dy = y1 - y0;
  if (Math.abs(dy) < 1) return `M${x0} ${y0}H${x1}`;
  const r = Math.min(CORNER, Math.abs(dy) / 2, Math.abs(viaX - x0), Math.abs(x1 - viaX));
  const sy = Math.sign(dy);
  const inX = Math.sign(viaX - x0);
  const outX = Math.sign(x1 - viaX);
  return [
    `M${x0} ${y0}`,
    `H${viaX - inX * r}`,
    `Q${viaX} ${y0} ${viaX} ${y0 + sy * r}`,
    `V${y1 - sy * r}`,
    `Q${viaX} ${y1} ${viaX + outX * r} ${y1}`,
    `H${x1}`,
  ].join("");
}

/** Down, across at `turnY`, then down again, with rounded turns. */
function trunkPath(x0: number, y0: number, turnY: number, x1: number, y1: number): string {
  const dx = x1 - x0;
  if (Math.abs(dx) < 1) return `M${x0} ${y0}V${y1}`;
  const r = Math.min(CORNER, Math.abs(dx) / 2);
  const side = Math.sign(dx);
  return [
    `M${x0} ${y0}`,
    `V${turnY - r}`,
    `Q${x0} ${turnY} ${x0 + side * r} ${turnY}`,
    `H${x1 - side * r}`,
    `Q${x1} ${turnY} ${x1} ${turnY + r}`,
    `V${y1}`,
  ].join("");
}

type FleetCard =
  | { readonly kind: "node"; readonly id: string; readonly node: FleetNode }
  | { readonly kind: "stack"; readonly id: string; readonly stack: FleetStack };

const COMPUTERS: ReadonlySet<EnvironmentMachineKind | null> = new Set([
  "desktop",
  "laptop",
  "linux",
  "mac-mini",
  "mac-studio",
] satisfies EnvironmentMachineKind[]);

/** Every region with something in it, in reading order. */
function fleetRegions(graph: FleetGraph, stacks: ReadonlyArray<FleetStack>) {
  const cards: Record<FleetRegionId, FleetCard[]> = {
    servers: [],
    computers: [],
    away: [],
    linked: [],
  };
  const stacked = new Set(stacks.flatMap((stack) => stack.memberIds));
  for (const stack of stacks) {
    cards[stack.kind === "targets" ? "linked" : "away"].push({
      kind: "stack",
      id: stack.id,
      stack,
    });
  }
  for (const node of graph.nodes) {
    if (node.kind === "client" || stacked.has(node.id)) continue;
    const region =
      node.kind === "target" ? "linked" : COMPUTERS.has(node.machine) ? "computers" : "servers";
    cards[region].push({ kind: "node", id: node.id, node });
  }
  return (["servers", "computers", "away", "linked"] as const)
    .map((id) => ({ id, cards: cards[id] }))
    .filter((region) => region.cards.length > 0);
}

/** A connected environment whose links cannot be listed says so where the list would be. */
export const fleetLinksNoted = (node: FleetEnvironmentNode) =>
  node.phase === "connected" && node.outgoing !== "loaded";

/**
 * This app on top, one line from it to each region of machines, and the machines in them as
 * cards that list what each can work on. The cards never depend on what is in focus: the lines
 * between machines are drawn over them for one machine at a time, by `fleetLinkLines`.
 */
export function layoutFleetGraph(
  graph: FleetGraph,
  stacks: ReadonlyArray<FleetStack> = [],
  canvasWidth?: number,
): FleetLayout {
  const regions = fleetRegions(graph, stacks);
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.kind !== "link") continue;
    const own = outgoing.get(edge.from);
    if (own === undefined) outgoing.set(edge.from, [edge.id]);
    else own.push(edge.id);
  }
  const linked = outgoing.size > 0;
  const listed = graph.nodes.filter((node) => node.kind === "environment").length <= LISTS_UP_TO;

  const room = Math.min(
    MAP_WIDTH.max,
    canvasWidth === undefined
      ? MAP_WIDTH.unmeasured
      : canvasWidth - fleetFitPadding(canvasWidth) * 2,
  );
  const cardCount = regions.reduce((sum, region) => sum + region.cards.length, 0);
  const wide = room >= TWO_COLUMNS_MIN && cardCount > 1;
  const beside = linked && !wide ? GUTTER.beside : 0;
  const width = wide
    ? room
    : Math.min(room, (cardCount > 1 ? MAP_WIDTH.stacked : MAP_WIDTH.lone) + beside);
  const columnWidth = wide ? (width - GUTTER.between) / 2 : width - beside;
  const columnX = (column: number) => column * (columnWidth + GUTTER.between);
  const cardWidth = columnWidth - REGION.pad * 2;
  const gutter = wide ? width / 2 : width - GUTTER.besideLane;

  const headerHeight = (label: string) =>
    CARD.eyebrow + CARD.line * fleetNameLines(label, cardWidth);
  const trayShape = (stack: FleetStack) => {
    const cells = stack.shownIds.length + Number(stack.memberIds.length > stack.shownIds.length);
    const fitting = Math.floor((cardWidth - TRAY.pad * 2 + CHIP.gap) / (CHIP.width + CHIP.gap));
    const columns = Math.max(1, fitting);
    const rows = Math.ceil(cells / columns);
    return { columns, height: TRAY.pad * 2 + rows * (CHIP.height + CHIP.gap) - CHIP.gap };
  };
  const faceHeight = (stack: FleetStack) =>
    STACK.height + (fleetStackPartial(stack) ? STACK.partial : 0);
  const cardHeight = (card: FleetCard, open: boolean) => {
    if (card.kind === "stack") {
      const tray = open && card.stack.expanded ? TRAY.gap + trayShape(card.stack).height : 0;
      return STACK.lift + faceHeight(card.stack) + tray;
    }
    const { node } = card;
    const base = CARD.padY * 2 + headerHeight(node.label);
    if (node.kind !== "environment") return base;
    const links = outgoing.get(node.id)?.length ?? 0;
    if (links === 0) return base + (fleetLinksNoted(node) ? LIST.first + LIST.label : 0);
    if (!listed) return base + LIST.first + LIST.label;
    const rows = Math.min(links, LIST.shown) + Number(links > LIST.shown);
    return base + LIST.gap + LIST.label + LIST.first + rows * LIST.pitch - LIST.trim;
  };

  /** The shorter column takes the next one; of two as tall, the left. */
  const shorter = (floors: ReadonlyArray<number>) => (floors[0]! <= floors[1]! ? 0 : 1);
  /**
   * Which columns each region and card stand in, decided as if every stack were closed, so
   * opening one only pushes down what is below it.
   */
  const plan = (() => {
    const floors = [0, wide ? 0 : Infinity];
    const alone = regions[1]?.id !== "computers";
    return regions.map((region, index) => {
      const last = index === regions.length - 1;
      const full =
        wide &&
        (index === 0
          ? alone && region.cards.length >= (last ? 2 : REGION_SPREADS_AT)
          : index > 1 && last && region.cards.length > 1);
      const start = shorter(floors);
      const top = full ? Math.max(...floors) : floors[start]!;
      const inner = [top, top];
      const columns = region.cards.map((card) => {
        const column = full ? shorter(inner) : start;
        inner[column]! += cardHeight(card, false) + CARD_GAP;
        return column;
      });
      const bottom = Math.max(...inner) + REGION.top + REGION.gap;
      if (full) floors.fill(bottom);
      else floors[start] = bottom;
      return { full, start, columns };
    });
  })();

  const nodes = new Map<string, FleetRect>();
  const stackGeometry = new Map<string, FleetStackGeometry>();
  const lists = new Map<string, FleetCardLinks>();
  const ports = new Map<string, FleetPort>();

  const placeStack = (stack: FleetStack, x: number, y: number) => {
    const face = { x, y: y + STACK.lift, width: cardWidth, height: faceHeight(stack) };
    const rect = { x, y, width: cardWidth, height: STACK.lift + face.height };
    if (!stack.expanded) {
      stackGeometry.set(stack.id, { rect, face, tray: null, more: null });
      return;
    }
    const shape = trayShape(stack);
    const tray = {
      x,
      y: face.y + face.height + TRAY.gap,
      width: cardWidth,
      height: shape.height,
    };
    const chipWidth = (cardWidth - TRAY.pad * 2 - (shape.columns - 1) * CHIP.gap) / shape.columns;
    const cell = (index: number): FleetRect => ({
      x: x + TRAY.pad + (index % shape.columns) * (chipWidth + CHIP.gap),
      y: tray.y + TRAY.pad + Math.floor(index / shape.columns) * (CHIP.height + CHIP.gap),
      width: chipWidth,
      height: CHIP.height,
    });
    stack.shownIds.forEach((memberId, index) => nodes.set(memberId, cell(index)));
    stackGeometry.set(stack.id, {
      rect: { ...rect, height: rect.height + TRAY.gap + tray.height },
      face,
      tray,
      more: stack.memberIds.length > stack.shownIds.length ? cell(stack.shownIds.length) : null,
    });
  };

  const placeList = (id: string, top: number, x: number) => {
    const edgeIds = outgoing.get(id);
    if (edgeIds === undefined) return;
    if (!listed) {
      lists.set(id, { rows: new Map(), more: null });
      return;
    }
    const row = (index: number): FleetRect => ({
      x: x + CARD.text - 6,
      y: top + LIST.gap + LIST.label + LIST.first + index * LIST.pitch,
      width: cardWidth - CARD.text - 2,
      height: LIST.row,
    });
    const rest = edgeIds.slice(LIST.shown);
    lists.set(id, {
      rows: new Map(edgeIds.slice(0, LIST.shown).map((edgeId, index) => [edgeId, row(index)])),
      more: rest.length === 0 ? null : { edgeIds: rest, rect: row(LIST.shown) },
    });
  };

  const firstTop = CLIENT.height + TRUNK.height;
  const floors = [firstTop, firstTop];
  const clientX = wide ? width / 2 : columnWidth / 2;
  const drawn = regions.map((region, index): FleetRegion => {
    const { full, start, columns } = plan[index]!;
    const top = full ? Math.max(...floors) : floors[start]!;
    const inner = [top + REGION.top, top + REGION.top];
    region.cards.forEach((card, cardIndex) => {
      const column = columns[cardIndex]!;
      const x = columnX(column) + REGION.pad;
      const y = inner[column]!;
      const side = wide && column === 1 ? -1 : 1;
      const portX = side === 1 ? x + cardWidth : x;
      if (card.kind === "stack") {
        placeStack(card.stack, x, y);
        ports.set(card.id, { x: portX, y: y + STACK.lift + STACK.height / 2, side });
      } else {
        const header = headerHeight(card.node.label);
        nodes.set(card.id, { x, y, width: cardWidth, height: cardHeight(card, true) });
        ports.set(card.id, { x: portX, y: y + CARD.padY + header / 2, side });
        placeList(card.id, y + CARD.padY + header, x);
      }
      inner[column] = y + cardHeight(card, true) + CARD_GAP;
    });
    const height = Math.max(...inner) - CARD_GAP + REGION.pad - top;
    const rect = {
      x: full ? 0 : columnX(start),
      y: top,
      width: full ? width : columnWidth,
      height,
    };
    // Only a region with nothing above it keeps its middle clear of the gutter's lines.
    const tagX = full && top > firstTop ? columnWidth / 2 : rect.x + rect.width / 2;
    const reached = region.id === "servers" || region.id === "computers";
    const tipY = top - REGION.tag / 2 - 6;
    const above = top === firstTop ? CLIENT.height + 2 : top - REGION.gap + 4;
    const next = top + height + REGION.gap;
    if (full) floors.fill(next);
    else floors[start] = next;
    return {
      id: region.id,
      rect,
      tag: { x: tagX, y: top },
      route: reached
        ? {
            d:
              top === firstTop
                ? trunkPath(clientX, above, above + TRUNK.turn, tagX, tipY)
                : `M${tagX} ${above}V${tipY}`,
            arrow: { x: tagX, y: tipY },
          }
        : null,
      nodeIds: region.cards.flatMap((card) => (card.kind === "node" ? [card.id] : [])),
    };
  });
  nodes.set(FLEET_CLIENT_NODE_ID, { x: clientX - CLIENT.width / 2, y: 0, ...CLIENT });

  return {
    regions: drawn,
    nodes,
    stacks: stackGeometry,
    lists,
    ports,
    gutter,
    width,
    height: Math.max(CLIENT.height, ...drawn.map((region) => region.rect.y + region.rect.height)),
  };
}

/** A line between two machines, read from the one in focus: what it can work on, or what can work on it. */
export interface FleetLinkLine {
  readonly key: string;
  readonly direction: "out" | "in";
  /** The link it stands for, or null for the line of a stack's links. */
  readonly edge: FleetLinkEdge | null;
  readonly d: string;
  /** The end no other line shares, where a pointer can tell which one it is on. */
  readonly end: string;
  readonly arrow: FleetPoint & { readonly side: 1 | -1 };
}

/**
 * The machine whose links the map shows while nothing else is in focus: the one this app runs
 * on, else the first one with a link.
 */
export function fleetHomeId(graph: FleetGraph): string | null {
  const links = graph.edges.filter(isLinkEdge);
  const linked = new Set(links.flatMap((link) => [link.from, link.to]));
  const here = graph.edges.find(
    (edge) =>
      edge.kind === "route" &&
      edge.routeKind === "loopback" &&
      edge.state === "in-use" &&
      linked.has(edge.to),
  );
  return (
    here?.to ??
    graph.nodes.find((node) => node.kind === "environment" && linked.has(node.id))?.id ??
    null
  );
}

/** The links of one machine, stack or link as lines through the gutter. */
export function fleetLinkLines(
  graph: FleetGraph,
  stacks: ReadonlyArray<FleetStack>,
  layout: FleetLayout,
  focus: FleetFocus,
): FleetLinkLine[] {
  const stackOf = new Map<string, string>();
  for (const stack of stacks) for (const id of stack.memberIds) stackOf.set(id, stack.id);
  const cardOf = (id: string) => stackOf.get(id) ?? id;
  const links = graph.edges.filter(isLinkEdge);
  const picked = focus.kind === "edge" ? links.find((link) => link.id === focus.id) : undefined;
  const ownId = focus.kind === "edge" ? picked?.from : focus.id;
  if (ownId === undefined) return [];
  const own = layout.ports.get(cardOf(ownId));
  if (own === undefined) return [];
  const lines = new Map<string, FleetLinkLine>();
  for (const edge of links) {
    const direction =
      edge.from === ownId ? "out" : edge.to === ownId || cardOf(edge.to) === ownId ? "in" : null;
    if (direction === null) continue;
    // One link in focus brings only the link that answers it.
    if (picked !== undefined && edge !== picked && edge.from !== picked.to) continue;
    const otherId = cardOf(direction === "out" ? edge.to : edge.from);
    const other = layout.ports.get(otherId);
    const key = `${direction}:${otherId}`;
    if (other === undefined || other === own || lines.has(key)) continue;
    const offset = direction === "out" ? -LANE : LANE;
    const [from, to] = direction === "out" ? [own, other] : [other, own];
    const x0 = from.x + from.side * CLEAR.start;
    const x1 = to.x + to.side * CLEAR.tip;
    const via = layout.gutter + offset;
    const y0 = from.y + offset;
    const y1 = to.y + offset;
    const folded = stackOf.has(edge.to);
    lines.set(key, {
      key,
      direction,
      edge: folded ? null : edge,
      d: elbowPath(x0, y0, via, x1, y1),
      end: direction === "out" ? `M${via} ${y1}H${x1}` : `M${x0} ${y0}H${via}`,
      arrow: { x: x1, y: y1, side: to.side },
    });
  }
  return [...lines.values()];
}

/** What the arrow keys move between: every machine drawn, and each stack's controls. */
export function fleetFocusRects(layout: FleetLayout): ReadonlyMap<string, FleetRect> {
  const rects = new Map(layout.nodes);
  for (const [id, geometry] of layout.stacks) {
    rects.set(id, geometry.face);
    if (geometry.more !== null) rects.set(fleetMoreNodeId(id), geometry.more);
  }
  return rects;
}

/** The machines drawn on their own that a selection box touches. */
export function fleetNodesInBox(layout: FleetLayout, box: FleetRect): string[] {
  const inside: string[] = [];
  for (const [id, rect] of layout.nodes) {
    if (
      id !== FLEET_CLIENT_NODE_ID &&
      rect.x < box.x + box.width &&
      box.x < rect.x + rect.width &&
      rect.y < box.y + box.height &&
      box.y < rect.y + rect.height
    ) {
      inside.push(id);
    }
  }
  return inside;
}

/** What pressing or dropping an environment's link handle starts. */
export type FleetLinkAction =
  /** The batch flow, opened on these machines. Which of them it can link is its own to say. */
  | {
      readonly kind: "batch";
      readonly sourceEnvironmentId: EnvironmentId;
      readonly environmentIds: ReadonlyArray<EnvironmentId>;
    }
  /**
   * None of the machines dropped on can be linked from here in one go: this client has no
   * session on any of them, so each needs a pairing code. `machineIds` are the map's nodes.
   */
  | {
      readonly kind: "code-only";
      readonly sourceId: string;
      readonly sourceEnvironmentId: EnvironmentId;
      readonly machineIds: ReadonlyArray<string>;
    }
  /** The single link flow; `offer` is null when no machine was named. */
  | {
      readonly kind: "single";
      readonly sourceEnvironmentId: EnvironmentId;
      readonly offer: Extract<FleetLinkOffer, { kind: "link" }> | null;
    };

/**
 * A drop on a stack links to its machines; a drop on a selected machine, or a press of the
 * handle while others are selected, links to the selection. Anything else is one link.
 */
export function fleetLinkAction(
  graph: FleetGraph,
  stacks: ReadonlyArray<FleetStack>,
  selected: ReadonlySet<string>,
  sourceId: string,
  targetId: string | null,
): FleetLinkAction | null {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const source = byId.get(sourceId);
  if (source?.kind !== "environment" || source.linking !== "ready") return null;
  const sourceEnvironmentId = source.environmentId;
  const batch = (picked: Iterable<string>): FleetLinkAction | null => {
    const environmentIds = new Set<EnvironmentId>();
    const machineIds: string[] = [];
    let known = false;
    for (const id of picked) {
      const node = byId.get(id);
      if (node === undefined || node.kind === "client" || node.id === source.id) continue;
      if (!environmentIds.has(node.environmentId)) machineIds.push(node.id);
      environmentIds.add(node.environmentId);
      known ||= node.kind !== "target";
    }
    if (environmentIds.size === 0) return null;
    if (known) return { kind: "batch", sourceEnvironmentId, environmentIds: [...environmentIds] };
    const [only, ...rest] = machineIds;
    if (rest.length > 0 || only === undefined) {
      return { kind: "code-only", sourceId: source.id, sourceEnvironmentId, machineIds };
    }
    // One such machine is the single flow's, which asks for its code.
    const offer = fleetLinkOffer(graph, sourceId, only);
    return offer.kind === "link" ? { kind: "single", sourceEnvironmentId, offer } : null;
  };
  const stack = targetId === null ? undefined : stacks.find((entry) => entry.id === targetId);
  if (stack !== undefined) return batch(stack.memberIds);
  if (targetId === null || selected.has(targetId)) {
    const picked = batch(selected);
    if (picked !== null) return picked;
  }
  if (targetId === null) return { kind: "single", sourceEnvironmentId, offer: null };
  const offer = fleetLinkOffer(graph, sourceId, targetId);
  return offer.kind === "link" ? { kind: "single", sourceEnvironmentId, offer } : null;
}

export function fleetNameMatches(label: string, query: string): boolean {
  const needle = normalizeSearchText(query);
  return needle !== "" && normalizeSearchText(label).includes(needle);
}

/** Machines whose name holds the query, drawn or folded, in name order. */
export function fleetSearch(graph: FleetGraph, query: string): string[] {
  return graph.nodes
    .filter((node) => node.kind !== "client" && fleetNameMatches(node.label, query))
    .slice()
    .sort((left, right) => labelOrder.compare(left.label, right.label))
    .map((node) => node.id);
}

export type FleetDirection = "up" | "down" | "left" | "right";

/** The nearest item in that direction, for arrow keys. Sideways distance counts double. */
export function nextFleetNode(
  rects: ReadonlyMap<string, FleetRect>,
  fromId: string,
  direction: FleetDirection,
): string | null {
  const from = rects.get(fromId);
  if (!from) return null;
  const horizontal = direction === "left" || direction === "right";
  const sign = direction === "left" || direction === "up" ? -1 : 1;
  const center = (rect: FleetRect) => ({
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  });
  const origin = center(from);
  let best: { readonly id: string; readonly score: number } | null = null;
  for (const [id, rect] of rects) {
    if (id === fromId) continue;
    const point = center(rect);
    const along = sign * (horizontal ? point.x - origin.x : point.y - origin.y);
    const across = Math.abs(horizontal ? point.y - origin.y : point.x - origin.x);
    if (along < 1) continue;
    const score = along + across * 2;
    if (best === null || score < best.score) best = { id, score };
  }
  return best?.id ?? null;
}

export interface FleetViewTransform {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

const FLEET_MIN_SCALE = 0.3;
const FLEET_MAX_SCALE = 2;
/** The map is laid out for its canvas, so its text is the size of the rest of the app's. */
const FLEET_FIT_MAX_SCALE = 1;

/** The canvas width a layout is made for: steps, so dragging a window edge relays it rarely. */
export const fleetLayoutWidth = (canvasWidth: number) => Math.floor(canvasWidth / 16) * 16;

/** The margin the fit leaves around the map: a narrow canvas spends less of itself on it. */
const fleetFitPadding = (canvasWidth: number) => (canvasWidth < 720 ? 16 : 28);

const fitScale = (available: number, extent: number, padding: number) =>
  Math.max(0.01, (available - padding * 2) / Math.max(1, extent));

/** Centers the whole map in the viewport at the largest scale that shows all of it. */
export function fitFleetLayout(
  layout: Pick<FleetLayout, "width" | "height">,
  viewport: { readonly width: number; readonly height: number },
): FleetViewTransform {
  const padding = fleetFitPadding(viewport.width);
  const scale = Math.min(
    FLEET_FIT_MAX_SCALE,
    fitScale(viewport.width, layout.width, padding),
    fitScale(viewport.height, layout.height, padding),
  );
  return {
    scale,
    x: (viewport.width - layout.width * scale) / 2,
    y: (viewport.height - layout.height * scale) / 2,
  };
}

/** How tall the canvas wants to be at this width: the fitted map plus padding, within bounds. */
export function fleetCanvasHeight(
  layout: Pick<FleetLayout, "width" | "height">,
  width: number,
  bounds: { readonly min: number; readonly max: number },
): number {
  const padding = fleetFitPadding(width);
  const scale = Math.min(FLEET_FIT_MAX_SCALE, fitScale(width, layout.width, padding));
  const wanted = Math.ceil(layout.height * scale + padding * 2);
  return Math.max(bounds.min, Math.min(bounds.max, wanted));
}

/** Zooms by `factor`, keeping the map point under `anchor` where it is. */
export function zoomFleetView(
  view: FleetViewTransform,
  factor: number,
  anchor: FleetPoint,
  fitScale = view.scale,
): FleetViewTransform {
  // A fit of a very large setup sits below the manual minimum: zooming out stops at the fit
  // instead of jumping up, and can return to it after zooming in.
  const floor = Math.min(FLEET_MIN_SCALE, fitScale, view.scale);
  const scale = Math.max(floor, Math.min(FLEET_MAX_SCALE, view.scale * factor));
  const ratio = scale / view.scale;
  return {
    scale,
    x: anchor.x - (anchor.x - view.x) * ratio,
    y: anchor.y - (anchor.y - view.y) * ratio,
  };
}

/** A view that is not the fit: set by hand, or kept in place while a stack opened or closed. */
export interface FleetHeldView {
  /** The shape it was set on. It holds while the map keeps that shape. */
  readonly key: string;
  readonly view: FleetViewTransform;
  readonly height: number;
  /** Eased into; a drag or pinch tracks the hand instead. */
  readonly glide: boolean;
  /** What closing the stack again returns to, while nothing else has moved the view since. */
  readonly undo: { readonly key: string; readonly held: FleetHeldView | null } | null;
}

/**
 * The view after a stack opened or closed. Its card stays where it was on screen and the scale
 * holds, so nothing is fitted again. The canvas grows to show what the stack added, up to its
 * bound; past that the user pans. Only a stack wider than the canvas at this scale shrinks the
 * view, and then just to its width. Toggling it back returns the view it had before.
 */
export function anchorFleetView(input: {
  readonly key: string;
  /** The shape, the view held on it and the canvas before the change. */
  readonly from: {
    readonly key: string;
    readonly held: FleetHeldView | null;
    readonly view: FleetViewTransform;
    readonly size: { readonly width: number; readonly height: number };
    readonly face: FleetPoint;
  };
  /** The stack and the map after it. */
  readonly stack: Pick<FleetStackGeometry, "rect" | "face" | "tray">;
  readonly layout: Pick<FleetLayout, "width" | "height">;
  readonly bounds: { readonly min: number; readonly max: number };
}): FleetHeldView {
  const { from, stack, layout, bounds } = input;
  const { size } = from;
  if (from.held?.undo?.key === input.key) {
    const { held } = from.held.undo;
    // With no view held before, a stale entry eases the scene back to the fit.
    return held === null
      ? { key: "", view: from.view, height: size.height, glide: true, undo: null }
      : { ...held, glide: true };
  }
  const padding = fleetFitPadding(size.width);
  const top = from.face.y * from.view.scale + from.view.y;
  const scale = Math.min(from.view.scale, fitScale(size.width, stack.rect.width, padding));
  const view =
    scale < from.view.scale
      ? { scale, x: padding - stack.face.x * scale, y: top - stack.face.y * scale }
      : {
          scale,
          x: from.view.x + (from.face.x - stack.face.x) * scale,
          y: from.view.y + (from.face.y - stack.face.y) * scale,
        };
  const wanted = Math.ceil(view.y + layout.height * scale + padding);
  const opened = stack.tray !== null;
  return {
    key: input.key,
    view,
    height: Math.max(
      bounds.min,
      Math.min(bounds.max, opened ? Math.max(size.height, wanted) : Math.min(size.height, wanted)),
    ),
    glide: true,
    undo: { key: from.key, held: from.held },
  };
}
