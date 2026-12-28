// Embedded in the offline guide. The same links still work without dialog
// support, on modified clicks and when an entrant saves the original files.
export function filmPlayer() {
  const get = id => document.getElementById(id)
  const dialog = get('cinema')
  if (!dialog.showModal) return
  const movie = get('film'),
    play = get('toggle-film'),
    seek = get('scrub'),
    sound = get('volume'),
    full = get('expand'),
    close = get('exit-film'),
    save = get('save-film'),
    stage = get('theatre'),
    time = get('running-time'),
    error = get('film-error')
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
  let pending, opener
  function cancelStart() {
    clearTimeout(pending)
    movie.oncanplay = null
  }
  function update() {
    const duration = movie.duration || 92.5
    const label = clock(movie.currentTime) + ' / ' + clock(duration)
    if (time.textContent !== label) {
      time.textContent = label
      seek.setAttribute('aria-valuetext', label)
    }
    if (seek.max !== String(duration)) seek.max = String(duration)
    seek.value = String(movie.currentTime)
  }
  function state() {
    play.textContent = movie.ended ? '重播' : movie.paused ? '播放' : '暂停'
    sound.textContent = movie.muted ? '开声' : '静音'
    sound.setAttribute('aria-pressed', String(movie.muted))
  }
  function start() {
    movie.play().catch(() => state())
  }
  const toggle = () => {
    cancelStart()
    if (movie.paused) start()
    else movie.pause()
  }
  play.onclick = movie.onclick = toggle
  sound.onclick = () => {
    movie.muted = !movie.muted
  }
  seek.oninput = () => {
    movie.currentTime = Number(seek.value)
  }
  movie.ontimeupdate = movie.onloadedmetadata = update
  movie.onplay = movie.onpause = movie.onended = movie.onvolumechange = state
  movie.onerror = () => {
    if (dialog.open && movie.hasAttribute('src')) error.hidden = false
  }
  full.hidden = !document.fullscreenEnabled
  full.onclick = () => {
    const request = document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen()
    request.catch(() => {
      full.hidden = true
    })
  }
  document.addEventListener('fullscreenchange', () => {
    full.textContent = document.fullscreenElement ? '还原' : '全屏'
  })
  dialog.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      movie.currentTime = Math.max(
        0,
        Math.min(movie.duration || 92.5, movie.currentTime + (event.key === 'ArrowRight' ? 5 : -5))
      )
    } else if (event.code === 'Space' && event.target.tagName !== 'BUTTON') {
      event.preventDefault()
      toggle()
    }
  }
  close.onclick = () => dialog.close()
  dialog.onclose = () => {
    if (document.fullscreenElement === stage) document.exitFullscreen().catch(() => {})
    cancelStart()
    movie.pause()
    movie.removeAttribute('src')
    movie.load()
    document.body.classList.remove('watching')
    opener?.focus({ preventScroll: true })
  }
  for (const link of document.querySelectorAll('[data-film]')) {
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
      event.preventDefault()
      opener = link
      error.hidden = true
      save.href = link.getAttribute('href')
      document.body.classList.add('watching')
      dialog.showModal()
      movie.oncanplay = () => {
        movie.oncanplay = null
        // Let the decoder prime and the first picture reach the compositor
        // after the modal opens, before starting the 1x media clock.
        pending = setTimeout(() => {
          if (dialog.open && movie.paused) start()
        }, 125)
      }
      movie.src = save.href
      movie.load()
      update()
      state()
    }
  }
}
