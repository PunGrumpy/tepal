# Tepal

A quieter interface for the [T3 Code](https://t3.codes) desktop app. Your threads, agents and settings stay as they are.

Tepal is unofficial. It is based on T3 Code's source code, and it is not affiliated with, endorsed by or maintained by T3 Tools, Inc.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/tepal-dark.webp">
  <img src=".github/readme/tepal-light.webp" alt="A thread in Tepal. The sidebar shows thread groups in trays, and one thread asks its question right in its row. A card beside the chat shows the branch and the changes.">
</picture>

[Watch T3 Code become Tepal](https://tepal-ui.vercel.app/#film), 20 seconds with sound.

## What is different

T3 Code is on the left and Tepal is on the right, with the same data.

**Thread groups come first.** Each group sits in its own tray, with one line per thread. You can read an agent's question and answer it from the sidebar.

| T3 Code                                                                                                                                                              | Tepal                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src=".github/readme/t3-sidebar.webp" width="256" alt="T3 Code's sidebar. Each thread takes two lines, and a question mark shows that one waits for an answer."> | <img src=".github/readme/tepal-sidebar.webp" width="336" alt="Tepal's sidebar. Each thread takes one line, and the waiting thread shows its question and two answers."> |

**Nothing cuts the page.** The title and the panel buttons float over the conversation instead of sitting in a bar. They hide only the text right behind them.

| T3 Code                                                                                                                  | Tepal                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| <img src=".github/readme/t3-thread.webp" alt="A thread in T3 Code, with the project and the title in a bar at the top."> | <img src=".github/readme/tepal-thread.webp" alt="The same thread in Tepal, with the title in a pill over the conversation."> |

Also different:

- **Usage fits on one page.** Cost, tokens, requests and cache hits by model sit above one table.
- **Environments are a map.** You see each machine, where it runs and how this device reaches it.
- **Every feature is still there.** Tepal restyles T3 Code and is not meant to remove anything. Fonts follow your T3 Code settings.

## Install

> [!WARNING]
> A custom frontend has full access to your T3 Code desktop app. It can read your conversations and projects, use your connected environments and run commands with your permissions. Read the source, and only install it if you trust it.

You need the Nightly version of [T3 Code](https://t3.codes/download). You don't need the source code: the installer downloads a build that GitHub made from it.

1. Download the installer and read it.

   ```sh
   curl -fsSLo tepal-update.sh https://github.com/PunGrumpy/tepal/releases/latest/download/update.sh
   less tepal-update.sh
   ```

2. Run it. It checks your T3 Code version and the download's checksum, then writes to `~/.local/share/tepal`.

   ```sh
   bash tepal-update.sh
   ```

3. In T3 Code, choose **View > Use Custom Frontend…**, paste the folder path the installer printed and choose **Trust and Use**. On Windows and Linux, tap Alt to show the menu. You do this once, because updates go into the same folder.

Or give this to your coding agent:

```text
Install Tepal by following the Install section of https://github.com/PunGrumpy/tepal. Read update.sh before you run it and tell me what it does. Then tell me which folder to choose in T3 Code.
```

## Update

Updating T3 Code does not update Tepal. Run the installer again, or let it check at login, every 6 hours and, on macOS, whenever T3 Code updates itself:

```sh
bash ~/.local/share/tepal/update.sh --schedule
```

`--unschedule` stops that. Tepal follows T3 Code Nightly: GitHub looks for a new one several times a day, and a Tepal release follows once it is tested and approved. A build that needs a newer T3 Code than yours waits until you update, and an older Tepal keeps working in a newer T3 Code. The app reloads by itself when a build changes.

## Go back

**View > Restore Bundled Frontend** brings T3 Code's own interface back, even if this one is stuck.

```sh
bash ~/.local/share/tepal/update.sh --rollback    # the build before this one
bash ~/.local/share/tepal/update.sh --uninstall   # remove Tepal and its schedule
```

## Platforms

| Platform | State                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| macOS    | Used every day.                                                                                                                       |
| Linux    | The installer is tested, the desktop app is not. It can't detect your T3 Code version, so set `TEPAL_APP_VERSION` to have it checked. |
| Windows  | Not tested. The installer needs Bash, and there is no schedule.                                                                       |

## Source

Almost all of Tepal lives in [`apps/web`](apps/web), and the installer is in [`tepal`](tepal). The other folders are T3 Code, and their docs describe T3 Code.

To run your own build you need [Vite+](https://viteplus.dev/guide/). Set `APP_VERSION` to the version **About T3 Code** shows, then pick the `apps/web/dist` folder in step 3.

```sh
git clone --filter=blob:none https://github.com/PunGrumpy/tepal.git
cd tepal
vp i
cd apps/web
APP_VERSION=0.1.19-nightly.YYYYMMDD.NNNN vp build
```

## Report a problem

Restore the bundled frontend first. If the problem is still there, it belongs to [T3 Code](https://github.com/pingdotgg/t3code/issues). If it is gone, it belongs to Tepal, so [report it here](https://github.com/PunGrumpy/tepal/issues/new?template=01-tepal.yml) and not to T3 Code.

## Credits

- [T3 Code](https://github.com/pingdotgg/t3code) by T3 Tools, Inc.
- [refurnish](https://github.com/maria-rcks/refurnish) by maria-rcks showed how to do this as a custom frontend.
- Icons are based on [Lucide](https://lucide.dev). The Agent icon was drawn for Tepal, after the agent faces [evilrabbit](https://x.com/evilrabbit_/status/2126035153118183931) showed.

## License

The source code is under the [MIT License](LICENSE). T3 Code's name and logo belong to T3 Tools, Inc. and are not covered by it. See the [trademark policy](TRADEMARK.md).
