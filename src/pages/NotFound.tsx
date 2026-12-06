import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/card'

export function NotFound() {
  return (
    <Card className="grid place-items-center p-12 text-center">
      <p className="text-lg font-semibold">Page not found</p>
      <p className="mt-1 text-sm text-muted">The page you are looking for does not exist.</p>
      <Link to="/" className="mt-4 text-sm font-medium text-lavender hover:underline">
        Back to dashboard
      </Link>
    </Card>
  )
}
