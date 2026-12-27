import './buffer.js'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BillCheck } from './BillCheck.js'
import { Welcome } from './Welcome.js'

const root = document.getElementById('root')
if (!root) throw new Error('The page has no root element')
createRoot(root).render(
  <StrictMode>
    <Welcome />
    <BillCheck />
  </StrictMode>,
)
