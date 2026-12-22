import { clientEntry, css, on, ref, type Handle } from 'remix/component'

import { Arrow, Close } from './icons.tsx'
import { isDefaultPlaylist, readPlaylist, savePlaylist, SKI_FILMS, youtubeId, type Video } from './tv-playlist.ts'
import { ownCode, savePlaylistTo } from './tv-screen.ts'

const BIKE_FILMS: Video[] = [
  { id: 'CPd9T_cZj7U', title: 'Best Jumps · Casey Brown' },
  { id: '8Eh8XRvs1Kc', title: 'All Jump Trails POV' },
  { id: 'AccoQ7NqSF8', title: 'Doomsday Jump Line' },
  { id: 'hHgRi2iDS1w', title: 'Ultimate Frisbee POV' },
]

const style = css({
  maxWidth: '1040px', margin: 'clamp(20px, 5vh, 50px) auto',
  '& h1': { fontFamily: 'var(--font-serif)', fontSize: '36px', fontWeight: 400, lineHeight: 1.1 },
  '& p': { color: 'var(--ink-2)', fontSize: '15px' },
  '& .columns': { display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: '36px', margin: '26px 0 16px' },
  '& .queue': { gridColumn: 1, gridRow: 1 },
  '& h2, & summary, & .num': {
    fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.06em',
  },
  '& h2, & summary': { borderTop: '1px solid var(--rule-strong)', padding: '12px 0' },
  '& summary': { cursor: 'pointer' },
  '& ol': { margin: 0, padding: 0, listStyle: 'none' },
  '& li, & .pick, & footer': { display: 'flex', alignItems: 'center', gap: '8px' },
  '& li, & .pick': { borderBottom: '1px solid var(--rule)', padding: '3px 0' },
  '& .num': { color: 'var(--ink-2)', minWidth: '22px' },
  '& .title': { color: 'var(--ink)', textDecoration: 'none', fontSize: '16px', fontWeight: 500, flex: 1, overflowWrap: 'anywhere' },
  '& .title:hover': { textDecoration: 'underline' },
  '& .tools': { display: 'flex' },
  '& button': {
    color: 'var(--route)', background: 'none', border: 0, padding: '0 10px', minHeight: '40px',
    cursor: 'pointer', fontWeight: 600, borderRadius: 'var(--radius-s)',
  },
  '& button:hover': { background: 'var(--route-soft)' },
  '& button:disabled': { color: 'var(--ink-2)', opacity: 0.45, cursor: 'default', background: 'none' },
  '& .tools button': { display: 'grid', placeItems: 'center', width: '40px' },
  '& .remove:hover': { color: 'var(--down)', background: 'var(--down-soft)' },
  '& .defaults': { display: 'flex', justifyContent: 'space-between', marginTop: '6px' },
  '& .defaults button': { paddingInline: 0 },
  '& .save': { background: 'var(--route)', color: 'var(--route-ink)', padding: '0 20px', fontSize: '16px' },
  '& .save:hover:enabled': { background: 'var(--route)', opacity: 0.9 },
  '& input::placeholder': { color: 'var(--ink-2)' },
  '& form, & .choices': { marginBottom: '24px' },
  '& input': {
    background: 'var(--panel)', border: '1px solid var(--rule)', color: 'var(--ink)', font: 'inherit', fontSize: '16px',
    borderRadius: 'var(--radius-s)', width: '100%', padding: '9px', marginBottom: '8px',
  },
  '& form button': { background: 'var(--route-soft)', width: '100%', fontSize: '15px' },
  '& form button:hover': { outline: '1px solid var(--route)' },
  '& footer': {
    position: 'sticky', bottom: 0, justifyContent: 'flex-end', padding: '14px 0', gap: '20px',
    background: 'var(--paper)', borderTop: '1px solid var(--rule-strong)', flexWrap: 'wrap',
  },
  '& [role="alert"]': { color: 'var(--down)', marginRight: 'auto', fontWeight: 500 },
  '& .venue': { fontSize: '14px', marginTop: '16px' },
  '@media (max-width: 760px)': {
    '& .columns': { gridTemplateColumns: 'minmax(0, 1fr)', gap: '16px', marginTop: '18px' },
    '& .queue': { gridRow: 'auto' },
    '& h1': { fontSize: '30px' },
    '& .tools button': { width: '36px' },
    '& li': { gap: '4px', minHeight: '54px' },
    '& .title': { fontSize: '15px' },
    '& footer': { gap: '8px 20px' },
  },
})

