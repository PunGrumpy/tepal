import { T, useGT, plural, part } from "gt-react";
import { FlaskConicalOffIcon, Settings2Icon } from "lucide-react";

import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle } from "../ui/toggle-group";

/** Shown while test files are left out of a diff: one click brings them back. */
export function HiddenTestFilesToggle({ count, onShow }: { count: number; onShow: () => void }) {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <Toggle
          aria-label={gt`Hide test files`}
          variant="ghost"
          size="sm"
          pressed
          onPressedChange={onShow}
        />
      }
      label={gt`${plural(
        { count },
        {
          one: part`Show ${{ count }} hidden test file`,
          other: part`Show ${{ count }} hidden test files`,
        },
      )}`}
    >
      <FlaskConicalOffIcon className="size-3.5" />
    </SharedTooltipTrigger>
  );
}

/** How a diff is drawn and what it leaves out, for every diff toolbar. */
export function DiffOptionsMenu({
  ignoreWhitespace,
  onIgnoreWhitespaceChange,
  wordWrap,
  onWordWrapChange,
  testFileCount,
  hideTestFiles,
  onHideTestFilesChange,
}: {
  ignoreWhitespace: boolean;
  onIgnoreWhitespaceChange: (ignore: boolean) => void;
  wordWrap: boolean;
  onWordWrapChange: (wrap: boolean) => void;
  testFileCount: number;
  hideTestFiles: boolean;
  onHideTestFilesChange: (hide: boolean) => void;
}) {
  const gt = useGT();
  const splitView = useClientSettings((settings) => settings.diffLayout === "split");
  return (
    <DropdownMenu>
      <SharedTooltipTrigger
        render={
          <DropdownMenuTrigger
            render={<Button size="icon-sm" variant="ghost" />}
            aria-label={gt`Diff options`}
          />
        }
        label={
          <>
            <T>Diff options</T>
          </>
        }
      >
        <Settings2Icon className="size-3.5" />
      </SharedTooltipTrigger>
      {/* A choice can redraw the diff, and a comment being written there takes the focus back.
          Were the menu still open, the Escape meant for it would discard that comment. */}
      <DropdownMenuContent align="end">
        <DropdownMenuCheckboxItem
          closeOnClick
          checked={splitView}
          onCheckedChange={(checked) =>
            updateClientSettings({ diffLayout: checked ? "split" : "stacked" })
          }
        >
          <T>Split view</T>
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          closeOnClick
          checked={wordWrap}
          onCheckedChange={(checked) => onWordWrapChange(checked)}
        >
          <T>Wrap lines</T>
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          closeOnClick
          checked={ignoreWhitespace}
          onCheckedChange={(checked) => onIgnoreWhitespaceChange(checked)}
        >
          <T>Hide whitespace changes</T>
        </DropdownMenuCheckboxItem>
        {testFileCount > 0 ? (
          <DropdownMenuCheckboxItem
            closeOnClick
            checked={hideTestFiles}
            onCheckedChange={(checked) => onHideTestFilesChange(checked)}
          >
            <T>Hide test files</T>
          </DropdownMenuCheckboxItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
