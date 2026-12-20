const KEY = 'themeMode'

// Change 'dark' to 'light' to make light mode the default for new visitors
const DEFAULT_MODE = 'dark'

export function getMode() {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // storage not available, use the default
  }
  return DEFAULT_MODE
}

function apply(mode) {
  document.documentElement.classList.toggle('light', mode === 'light')
}

export function setMode(mode) {
  apply(mode)
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // storage not available, the choice just won't be remembered
  }
}

export function initMode() {
  apply(getMode())
}