export const TvEditor = clientEntry(import.meta.url, function TvEditor(handle: Handle<{
  tvHref: string; family: Video[]; code: string | null; playlist: Video[] | null; screenHref: string
}>) {
  let queue = SKI_FILMS
  let error = ''
  let form: HTMLFormElement
  let { family, tvHref, code, playlist, screenHref } = handle.props
  let owned: string | null = null
  let saving = false

  handle.queueTask(() => {
    queue = code ? playlist ?? SKI_FILMS : readPlaylist()
    owned = ownCode(code)
    handle.update()
  })

  function change(videos: Video[]) {
    queue = videos
    error = ''
    handle.update()
  }

  function move(index: number, by: number) {
    let next = [...queue]
    next.splice(index + by, 0, ...next.splice(index, 1))
    change(next)
  }

  function addLink() {
    let input = new FormData(form)
    let id = youtubeId(String(input.get('video')))
    if (!id) error = 'Enter a YouTube video link or an 11-character video ID.'
    else if (queue.some(video => video.id === id)) error = 'That video is already in the playlist.'
    else {
      let known = [...SKI_FILMS, ...family, ...BIKE_FILMS].find(video => video.id === id)
      let title = String(input.get('title')).trim() || known?.title || id
      form.reset()
      change([...queue, { id, title }])
      return
    }
    handle.update()
  }

  async function save() {
    if (saving) return
    let input = new FormData(form)
    if (input.get('video') || input.get('title')) {
      error = 'Add your video or clear the fields before saving.'
    } else {
      saving = true
      error = ''
      handle.update()
      try {
        if (!code) savePlaylist(queue)
        if (code && !owned) error = 'Only the browser that made this TV code can change it.'
      } catch {
        error = 'Could not save. Allow site storage in this browser and try again.'
      }
      if (!error && owned) {
        try {
          await savePlaylistTo(screenHref, owned, isDefaultPlaylist(queue) ? null : queue)
        } catch (caught) {
          error = `TV code ${owned} was not updated. ` + (caught instanceof Error ? caught.message : 'Try again.')
        }
      }
      saving = false
      if (!error) {
        location.assign(tvHref)
        return
      }
    }
    handle.update()
  }

  let link = (v: Video) => (
    <a class="title" href={'https://www.youtube.com/watch?v=' + v.id} target="_blank" rel="noreferrer">{v.title}</a>
  )
  let picks = (videos: Video[]) => (
    <div class="choices">
      {videos.map(v => {
        let selected = queue.some(item => item.id === v.id)
        return (
          <div class="pick" key={v.id}>
            {link(v)}
            <button disabled={selected} aria-label={'Add ' + v.title} mix={on('click', () => change([...queue, v]))}>
              {selected ? 'Added' : '+ Add'}
            </button>
          </div>
        )
      })}
    </div>
  )

  return () => {
    let available = SKI_FILMS.filter(v => !queue.some(item => item.id === v.id))
    return (
      <main mix={style}>
        <h1>TV playlist</h1>
        <p>Videos loop in order, muted. {owned ? 'Saving also updates TV code ' + owned + '.' : 'Your playlist stays in this browser until you save a TV layout.'}</p>
        <div class="columns">
          <aside>
            <h2>Add a YouTube video</h2>
            <form mix={[ref(node => { form = node }), on('submit', event => { event.preventDefault(); addLink() })]}>
              <input name="video" aria-label="YouTube link or video ID" placeholder="YouTube link or video ID" required />
              <input name="title" aria-label="Video title" placeholder="Title (optional)" maxLength={100} />
              <button type="submit">+ Add to playlist</button>
            </form>
            {family.length ? <section><h2>Family videos</h2>{picks(family)}</section> : null}
            {available.length ? <section><h2>Ski films</h2>{picks(available)}</section> : null}
            <details><summary>Summer rides</summary>{picks(BIKE_FILMS)}</details>
            <p class="venue">Setting up a public screen? Use <a data-rmx-document="" href={tvHref + (tvHref.includes('?') ? '&' : '?') + 'conditions'}>conditions only</a> for webcams and weather without YouTube.</p>
          </aside>
          <section class="queue">
            <h2>Play order · {queue.length}</h2>
            <ol>
              {queue.map((v, i) => (
                <li key={v.id}>
                  <span class="num">{String(i + 1).padStart(2, '0')}</span>
                  {link(v)}
                  <div class="tools">
                    <button aria-label={'Move up ' + v.title} disabled={i === 0} mix={on('click', () => move(i, -1))}><Arrow dir="up" size={15} /></button>
                    <button aria-label={'Move down ' + v.title} disabled={i === queue.length - 1} mix={on('click', () => move(i, 1))}><Arrow dir="down" size={15} /></button>
                    <button class="remove" aria-label={'Remove ' + v.title} mix={on('click', () => change(queue.filter(item => item.id !== v.id)))}><Close size={17} /></button>
                  </div>
                </li>
              ))}
            </ol>
            {queue.length ? null : <p>Add at least one video to save your playlist.</p>}
            <div class="defaults">
              <button class="reset" mix={on('click', () => change(SKI_FILMS))}>Restore the 10 ski films</button>
              <button disabled={!queue.length} mix={on('click', () => change([]))}>Clear playlist</button>
            </div>
          </section>
        </div>
        <footer>
          {error ? <span role="alert">{error}</span> : null}
          <a data-rmx-document="" href={tvHref}>Cancel</a>
          <button class="save" disabled={!queue.length || saving} mix={on('click', save)}>Save playlist</button>
        </footer>
      </main>
    )
  }
})
