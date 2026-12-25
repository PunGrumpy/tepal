import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { msg, type Msg } from "gt-react";
import {
  CloudIcon,
  LaptopIcon,
  MonitorIcon,
  ServerIcon,
  createLucideIcon,
  type LucideProps,
} from "lucide-react";
import type { FunctionComponent } from "react";
import { LinuxIcon } from "./Icons";

const MacMiniIcon = createLucideIcon("mac-mini", [
  ["rect", { x: "3", y: "6", width: "18", height: "12", rx: "2.5", key: "case" }],
  [
    "circle",
    { cx: "7.5", cy: "12", r: "1.25", fill: "currentColor", stroke: "none", key: "light" },
  ],
]);

const MacStudioIcon = createLucideIcon("mac-studio", [
  ["rect", { x: "3", y: "5", width: "18", height: "14", rx: "2.5", key: "case" }],
  ["path", { d: "M7 15h.01M11 15h.01M15 15h2", key: "ports" }],
]);

const ICON_BY_KIND: Record<EnvironmentMachineKind, FunctionComponent<LucideProps>> = {
  server: ServerIcon,
  cloud: CloudIcon,
  linux: LinuxIcon,
  desktop: MonitorIcon,
  laptop: LaptopIcon,
  "mac-mini": MacMiniIcon,
  "mac-studio": MacStudioIcon,
};

export const ENVIRONMENT_MACHINE_KIND_LABELS: Record<EnvironmentMachineKind, string | Msg> = {
  server: msg("Server"),
  cloud: msg("Cloud VM"),
  linux: msg("Linux/WSL"),
  desktop: msg({ context: "machine type" })`Desktop`,
  laptop: msg("Laptop"),
  "mac-mini": msg("Mini PC"),
  "mac-studio": msg("Workstation"),
};

export function environmentMachineIcon(
  kind: EnvironmentMachineKind,
): FunctionComponent<LucideProps> {
  return ICON_BY_KIND[kind];
}

export function EnvironmentMachineIcon({
  kind,
  ...props
}: LucideProps & { readonly kind: EnvironmentMachineKind }) {
  const Icon = ICON_BY_KIND[kind];
  return <Icon {...props} />;
}
