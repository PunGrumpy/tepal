import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  getProjectFaviconResourceKey,
  isProjectFaviconFallbackUrl,
} from "@t3tools/shared/projectFavicon";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import type { ProjectIconOverride } from "@t3tools/contracts/project";
import { FolderCodeIcon, ListTreeIcon } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { createElement, lazy, Suspense, useState } from "react";
import { useAtomValue } from "@effect/atom-react";
import { projectFaviconCache } from "../assets/projectFaviconCache";
import { projectFaviconUrlAtom, refreshProjectFaviconUrl } from "../state/assets";
import { deriveProjectIdentity } from "../projectIdentity";
import { projectIconColorClassName } from "../projectIconColors";
import { firstGrapheme, ProjectMonogram } from "./ProjectMonogram";
import { observeIntersection } from "~/lib/observeIntersection";
import { cn } from "~/lib/utils";

// All lucide icons load as one chunk, only once a project uses a lucide override.
const LucideProjectIcon = lazy(() =>
  import("../lib/lucideIconByName").then(({ lucideIconByName }) => ({
    default: function LucideProjectIcon(props: { name: string; className: string }) {
      return createElement(lucideIconByName(props.name) ?? FolderCodeIcon, {
        className: props.className,
      });
    },
  })),
);

function DynamicProjectIconFallback() {
  return <FolderCodeIcon className="size-full text-inherit" />;
}

const DEFERRED_FAVICON_SETTLE_MS = 50;

const LOGO_SAMPLE_SIZE = 16;

/** Whether a logo is drawn on transparency, so a circle would cut the drawing and not a background. */
function isCutoutLogo(image: HTMLImageElement): boolean {
  const context = Object.assign(document.createElement("canvas"), {
    width: LOGO_SAMPLE_SIZE,
    height: LOGO_SAMPLE_SIZE,
  }).getContext("2d");
  if (!context) return false;
  const scale = LOGO_SAMPLE_SIZE / Math.max(image.naturalWidth, image.naturalHeight, 1);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const center = LOGO_SAMPLE_SIZE / 2;
  context.drawImage(image, center - width / 2, center - height / 2, width, height);
  let pixels: Uint8ClampedArray;
  try {
    pixels = context.getImageData(0, 0, LOGO_SAMPLE_SIZE, LOGO_SAMPLE_SIZE).data;
  } catch {
    // Another environment's signed URL is cross-origin, which makes its pixels unreadable.
    return false;
  }
  let outside = 0;
  let opaque = 0;
  for (let y = 0; y < LOGO_SAMPLE_SIZE; y++) {
    for (let x = 0; x < LOGO_SAMPLE_SIZE; x++) {
      if (Math.hypot(x + 0.5 - center, y + 0.5 - center) <= center) continue;
      outside += 1;
      opaque += (pixels[(y * LOGO_SAMPLE_SIZE + x) * 4 + 3] ?? 0) / 255;
    }
  }
  return opaque / outside < 0.35;
}

function ProjectLogo(props: {
  readonly src: string;
  readonly className?: string | undefined;
  readonly onError?: () => void;
}) {
  return (
    <img
      src={props.src}
      alt=""
      className={cn(
        "size-3.5 shrink-0 rounded-full object-contain data-cutout:rounded-[25%]",
        props.className,
      )}
      onLoad={({ currentTarget }) =>
        currentTarget.toggleAttribute("data-cutout", isCutoutLogo(currentTarget))
      }
      onError={props.onError}
    />
  );
}

export type ProjectFaviconProject = Pick<
  EnvironmentProject,
  "environmentId" | "workspaceRoot" | "title" | "faviconPath" | "projectIcon"
>;

interface ProjectFaviconProps {
  readonly project: ProjectFaviconProject;
  readonly className?: string | undefined;
  readonly fallbackIcon?: ComponentType<{ className?: string }> | undefined;
  /** Projects whose icon to show, in order, when this project has none. */
  readonly fallbackProjects?: ReadonlyArray<ProjectFaviconProject>;
  /** The monogram shown when none of them has an icon. Defaults to this project's title. */
  readonly monogramTitle?: string;
  /** Defers automatic icon URL requests until the icon stays visible briefly. */
  readonly defer?: boolean | undefined;
}

