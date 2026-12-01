'use client'

import { useParams } from 'next/navigation'
import Workspace from '@/components/notebooks/Workspace'

/** One notebook, opened in the same workspace as the rest. */
export default function NotebookPage() {
  const { id } = useParams()
  return <Workspace initialId={id} />
}
