import { app, shell } from 'electron'
import { existsSync } from 'fs'
import { unlink } from 'fs/promises'
import { tmpdir } from 'os'
import { dirname, join, resolve, sep } from 'path'
import { onUiStateSet, readUiState } from './ui-state'
import { APP_USER_MODEL_ID, launcherExePath } from './autostart'

// Keeps a Start Menu shortcut pointing at this copy of the portable launcher, so
// Windows Search finds it. Rewritten on every start: the folder may have moved.
// No Settings UI — the key is honoured only if written to ui-state.json by hand.

const START_MENU_KEY = 'launcher.startMenuShortcut'

function shortcutPath(): string {
  return join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Blender Hub.lnk')
}

const samePath = (a: string, b: string): boolean => resolve(a).toLowerCase() === resolve(b).toLowerCase()

function readShortcut(path: string): Electron.ShortcutDetails | null {
  if (!existsSync(path)) return null
  try {
    return shell.readShortcutLink(path)
  } catch {
    return null
  }
}

async function apply(enabled: boolean): Promise<void> {
  const exe = launcherExePath()
  const link = shortcutPath()
  const current = readShortcut(link)

  if (!enabled) {
    // only remove a shortcut that is ours: this exe, or one that no longer exists
    if (current && (samePath(current.target, exe) || !existsSync(current.target))) {
      await unlink(link).catch(() => {})
    }
    return
  }

  // Explorer runs an exe opened straight from a zip out of a temp copy that
  // vanishes afterwards — a shortcut to it would be dead on arrival
  if (resolve(exe).toLowerCase().startsWith(resolve(tmpdir()).toLowerCase() + sep)) return

  const cwd = dirname(exe)
  if (
    current &&
    samePath(current.target, exe) &&
    current.cwd &&
    samePath(current.cwd, cwd) &&
    current.appUserModelId === APP_USER_MODEL_ID
  ) {
    return
  }
  shell.writeShortcutLink(link, 'create', {
    target: exe,
    cwd,
    icon: exe,
    iconIndex: 0,
    description: 'Blender Hub',
    // same AUMID as the running app, so a pinned shortcut and the window group together
    appUserModelId: APP_USER_MODEL_ID
  })
}

export function setupStartMenuShortcut(): void {
  // a dev run would point the shortcut at node_modules' bare electron.exe
  if (process.platform !== 'win32' || !app.isPackaged) return
  const run = (): void => {
    void readUiState()
      .then((state) => apply(state[START_MENU_KEY] !== 'off'))
      .catch(() => {})
  }
  run()
  onUiStateSet((key) => {
    if (key === START_MENU_KEY) run()
  })
}
