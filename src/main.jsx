import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Google Fonts (display=swap) only fetch a face the first time some text uses it: the big
// album title, the teletext, the stats each reflowed (and moved the camera framing that is
// measured from the DOM) on the first visit. Ask for every face up front instead.
if (document.fonts?.load) {
  ;['700 1em Antonio', '1em Anton', '400 1em Inter', '500 1em Inter', '600 1em Inter', '1em VT323'].forEach((f) =>
    document.fonts.load(f).catch(() => {}),
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
