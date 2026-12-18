// フィルム（動画を作るときの画面）の入口。.github/scripts/movie.mjs が、録画のデータ（window.__AGENTORG_FILM__ = { raw, moments }）と
// いっしょに開き、こまを 1 枚ずつ撮る。npm run build:film で一式の .github/scripts/film/ に出す（直接直さない）
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'

createRoot(document.getElementById('root')).render(<App film={window.__AGENTORG_FILM__} />)
