'use client'

/**
 * A notebook's screens with sample data, without signing in. Not reachable
 * in production. Nothing here calls a model or writes anywhere.
 *
 *   ?item=quiz|cards|lesson|guide|map|note   open that study tool
 *   ?source=1                                open the first source
 *   ?add=1                                   the Add sources dialog
 *   ?empty=1                                 a new notebook with nothing in it
 *   ?fold=1                                  both sides folded
 *   ?nolist=1                                without the notebook list
 */

import { Suspense, useState } from 'react'
import { notFound, useSearchParams } from 'next/navigation'
import DashboardLayout from '@/components/DashboardLayout'
import SourcesPanel from '@/components/notebooks/SourcesPanel'
import ChatPanel from '@/components/notebooks/ChatPanel'
import ToolsPanel from '@/components/notebooks/ToolsPanel'
import AddSources from '@/components/notebooks/AddSources'
import { NotebookList } from '@/components/notebooks/Workspace'

const ENABLED = process.env.NODE_ENV !== 'production'
const PROFILE = { id: 'preview', full_name: 'Sample Student', curriculum: 'IB', plan: 'premium', is_admin: true, subjects: ['Biology HL'] }
const now = new Date().toISOString()
const SOURCES = [
  { id: 's1', kind: 'pdf', name: 'Chapter 8 - Photosynthesis.pdf', enabled: true, created_at: now },
  { id: 's2', kind: 'image', name: 'Class notes 14 Nov.jpg', enabled: true, created_at: now },
  { id: 's3', kind: 'link', name: 'Limiting factors - BioNinja', url: 'https://ib.bioninja.com.au', enabled: false, created_at: now },
  { id: 's4', kind: 'video', name: 'Photosynthesis explained · Crash Course', url: 'https://www.youtube.com/watch?v=x', enabled: true, created_at: now },
]
const CITES = SOURCES.slice(0, 2).map((s, i) => ({ n: i + 1, id: s.id, name: s.name }))
const NOTEBOOK = {
  id: 'nb',
  title: 'Photosynthesis and limiting factors',
  emoji: '🌿',
  subject: 'Biology HL',
  overview: {
    summary:
      'Your sources cover how plants turn light into chemical energy. The **light-dependent reactions** in the thylakoid membranes split water, release oxygen and make ATP and NADPH [1]. The **Calvin cycle** in the stroma fixes CO2 with **RuBisCO** and uses that ATP and NADPH to make triose phosphate [1]. Your class notes add how the rate is measured by oxygen given off, and that **light intensity, CO2 concentration and temperature** limit it [2].',
    questions: ['What happens in the Calvin cycle?', 'Why is RuBisCO important?', 'How do limiting factors change the rate?'],
    sources: CITES,
  },
  chat: [
    { role: 'user', text: 'Why do plants look green?' },
    { role: 'assistant', text: 'Because **chlorophyll** absorbs red and blue light most strongly and reflects green [2].', cites: CITES },
  ],
}
const LIST = [
  { id: 'b2', title: 'Macbeth: themes and quotes', saved: true, updated_at: new Date(Date.now() - 864e5).toISOString(), notebook_sources: [{ count: 4 }] },
  { id: 'c3', title: 'Calculus: integration by parts', saved: true, updated_at: new Date(Date.now() - 3 * 864e5).toISOString(), notebook_sources: [{ count: 2 }] },
]
const ITEMS = [
  { id: 'i1', kind: 'quiz', title: 'Photosynthesis quiz', created_at: now, content: { sources: CITES, questions: [{ type: 'mcq', question: 'Where do the light-dependent reactions happen?', options: ['Stroma', 'Thylakoid membranes', 'Cytoplasm', 'Mitochondria'], answer: 'Thylakoid membranes', explanation: 'Light energy is absorbed by chlorophyll in the thylakoid membranes [1].', source: 1 }] } },
  { id: 'i2', kind: 'cards', title: 'Photosynthesis key facts', created_at: now, content: { sources: CITES, cards: [{ front: 'What does RuBisCO do?', back: 'Fixes CO2 onto RuBP in the Calvin cycle.', source: 1 }, { front: 'Products of photolysis?', back: 'Oxygen, protons and electrons.', source: 1 }] } },
  { id: 'i3', kind: 'lesson', title: 'From light to sugar', created_at: now, content: { sources: CITES, steps: [{ heading: 'Where it happens', body: 'Photosynthesis happens in the **chloroplasts**, in two stages.', check: { question: 'Where does the Calvin cycle take place?', options: ['Stroma', 'Thylakoid'], answer: 'Stroma', why: 'The light-independent reactions are in the stroma.' } }] } },
  { id: 'i4', kind: 'guide', title: 'Photosynthesis study guide', created_at: now, content: { sources: CITES, summary: ['Light-dependent reactions make ATP and NADPH [1].', 'The Calvin cycle fixes CO2 [1].'], terms: [{ term: 'Photolysis', definition: 'Splitting water using light energy.', source: 1 }], questions: [{ question: 'Explain how temperature limits photosynthesis.', answer: 'Enzymes such as RuBisCO slow at low temperatures and denature at high ones.', source: 2 }] } },
  { id: 'i5', kind: 'map', title: 'Photosynthesis map', created_at: now, content: { centre: 'Photosynthesis', branches: [{ label: 'Light-dependent', children: [{ label: 'Thylakoids' }, { label: 'Photolysis' }] }, { label: 'Calvin cycle', children: [{ label: 'RuBisCO' }, { label: 'Triose phosphate' }] }, { label: 'Limiting factors', children: [{ label: 'Light' }, { label: 'CO2' }, { label: 'Temperature' }] }] } },
  { id: 'i6', kind: 'note', title: 'Why do plants look green?', created_at: now, content: { text: 'Because **chlorophyll** absorbs red and blue light most strongly and reflects green [2].', sources: CITES } },
]

