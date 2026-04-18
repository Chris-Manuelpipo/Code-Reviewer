import { Link } from 'react-router-dom'
import './HomePage.css'

export function HomePage() {
  return (
    <main className="home-page">
      <h1 className="home-page__h1">Ai-Reviewer</h1>
      <p className="home-page__p">Interface de revue de code assistée par l’IA.</p>
      <p>
        <Link className="home-page__cta" to="/review">
          Ouvrir l’espace de revue
        </Link>
      </p>
    </main>
  )
}
