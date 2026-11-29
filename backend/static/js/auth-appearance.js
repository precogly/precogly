// Match the React ThemeProvider's preference and keep it on this origin.
(() => {
  const storageKey = 'theme'
  const system = window.matchMedia('(prefers-color-scheme: dark)')
  const normalize = (value) => value === 'light' || value === 'dark' ? value : 'system'

  function readPreference() {
    try {
      return normalize(window.localStorage.getItem(storageKey))
    } catch {
      return 'system'
    }
  }

  let preference = readPreference()
  function applyAppearance() {
    const dark = preference === 'dark' || (preference === 'system' && system.matches)
    document.documentElement.classList.toggle('dark', dark)
  }

  applyAppearance()
  system.addEventListener('change', applyAppearance)

  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('auth-appearance')
    select.value = preference
    document.getElementById('auth-appearance-control').hidden = false

    select.addEventListener('change', () => {
      preference = normalize(select.value)
      applyAppearance()
      try {
        window.localStorage.setItem(storageKey, preference)
      } catch {
        // Appearance still applies to this page when storage is unavailable.
      }
    })

    window.addEventListener('storage', (event) => {
      if (event.key === storageKey || event.key === null) {
        preference = readPreference()
        select.value = preference
        applyAppearance()
      }
    })
  })
})()