function renderExplicitProjectIcon(
  icon: ProjectIconOverride | null | undefined,
  className?: string,
): ReactNode | null {
  if (icon?.kind === "monogram") {
    return <ProjectMonogram text={icon.text} color={icon.color} className={className} />;
  }
  if (icon?.kind === "emoji") {
    return (
      <ProjectFaviconFallback className={className} icon={FolderCodeIcon} emoji={icon.emoji} />
    );
  }
  if (icon?.kind === "lucide") {
    const colorClassName = projectIconColorClassName(icon.color);
    const iconClassName = cn(
      "@container inline-flex size-3.5 shrink-0 items-center justify-center",
      colorClassName,
      className,
    );
    return (
      <span aria-hidden="true" className={iconClassName}>
        <Suspense fallback={<DynamicProjectIconFallback />}>
          <LucideProjectIcon
            name={icon.name}
            className={cn("size-full @min-[1.25rem]:size-4 @min-[1.5rem]:size-5", colorClassName)}
          />
        </Suspense>
      </span>
    );
  }
  return null;
}

export function ProjectFavicon(input: ProjectFaviconProps) {
  const explicit = renderExplicitProjectIcon(input.project.projectIcon, input.className);
  if (explicit !== null) return explicit;
  if (input.defer) return <DeferredAutomaticProjectFavicon {...input} />;
  return <AutomaticProjectFavicon {...input} />;
}

function previewProjectIcon(input: ProjectFaviconProps): ReactNode {
  const candidates = input.fallbackProjects
    ? [input.project, ...input.fallbackProjects]
    : [input.project];
  for (const candidate of candidates) {
    const explicit = renderExplicitProjectIcon(candidate.projectIcon, input.className);
    if (explicit !== null) return explicit;
    const cached = projectFaviconCache.peek({
      environmentId: candidate.environmentId,
      cwd: candidate.workspaceRoot,
      faviconPath: candidate.faviconPath,
    });
    if (cached && !isProjectFaviconFallbackUrl(cached)) {
      return <ProjectLogo src={cached} className={input.className} />;
    }
  }
  return (
    <ProjectFaviconFallback
      className={input.className}
      icon={input.fallbackIcon ?? FolderCodeIcon}
      projectName={input.monogramTitle ?? input.project.title}
    />
  );
}

function DeferredAutomaticProjectFavicon(input: ProjectFaviconProps) {
  const [activated, setActivated] = useState(() => typeof IntersectionObserver === "undefined");
  if (activated) {
    return <AutomaticProjectFavicon {...input} />;
  }
  return (
    <span
      ref={(node) => {
        if (!node) return;
        const win = node.ownerDocument.defaultView ?? window;
        let frame: number | undefined;
        let timer: number | undefined;
        const cancel = () => {
          if (frame !== undefined) {
            win.cancelAnimationFrame(frame);
            frame = undefined;
          }
          if (timer !== undefined) {
            win.clearTimeout(timer);
            timer = undefined;
          }
        };
        const unobserve = observeIntersection(node, (entry) => {
          if (!entry.isIntersecting) {
            cancel();
            return;
          }
          if (frame !== undefined || timer !== undefined) return;
          frame = win.requestAnimationFrame(() => {
            frame = undefined;
            timer = win.setTimeout(() => {
              timer = undefined;
              setActivated(true);
            }, DEFERRED_FAVICON_SETTLE_MS);
          });
        });
        return () => {
          cancel();
          unobserve();
        };
      }}
      className="inline-flex shrink-0"
    >
      {previewProjectIcon(input)}
    </span>
  );
}

