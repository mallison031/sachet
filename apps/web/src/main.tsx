import './buffer.js'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.js'
import { Fallback } from './Fallback.js'

// Triggers the Aurora Fill Slide (700ms ease-out) on button clicks.
document.addEventListener('click', (event) => {
  const target = event.target
  if (!(target instanceof Element)) return
  const button = target.closest('button')
  if (!button || button.disabled || button.classList.contains('packet')) return
  button.classList.remove('is-filling')
  void button.offsetWidth
  button.classList.add('is-filling')
  window.setTimeout(() => button.classList.remove('is-filling'), 720)
})

const root = document.getElementById('root')
if (!root) throw new Error('The page has no root element')
createRoot(root).render(
  <StrictMode>
    <Fallback>
      <App />
    </Fallback>
  </StrictMode>,
)
