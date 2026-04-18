import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom'
import { HomePage } from './pages/HomePage.jsx'
import { ReviewPage } from './pages/ReviewPage.jsx'

const router = createBrowserRouter([
  { path: '/', element: <HomePage /> },
  { path: '/home', element: <Navigate to="/" replace /> },
  { path: '/review', element: <ReviewPage /> },
])

export default function App() {
  return <RouterProvider router={router} />
}