function AutomaticProjectFavicon(input: ProjectFaviconProps) {
  const { project } = input;
  const target = {
    environmentId: project.environmentId,
    cwd: project.workspaceRoot,
    faviconPath: project.faviconPath,
  };
  const src = useAtomValue(projectFaviconUrlAtom(target));
  const FallbackIcon = input.fallbackIcon ?? FolderCodeIcon;
  const monogramTitle = input.monogramTitle ?? project.title;

  if (!src || isProjectFaviconFallbackUrl(src)) {
    const [nextProject, ...laterProjects] = input.fallbackProjects ?? [];
    if (nextProject) {
      return (
        <ProjectFavicon
          project={nextProject}
          className={input.className}
          fallbackIcon={input.fallbackIcon}
          fallbackProjects={laterProjects}
          monogramTitle={monogramTitle}
        />
      );
    }
    return (
      <ProjectFaviconFallback
        className={input.className}
        icon={FallbackIcon}
        projectName={monogramTitle}
      />
    );
  }

  const cacheKey = getProjectFaviconResourceKey(
    project.environmentId,
    project.workspaceRoot,
    project.faviconPath,
  );

  return (
    <ProjectFaviconImage
      key={cacheKey}
      src={src}
      className={input.className}
      fallbackIcon={FallbackIcon}
      fallbackProjectName={monogramTitle}
      // An icon too large to cache inline loads from a signed URL that expires.
      onRemoteLoadError={() => refreshProjectFaviconUrl(target)}
    />
  );
}

function ProjectFaviconFallback({
  className,
  icon: Icon,
  emoji,
  projectName,
}: {
  readonly className?: string | undefined;
  readonly icon: ComponentType<{ className?: string }>;
  readonly emoji?: string | undefined;
  readonly projectName?: string | undefined;
}) {
  if (projectName && projectName.trim().length > 0) {
    const identity = deriveProjectIdentity(projectName);
    return (
      <ProjectMonogram
        text={firstGrapheme(identity.monogram)}
        color={identity.color}
        className={className}
      />
    );
  }

  if (emoji) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex size-3.5 shrink-0 items-center justify-center leading-none [container-type:size]",
          className,
        )}
      >
        <span className="text-[length:80cqh] leading-none">{emoji}</span>
      </span>
    );
  }

  return <Icon className={cn("size-3.5 shrink-0 text-icon-muted", className)} />;
}

function ProjectFaviconImage({
  src,
  className,
  fallbackIcon: FallbackIcon,
  fallbackProjectName,
  onRemoteLoadError,
}: {
  readonly src: string;
  readonly className?: string | undefined;
  readonly fallbackIcon: ComponentType<{ className?: string }>;
  readonly fallbackProjectName?: string | undefined;
  readonly onRemoteLoadError: () => void;
}) {
  const [displayedSrc, setDisplayedSrc] = useState<string | null>(() =>
    src.startsWith("data:image/") ? src : null,
  );
  // One refresh per failure: a fresh URL for a file that cannot load would fail again.
  const [refreshedAfterError, setRefreshedAfterError] = useState(false);
  const isLoading = displayedSrc !== src;
  const handleLoadError = (failedSrc: string) => {
    setDisplayedSrc((currentSrc) => (currentSrc === failedSrc ? null : currentSrc));
    if (failedSrc.startsWith("data:") || refreshedAfterError) return;
    setRefreshedAfterError(true);
    onRemoteLoadError();
  };

  return (
    <>
      {displayedSrc === null ? (
        <ProjectFaviconFallback
          className={className}
          icon={FallbackIcon}
          projectName={fallbackProjectName}
        />
      ) : null}
      {displayedSrc ? (
        <ProjectLogo
          src={displayedSrc}
          className={className}
          onError={() => handleLoadError(displayedSrc)}
        />
      ) : null}
      {isLoading ? (
        // The attribute, not just the class: preflight hides [hidden] with !important, which
        // unlayered rules such as `.chat-markdown img` cannot override.
        <img
          src={src}
          alt=""
          hidden
          className="hidden"
          onLoad={() => {
            setDisplayedSrc(src);
            setRefreshedAfterError(false);
          }}
          onError={() => handleLoadError(src)}
        />
      ) : null}
    </>
  );
}

export function ProjectIconGlyph(props: { icon: ProjectIconOverride; className: string }) {
  return renderExplicitProjectIcon(props.icon, props.className);
}

export function ThreadGroupIcon(props: { icon: ThreadGroup["icon"]; className: string }) {
  return props.icon ? (
    <ProjectIconGlyph icon={props.icon} className={props.className} />
  ) : (
    <ListTreeIcon className={props.className} />
  );
}
