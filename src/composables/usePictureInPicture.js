import { shallowRef, markRaw } from 'vue'

/**
 * Document Picture-in-Picture (Chrome/Edge 116+): jendela mengambang berisi UI Vue biasa
 * (di-Teleport ke body jendela PiP). Browser lain: `supported` false, fitur disembunyikan.
 */
export function usePictureInPicture() {
  const supported = typeof window !== 'undefined' && 'documentPictureInPicture' in window
  const pipWindow = shallowRef(null)

  async function open({ width = 340, height = 460 } = {}) {
    if (!supported) return false
    if (pipWindow.value) return true
    const win = await window.documentPictureInPicture.requestWindow({ width, height })
    copyStyles(win.document)
    win.document.title = 'Kongkow'
    win.document.body.className = 'm-0 h-screen overflow-hidden bg-ink font-sans text-white antialiased'
    win.addEventListener('pagehide', () => {
      if (pipWindow.value === win) pipWindow.value = null
    })
    pipWindow.value = markRaw(win)
    return true
  }

  function close() {
    const win = pipWindow.value
    pipWindow.value = null
    win?.close()
  }

  return { supported, pipWindow, open, close }
}

/** Salin semua stylesheet (Tailwind dsb.) ke dokumen PiP. */
function copyStyles(doc) {
  for (const sheet of document.styleSheets) {
    try {
      const style = doc.createElement('style')
      style.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n')
      doc.head.appendChild(style)
    } catch {
      if (!sheet.href) continue
      const link = doc.createElement('link')
      link.rel = 'stylesheet'
      link.href = sheet.href
      doc.head.appendChild(link)
    }
  }
}