function Preview() {
  const params = useSearchParams()
  const empty = params.has('empty')
  const [notebook, setNotebook] = useState(empty ? { ...NOTEBOOK, overview: null, chat: [], title: 'Untitled notebook', emoji: null } : NOTEBOOK)
  const [sources, setSources] = useState(empty ? [] : SOURCES)
  const [items, setItems] = useState(empty ? [] : ITEMS)
  const [open, setOpen] = useState(() => ITEMS.find((i) => i.kind === params.get('item'))?.id || null)
  const [openSource, setOpenSource] = useState(params.has('source') ? 's1' : null)
  const [folded, setFolded] = useState({ sources: params.has('fold'), tools: params.has('fold') })
  const [adding, setAdding] = useState(params.has('add'))
  const post = async () => {
    throw new Error('Preview only: nothing is sent.')
  }
  const itemOpen = items.find((i) => i.id === open)
  const w = (k) => (folded[k] || (k === 'sources' && itemOpen) ? '56px' : k === 'tools' ? (itemOpen ? 'min(580px, 50%)' : '310px') : '280px')
  const on = sources.filter((s) => s.enabled).length

  return (
    <DashboardLayout profile={PROFILE}>
      <div className="flex h-[calc(100dvh-3.5rem)] flex-col gap-3 p-3 md:h-dvh md:p-4">
        <header className="flex min-h-[40px] items-center gap-2">
          <span className="btn btn-outline control-sm">Notebooks <span style={{ color: 'var(--text-faint)' }}>2</span></span>
          <span className="min-w-0 truncate px-2 text-[17px] font-semibold tracking-[-0.015em]">{empty ? 'New notebook' : notebook.title}</span>
          {!empty && <span className="text-[12px] font-medium" style={{ color: 'var(--brand)' }}>Saved</span>}
        </header>
        <div className="flex min-h-0 flex-1 gap-3">
          {!params.has('nolist') && (
            <aside className="hidden w-[232px] shrink-0 flex-col rounded-[16px] border lg:flex" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
              <NotebookList list={empty ? LIST : [{ id: 'nb', title: notebook.title, saved: true, updated_at: now, notebook_sources: [{ count: sources.length }] }, ...LIST]} currentId="nb" onOpen={() => {}} onNew={() => {}} onDelete={() => {}} />
            </aside>
          )}
          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[16px] border" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div className="hidden min-h-0 shrink-0 border-r lg:flex" style={{ width: w('sources'), borderColor: 'var(--border)' }}>
              <SourcesPanel supabase={null} sources={sources} folded={folded.sources || !!itemOpen} onFold={() => setFolded((f) => ({ ...f, sources: !f.sources }))} onAdd={() => setAdding(true)} onEnable={(ids, en) => setSources((l) => l.map((s) => (ids.includes(s.id) ? { ...s, enabled: en } : s)))} onRemove={() => {}} openId={openSource} onOpen={setOpenSource} />
            </div>
            <div className="flex min-h-0 min-w-0 flex-1">
              <ChatPanel notebook={notebook} setNotebook={setNotebook} sourceCount={on} hasSources={sources.length > 0} writing={false} post={post} onAdd={() => setAdding(true)} onCite={setOpenSource} onSaveNote={async () => null} onClear={async () => {}} />
            </div>
            <div className="hidden min-h-0 shrink-0 border-l lg:flex" style={{ width: w('tools'), borderColor: 'var(--border)' }}>
              <ToolsPanel items={items} ready={on > 0} folded={folded.tools} onFold={() => setFolded((f) => ({ ...f, tools: !f.tools }))} post={post} onMade={() => {}} open={itemOpen} onOpen={(i) => setOpen(i.id)} onClose={() => setOpen(null)} onDelete={(i) => setItems((l) => l.filter((x) => x.id !== i.id))} onUpdate={() => {}} onNewNote={() => {}} onCite={setOpenSource} onAddToDeck={async () => true} />
            </div>
          </div>
        </div>
      </div>
      {adding && <AddSources post={post} count={sources.length} onAdded={() => {}} onClose={() => setAdding(false)} />}
    </DashboardLayout>
  )
}

export default function NotebookPreview() {
  if (!ENABLED) notFound()
  return (
    <Suspense>
      <Preview />
    </Suspense>
  )
}
