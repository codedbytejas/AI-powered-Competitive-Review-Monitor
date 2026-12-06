import { useEffect, useState } from 'react'
import { CheckCircle2, Info, AlertTriangle } from 'lucide-react'

type ToastItem = { id: number; message: string; tone: 'info' | 'success' | 'error' }
type Listener = (items: ToastItem[]) => void

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<Listener>()

export function toast(message: string, tone: ToastItem['tone'] = 'info') {
  const item = { id: nextId++, message, tone }
  items = [...items, item]
  listeners.forEach((l) => l(items))
  setTimeout(() => {
    items = items.filter((i) => i.id !== item.id)
    listeners.forEach((l) => l(items))
  }, 4000)
}

export function Toaster() {
  const [list, setList] = useState<ToastItem[]>(items)
  useEffect(() => {
    listeners.add(setList)
    return () => {
      listeners.delete(setList)
    }
  }, [])

  const icon = {
    info: <Info size={16} className="text-blue" />,
    success: <CheckCircle2 size={16} className="text-pos" />,
    error: <AlertTriangle size={16} className="text-neg" />,
  }

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2"
      role="status"
    >
      {list.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-surface p-3.5 text-sm shadow-lg"
        >
          <span className="mt-0.5">{icon[t.tone]}</span>
          <span className="text-ink">{t.message}</span>
        </div>
      ))}
    </div>
  )
}
