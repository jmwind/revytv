import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { router } from '../app/router.ts'
import { readPlaylist, savePlaylist, SKI_FILMS, youtubeId } from '../app/ui/public/tv-playlist.ts'

describe('TV playlists', () => {
  it('ships ten distinct ski films', () => {
    assert.equal(SKI_FILMS.length, 10)
    assert.equal(new Set(SKI_FILMS.map(v => v.id)).size, 10)
    for (let video of SKI_FILMS) assert.equal(youtubeId(video.id), video.id)
  })

  it('accepts individual YouTube videos and ignores timestamps and playlist parameters', () => {
    let id = 'Ab_-0123456'
    for (let link of [
      id, 'youtu.be/' + id + '?si=a', 'https://www.youtube.com/watch?list=b&v=' + id + '&t=45',
      'https://m.youtube.com/shorts/' + id, 'youtube.com/live/' + id, 'www.youtube-nocookie.com/embed/' + id,
    ]) assert.equal(youtubeId(' ' + link + ' '), id)

    for (let link of [
      '', 'abc', 'x'.repeat(12), 'youtube.com/playlist?list=' + id, 'youtube.com.example/watch?v=' + id,
      'https://youtube.com@other.com/watch?v=' + id, 'ftp://youtu.be/' + id, 'https://youtu.be/1234567890!',
    ]) assert.equal(youtubeId(link), null)
  })

  it('restores order, falls back on damaged storage and clears overrides on reset', () => {
    let original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    let data = new Map<string, string>()
    let store = {
      getItem: (key: string) => data.get(key),
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
    try {
      assert.equal(readPlaylist(), SKI_FILMS)
      let custom = [{ id: 'Ab_-0123456', title: 'Our trip' }, SKI_FILMS[2]!]
      savePlaylist(custom)
      assert.deepEqual(readPlaylist(), custom)
      let key = [...data.keys()][0]!
      for (let value of ['{', '[]', '[null]', '[{"id":"?","title":"x"}]', JSON.stringify([...custom, ...custom])]) {
        data.set(key, value)
        assert.equal(readPlaylist(), SKI_FILMS)
      }
      savePlaylist(SKI_FILMS)
      assert.equal(data.size, 0)
      store.getItem = () => { throw new Error('Storage disabled') }
      assert.equal(readPlaylist(), SKI_FILMS)
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original)
      else Reflect.deleteProperty(globalThis, 'localStorage')
    }
  })

  it('only sends the family suggestions on an explicit shortcut and never caches the editor', async () => {
    for (let query of ['edit', 'lem', 'edit&LEM']) {
      let response = await router.fetch(new Request('http://localhost/tv?' + query))
      assert.equal(response.status, 200)
      assert.ok(response.headers.get('cache-control')?.includes('no-store'))
      let html = await response.text()
      assert.ok(html.includes('TV playlist'))
      assert.ok(!html.includes('youtube.com/iframe_api'))
      assert.equal(html.includes('Family videos'), query !== 'edit')
      assert.equal(html.includes('Fernie'), query !== 'edit')
    }
  })
})
