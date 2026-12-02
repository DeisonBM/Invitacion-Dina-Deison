(() => {
  const intro = document.querySelector('#intro')
  const invitation = document.querySelector('#invitation')
  const envelopeVideo = document.querySelector('#envelope-video')
  const musicButton = document.querySelector('#music-toggle')
  const musicLabel = document.querySelector('#music-label')
  const backgroundMusic = document.querySelector('#background-music')
  const coverFrame = document.querySelector('#first-photo-frame')
  const flowerSource = document.querySelector('#corner-source')
  const flowerCanvases = Array.from(document.querySelectorAll('.corner-flower'))
  let hasOpened = false
  let isOpening = false
  let visualAssetsReady = Promise.resolve()
  let musicActive = false

  // ---------- Conexión con Google Sheets (Apps Script) ----------
  const API_URL = 'https://script.google.com/macros/s/AKfycbxzDRzV_tmn7DymKWorsMWKoXRcBRfoGyRgk3h-6Hvan4QXK94gAEXNvCxmwwpqDdOY/exec'
  const guestCode = new URLSearchParams(window.location.search).get('i')

  // Fotos de la galería que se usan mientras no subas ninguna desde el panel
  const DEFAULT_GALLERY = ['foto-10', 'foto-11', 'foto-12', 'foto-13', 'foto-14'].map((n) => `./imagenes/${n}.jpg`)

  const apiGet = async (params) => {
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => ctrl.abort(), 10000)
    try {
      const res = await fetch(`${API_URL}?${new URLSearchParams(params)}`, { signal: ctrl.signal })
      return await res.json()
    } finally {
      window.clearTimeout(timer)
    }
  }

  const apiPost = async (body) => {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    })
    return res.json()
  }

  // estado: 'ok' | 'sin-api' | 'red'
  const configReady = (async () => {
    if (!API_URL || API_URL.startsWith('PEGA')) return { fotos: {}, galeria: [], invitado: null, estado: 'sin-api' }
    try {
      const cfg = await apiGet({ action: 'config', i: guestCode || '' })
      return { fotos: cfg.fotos || {}, galeria: cfg.galeria || [], invitado: cfg.invitado || null, estado: 'ok' }
    } catch (err) {
      console.error('No se pudo conectar con Apps Script:', err)
      return { fotos: {}, galeria: [], invitado: null, estado: 'red' }
    }
  })()

  const preloadImage = (url) => new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = url
  })

  // Fotos de cada sección: fondo por variable CSS (--bg-<seccion>) o <img data-slot="<seccion>">
  const applyPhotos = async (fotos = {}) => {
    await Promise.all(Object.entries(fotos || {}).map(async ([slot, url]) => {
      if (!/^[a-z0-9-]{2,30}$/.test(slot) || !url) return
      if (!(await preloadImage(url))) return
      document.documentElement.style.setProperty(`--bg-${slot}`, `url("${url}")`)
      document.querySelectorAll(`img[data-slot="${slot}"]`).forEach((img) => { img.src = url })
    }))
  }

  // ---------- Confirmación de asistencia (botón + modal, una sola vez por invitado) ----------
  const setupRsvp = async () => {
    const $ = (s) => document.querySelector(s)
    const form = $('#rsvp-form')
    const modal = $('#rsvp-modal')
    if (!form || !modal) return
    const guestBox = $('#rsvp-guest')
    const actions = $('#rsvp-actions')
    const openBtn = $('#rsvp-open')
    const declineBtn = $('#rsvp-decline')
    const submitBtn = $('#rsvp-submit')
    const result = $('#rsvp-result')
    const diet = $('#rsvp-diet')
    const count = $('#seat-count')
    const plus = $('#seat-plus')
    const minus = $('#seat-minus')

    const { invitado: guest, estado } = await configReady
    if (!guest) {
      result.hidden = false
      if (estado === 'sin-api') {
        result.textContent = 'Falta conectar con Google Sheets: pega la URL de Apps Script en script.js (API_URL).'
      } else if (estado === 'red') {
        result.textContent = 'No pudimos conectar para cargar tu invitación. Revisa tu internet y recarga la página.'
      } else if (!guestCode) {
        result.textContent = 'Abre esta invitación desde tu enlace personal para confirmar tu asistencia.'
      } else {
        result.textContent = 'No encontramos tu invitación. Revisa que el enlace esté completo.'
      }
      return
    }

    $('#rsvp-name-label').textContent = guest.nombre
    $('#rsvp-seats-label').textContent = guest.cupos
    $('#rsvp-modal-seats').textContent = guest.cupos
    const seatsNote = guest.cupos <= 1
      ? 'Tu invitación es personal: incluye 1 lugar, reservado para ti.'
      : guest.cupos === 2
        ? 'Tu invitación incluye 2 lugares: uno para ti y otro para la persona que te acompañe.'
        : `Tu invitación incluye ${guest.cupos} lugares: uno para ti y los demás para tus acompañantes.`
    ;['#rsvp-seats-note', '#rsvp-modal-note'].forEach((sel) => {
      const el = $(sel)
      if (!el) return
      el.textContent = seatsNote
      el.hidden = !seatsNote
    })
    guestBox.hidden = false

    const closeModal = () => {
      modal.hidden = true
      document.body.style.overflow = ''
    }

    const showDone = (g) => {
      closeModal()
      actions.hidden = true
      result.hidden = false
      result.textContent = g.estado === 'Confirmado'
        ? `¡Gracias, ${g.nombre}! Confirmaste tu asistencia con ${g.asistentes} de ${g.cupos} cupo(s).${g.alergias ? `\nAlergias o condiciones: ${g.alergias}` : ''}\n\nTu respuesta ya quedó registrada y no se puede modificar. Si necesitas un cambio, escríbele a Dina o Deison.`
        : `Gracias por avisarnos, ${g.nombre}. Registramos que no podrás asistir. ¡Te vamos a extrañar!`
    }

    if (guest.estado && guest.estado !== 'Pendiente') {
      showDone(guest)
      return
    }

    actions.hidden = false
    let seats = guest.cupos
    $('#rsvp-seats-block').hidden = guest.cupos === 1

    const renderSeats = () => {
      count.textContent = seats
      minus.disabled = seats <= 1
      plus.disabled = seats >= guest.cupos
    }
    minus.addEventListener('click', () => { if (seats > 1) { seats -= 1; renderSeats() } })
    plus.addEventListener('click', () => { if (seats < guest.cupos) { seats += 1; renderSeats() } })

    openBtn.addEventListener('click', () => {
      renderSeats()
      modal.hidden = false
      document.body.style.overflow = 'hidden'
    })
    modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeModal))
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !modal.hidden) closeModal()
    })

    const setBusy = (busy) => {
      ;[openBtn, declineBtn, submitBtn].forEach((b) => { b.disabled = busy })
    }

    const send = async (asistira) => {
      setBusy(true)
      try {
        const res = await apiPost({
          action: 'rsvp',
          codigo: guestCode,
          asistira,
          asistentes: asistira ? seats : 0,
          alergias: diet.value.trim(),
        })
        if (res.invitado) showDone(res.invitado)
        else throw new Error(res.error || 'error')
      } catch (err) {
        console.error('No se pudo guardar la confirmación:', err)
        closeModal()
        result.hidden = false
        result.textContent = 'No pudimos guardar tu respuesta. Inténtalo de nuevo en un momento.'
        setBusy(false)
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      send(true)
    })
    declineBtn.addEventListener('click', () => {
      if (window.confirm('¿Confirmas que no podrás asistir?')) send(false)
    })
  }
  setupRsvp()

  // ---------- Música ----------
  const updateMusicControl = () => {
    musicButton?.setAttribute('aria-pressed', String(musicActive))
    musicButton?.setAttribute('aria-label', `${musicActive ? 'Pausar' : 'Reproducir'} música de fondo`)
    if (musicLabel) musicLabel.textContent = musicActive ? 'Pausar música' : 'Reproducir música'
  }

  const startAmbientMusic = () => {
    if (!backgroundMusic || musicActive) return
    try {
      const playback = backgroundMusic.play()
      musicActive = true
      updateMusicControl()
      playback?.catch(() => {
        musicActive = false
        updateMusicControl()
      })
    } catch {
      musicActive = false
      updateMusicControl()
    }
  }

  const pauseAmbientMusic = () => {
    backgroundMusic?.pause()
    musicActive = false
    updateMusicControl()
  }

  musicButton?.addEventListener('click', () => {
    if (musicActive) pauseAmbientMusic()
    else startAmbientMusic()
  })

  // ---------- Flores de las esquinas: se quita el fondo negro del video en un canvas ----------
  // Recuadro real de las flores dentro del video original (1494x1080).
  const FLOWER_CROP = { x: 18, y: 91, w: 1268, h: 970, videoW: 1494, videoH: 1080 }
  const FLOWER_W = 640
  const FLOWER_H = Math.round((FLOWER_W * FLOWER_CROP.h) / FLOWER_CROP.w)
  const KEY_LOW = 10
  const KEY_HIGH = 44
  let flowersStarted = false
  let flowersVisible = true
  let canKeyBlack = true
  let flowerWork = null
  let flowerWorkCtx = null
  let flowerCtxs = []

  const prepareFlowers = () => {
    if (!flowerSource || !flowerCanvases.length || flowerWork) return
    flowerWork = document.createElement('canvas')
    flowerWork.width = FLOWER_W
    flowerWork.height = FLOWER_H
    flowerWorkCtx = flowerWork.getContext('2d', { willReadFrequently: true })
    flowerCtxs = flowerCanvases.map((canvas) => {
      canvas.width = FLOWER_W
      canvas.height = FLOWER_H
      return canvas.getContext('2d')
    })
  }

  const renderFlowerFrame = () => {
    if (!flowerWorkCtx || flowerSource.readyState < 2 || !flowerSource.videoWidth) return
    const scaleX = flowerSource.videoWidth / FLOWER_CROP.videoW
    const scaleY = flowerSource.videoHeight / FLOWER_CROP.videoH
    flowerWorkCtx.drawImage(
      flowerSource,
      FLOWER_CROP.x * scaleX,
      FLOWER_CROP.y * scaleY,
      FLOWER_CROP.w * scaleX,
      FLOWER_CROP.h * scaleY,
      0,
      0,
      FLOWER_W,
      FLOWER_H,
    )
    if (canKeyBlack) {
      try {
        const frame = flowerWorkCtx.getImageData(0, 0, FLOWER_W, FLOWER_H)
        const px = frame.data
        for (let i = 0; i < px.length; i += 4) {
          const peak = Math.max(px[i], px[i + 1], px[i + 2])
          if (peak >= KEY_HIGH) continue
          if (peak <= KEY_LOW) {
            px[i + 3] = 0
            continue
          }
          const t = (peak - KEY_LOW) / (KEY_HIGH - KEY_LOW)
          px[i + 3] = Math.round(255 * t * t * (3 - 2 * t))
        }
        flowerWorkCtx.putImageData(frame, 0, 0)
      } catch {
        // Con file:// el navegador bloquea leer píxeles: se usa el modo de mezcla como respaldo.
        canKeyBlack = false
        coverFrame?.classList.add('is-blend-fallback')
      }
    }
    flowerCtxs.forEach((ctx) => {
      ctx.clearRect(0, 0, FLOWER_W, FLOWER_H)
      ctx.drawImage(flowerWork, 0, 0)
    })
  }

  const scheduleFlowerFrame = () => {
    if ('requestVideoFrameCallback' in flowerSource) flowerSource.requestVideoFrameCallback(flowerTick)
    else window.requestAnimationFrame(flowerTick)
  }

  const flowerTick = () => {
    if (flowersVisible && !document.hidden) renderFlowerFrame()
    scheduleFlowerFrame()
  }

  const startCornerFlowers = () => {
    if (!flowerSource || flowersStarted) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    flowersStarted = true
    prepareFlowers()
    flowerSource.muted = true
    flowerSource.loop = true
    flowerSource.currentTime = 0
    flowerSource.play().catch(() => { })
    renderFlowerFrame()
    scheduleFlowerFrame()
    if ('IntersectionObserver' in window && coverFrame) {
      new IntersectionObserver((entries) => {
        flowersVisible = entries[0]?.isIntersecting ?? true
        if (flowersVisible) flowerSource.play().catch(() => { })
        else flowerSource.pause()
      }, { threshold: 0.01 }).observe(coverFrame)
    }
  }

  // ---------- Apertura del sobre ----------
  const revealInvitation = async () => {
    if (hasOpened || isOpening) return
    isOpening = true
    await visualAssetsReady
    hasOpened = true
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    intro.setAttribute('inert', '')
    intro.classList.add('is-leaving')
    intro.setAttribute('aria-hidden', 'true')
    invitation.classList.remove('is-hidden')
    invitation.removeAttribute('aria-hidden')
    invitation.removeAttribute('inert')
    observeSections()
    observeFlowers()
    startPhotoReveal()
    window.setTimeout(() => {
      intro.hidden = true
      observeStoryPhoto()
    }, 1250)
  }

  const startEnvelope = () => {
    if (hasOpened || isOpening || !envelopeVideo || !envelopeVideo.paused) return
    intro.classList.add('is-playing')
    startAmbientMusic()
    envelopeVideo.currentTime = 0
    envelopeVideo.play().catch(() => {
      intro.classList.remove('is-playing')
      pauseAmbientMusic()
    })
  }

  const revealPhotoFrame = (frame, video) => {
    if (!frame || frame.dataset.revealStarted === 'true') return
    frame.dataset.revealStarted = 'true'
    frame.classList.add('is-revealing')
    const finishReveal = () => {
      frame.classList.remove('is-revealing')
      frame.classList.add('is-revealed')
    }
    if (!video) {
      finishReveal()
      return
    }
    video.currentTime = 0
    video.addEventListener('ended', finishReveal, { once: true })
    video.addEventListener('error', finishReveal, { once: true })
    video.play().catch(finishReveal)
  }

  const startPhotoReveal = () => {
    if (!coverFrame || coverFrame.dataset.revealStarted === 'true') return
    coverFrame.dataset.revealStarted = 'true'
    coverFrame.classList.add('is-revealing')
    startCornerFlowers()
    // La foto se revela por tiempo (3s, igual que la animación CSS),
    // porque las flores hacen loop infinito y nunca disparan "ended".
    window.setTimeout(() => {
      coverFrame.classList.remove('is-revealing')
      coverFrame.classList.add('is-revealed')
    }, 3000)
  }

  const observeStoryPhoto = () => {
    const frame = document.querySelector('#story-photo-frame')
    const video = document.querySelector('#story-photo-blend')
    if (!frame) return
    if (!('IntersectionObserver' in window)) {
      revealPhotoFrame(frame, video)
      return
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        revealPhotoFrame(frame, video)
        observer.unobserve(frame)
      })
    }, { threshold: 0.24 })
    observer.observe(frame)
  }

  intro?.addEventListener('click', startEnvelope)
  intro?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      startEnvelope()
    }
  })
  envelopeVideo?.addEventListener('ended', revealInvitation, { once: true })
  envelopeVideo?.addEventListener('error', revealInvitation, { once: true })

  const observeSections = () => {
    const sections = document.querySelectorAll('.reveal')
    if (!('IntersectionObserver' in window)) {
      sections.forEach((section) => section.classList.add('is-visible'))
      return
    }
    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('is-visible')
        currentObserver.unobserve(entry.target)
      })
    }, { threshold: 0.12 })
    sections.forEach((section) => observer.observe(section))
  }

  const observeFlowers = () => {
    const groups = new Map()
    document.querySelectorAll('.botanical').forEach((flower) => {
      const divider = flower.closest('.section-divider')
      const target = divider?.querySelector('.divider-paper') || divider || flower
      const group = groups.get(target) || []
      group.push(flower)
      groups.set(target, group)
    })
    const growFlower = (flower) => {
      if (flower.classList.contains('is-growing') || flower.classList.contains('is-grown')) return
      flower.classList.add('is-growing')
      flower.addEventListener('animationend', (event) => {
        if (event.animationName !== 'bloom') return
        flower.classList.remove('is-growing')
        flower.classList.add('is-grown')
      }, { once: true })
    }
    if (!('IntersectionObserver' in window)) {
      groups.forEach((flowers) => flowers.forEach((flower) => flower.classList.add('is-grown')))
      return
    }
    const observer = new IntersectionObserver((entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        groups.get(entry.target)?.forEach(growFlower)
        currentObserver.unobserve(entry.target)
      })
    }, { threshold: 0.01 })
    groups.forEach((flowers, target) => observer.observe(target))
  }

  // ---------- Galería "Recuerdos que nos acompañan": cualquier cantidad de fotos ----------
  const setupMomentsGallery = (urls) => {
    const gallery = document.querySelector('#moments-gallery')
    const dotsBox = document.querySelector('#moment-dots')
    if (!gallery || !dotsBox || !urls.length) return Promise.resolve()
    gallery.innerHTML = ''
    dotsBox.innerHTML = ''
    const total = urls.length
    const shade = 'linear-gradient(180deg, rgba(29, 37, 32, .05), rgba(28, 36, 31, .15))'
    let activeIndex = 0
    let pointerStartX = null

    const slides = urls.map((url, i) => {
      const slide = document.createElement('div')
      slide.className = `moment-slide${i === 0 ? ' is-active' : ''}`
      slide.setAttribute('aria-hidden', String(i !== 0))
      slide.dataset.src = url
      slide.innerHTML = `<div class="moment-photo-slot" role="img" aria-label="Momento de Dina y Deison: foto ${i + 1}"></div><div class="moment-shade"></div><p class="moment-caption">Dina &amp; Deison <span>${i + 1} / ${total}</span></p>`
      gallery.appendChild(slide)
      return slide
    })

    // Con muchas fotos se ocultan los puntos y queda el contador "n / total"
    const dots = total <= 10
      ? urls.map((_, i) => {
        const dot = document.createElement('button')
        dot.type = 'button'
        dot.setAttribute('aria-label', `Mostrar foto ${i + 1}`)
        dot.addEventListener('click', () => showMoment(i))
        dotsBox.appendChild(dot)
        return dot
      })
      : []
    dotsBox.hidden = dots.length === 0

    const ensureLoaded = (index) => {
      const slot = slides[index]?.querySelector('.moment-photo-slot')
      if (!slot || slot.dataset.loaded) return
      slot.dataset.loaded = '1'
      slot.style.backgroundImage = `${shade}, url("${slides[index].dataset.src}")`
    }

    const showMoment = (index) => {
      activeIndex = (index + total) % total
      ensureLoaded(activeIndex)
      ensureLoaded((activeIndex + 1) % total)
      ensureLoaded((activeIndex - 1 + total) % total)
      slides.forEach((slide, slideIndex) => {
        const active = slideIndex === activeIndex
        slide.classList.toggle('is-active', active)
        slide.setAttribute('aria-hidden', String(!active))
      })
      dots.forEach((dot, dotIndex) => {
        if (dotIndex === activeIndex) dot.setAttribute('aria-current', 'true')
        else dot.removeAttribute('aria-current')
      })
    }

    document.querySelector('#moment-prev')?.addEventListener('click', () => showMoment(activeIndex - 1))
    document.querySelector('#moment-next')?.addEventListener('click', () => showMoment(activeIndex + 1))
    gallery.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') showMoment(activeIndex - 1)
      if (event.key === 'ArrowRight') showMoment(activeIndex + 1)
    })
    gallery.addEventListener('pointerdown', (event) => { pointerStartX = event.clientX })
    gallery.addEventListener('pointerup', (event) => {
      if (pointerStartX === null) return
      const distance = event.clientX - pointerStartX
      pointerStartX = null
      if (distance < -48) showMoment(activeIndex + 1)
      if (distance > 48) showMoment(activeIndex - 1)
    })

    showMoment(0)
    return new Promise((resolve) => {
      const first = new Image()
      first.onload = resolve
      first.onerror = resolve
      first.src = urls[0]
      window.setTimeout(resolve, 8000)
    })
  }

  const waitForImage = (image) => {
    if (image.complete) return image.decode ? image.decode().catch(() => { }) : Promise.resolve()
    return new Promise((resolve) => {
      let timeout
      const done = () => {
        window.clearTimeout(timeout)
        resolve()
      }
      image.addEventListener('load', done, { once: true })
      image.addEventListener('error', done, { once: true })
      timeout = window.setTimeout(done, 8000)
    })
  }

  const waitForVideoFrame = (video) => {
    if (!video || video.readyState >= 2) return Promise.resolve()
    return new Promise((resolve) => {
      let timeout
      const done = () => {
        window.clearTimeout(timeout)
        resolve()
      }
      video.addEventListener('loadeddata', done, { once: true })
      video.addEventListener('error', done, { once: true })
      timeout = window.setTimeout(done, 8000)
      video.load()
    })
  }

  const photosApplied = configReady.then((cfg) => applyPhotos(cfg.fotos))
  const galleryReady = configReady.then((cfg) =>
    setupMomentsGallery(cfg.galeria && cfg.galeria.length ? cfg.galeria : DEFAULT_GALLERY))

  visualAssetsReady = Promise.race([
    Promise.all([
      ...Array.from(document.images).map(waitForImage),
      waitForVideoFrame(envelopeVideo),
      waitForVideoFrame(flowerSource),
      waitForVideoFrame(document.querySelector('#story-photo-blend')),
      photosApplied,
      galleryReady,
      document.fonts?.ready || Promise.resolve(),
    ]),
    new Promise((resolve) => window.setTimeout(resolve, 12000)),
  ])

  // Cuenta regresiva hasta la ceremonia: 23 de enero de 2027, 5:00 p. m. (hora local)
  const updateCountdown = () => {
    const target = new Date(2027, 0, 23, 17, 0, 0).getTime()
    const distance = Math.max(0, target - Date.now())
    const values = {
      days: Math.floor(distance / 86400000),
      hours: Math.floor((distance % 86400000) / 3600000),
      minutes: Math.floor((distance % 3600000) / 60000),
      seconds: Math.floor((distance % 60000) / 1000),
    }
    Object.entries(values).forEach(([id, value]) => {
      const element = document.getElementById(id)
      if (element) element.textContent = String(value).padStart(2, '0')
    })
  }
  updateCountdown()
  window.setInterval(updateCountdown, 1000)

  // ---------- Envío de canciones, deseos y fotos al backend ----------
  const post = async (body) => {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, codigo: guestCode || '' }),
    })
    return res.json()
  }

  const copyFallback = async (result, message) => {
    result.hidden = false
    try {
      await navigator.clipboard.writeText(message)
      result.textContent = `No pudimos enviarlo automáticamente.\n\n${message}\n\nLo copiamos al portapapeles: envíaselo a Dina o Deison.`
    } catch {
      result.textContent = `No pudimos enviarlo automáticamente.\n\nCopia este mensaje y envíaselo a Dina o Deison:\n${message}`
    }
  }

  const setupSendForm = (formId, resultId, build, okText, fallbackText) => {
    const form = document.getElementById(formId)
    const result = document.getElementById(resultId)
    if (!form || !result) return
    const button = form.querySelector('button[type="submit"]')
    const label = button.innerHTML
    form.addEventListener('submit', async (event) => {
      event.preventDefault()
      const data = Object.fromEntries(new FormData(form))
      const payload = build(data)
      button.disabled = true
      button.textContent = 'Enviando…'
      try {
        const res = await post(payload)
        if (!res || res.ok !== true) throw new Error((res && res.error) || 'respuesta inesperada')
        result.hidden = false
        result.textContent = okText(payload)
        form.reset()
      } catch (err) {
        console.error('No se pudo enviar:', err)
        await copyFallback(result, fallbackText(payload))
      }
      button.disabled = false
      button.innerHTML = label
    })
  }

  setupSendForm(
    'song-form',
    'song-result',
    (d) => ({ action: 'cancion', nombre: String(d.name || '').trim(), cancion: String(d.song || '').trim(), artista: String(d.artist || '').trim() }),
    (p) => `¡Gracias, ${p.nombre}! Anotamos “${p.cancion}” de ${p.artista} en nuestra lista.`,
    (p) => `Canción sugerida por ${p.nombre}: “${p.cancion}” de ${p.artista}.`,
  )

  setupSendForm(
    'wish-form',
    'wish-result',
    (d) => ({ action: 'deseo', nombre: String(d.name || '').trim(), mensaje: String(d.message || '').trim() }),
    (p) => `¡Gracias, ${p.nombre}! Guardamos tu deseo con muchísimo cariño. ♥`,
    (p) => `Un deseo de ${p.nombre} para Dina y Deison: ${p.mensaje}`,
  )

  // ---------- Álbum compartido: cámara y galería ----------
  const setupCamera = () => {
    const camBtn = document.getElementById('camera-btn')
    const galBtn = document.getElementById('gallery-btn')
    const camInput = document.getElementById('camera-input')
    const galInput = document.getElementById('gallery-input')
    const status = document.getElementById('camera-status')
    if (!camBtn || !camInput || !status) return

    const resize = (file, max = 1600) => new Promise((resolve, reject) => {
      const img = new Image()
      const url = URL.createObjectURL(file)
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * k)
        canvas.height = Math.round(img.height * k)
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        URL.revokeObjectURL(url)
        resolve(canvas.toDataURL('image/jpeg', 0.82).split(',')[1])
      }
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagen')) }
      img.src = url
    })

    // Un reintento automático si falla el primer envío
    const send = async (data) => {
      let res
      try { res = await post({ action: 'foto', data }) } catch { res = await post({ action: 'foto', data }) }
      if (!res || res.ok !== true) throw new Error((res && res.error) || 'respuesta inesperada')
    }

    const setBusy = (busy) => {
      camBtn.disabled = busy
      if (galBtn) galBtn.disabled = busy
    }

    const upload = async (files) => {
      if (!files.length) return
      setBusy(true)
      let ok = 0
      let fail = 0
      for (let i = 0; i < files.length; i++) {
        status.textContent = files.length > 1 ? `Subiendo foto ${i + 1} de ${files.length}…` : 'Subiendo tu foto…'
        try {
          await send(await resize(files[i]))
          ok++
        } catch (err) {
          console.error('No se pudo subir la foto:', err)
          fail++
        }
      }
      if (fail && !ok) status.textContent = 'No pudimos subir la foto. Revisa tu conexión e inténtalo de nuevo.'
      else if (fail) status.textContent = `Se subieron ${ok} foto(s) y ${fail} no se pudieron subir. Inténtalo de nuevo con esas.`
      else if (ok > 1) status.textContent = `¡Listo! Tus ${ok} fotos ya están en el álbum. 📸`
      else status.textContent = '¡Listo! Tu foto ya está en el álbum. Sube otra cuando quieras. 📸'
      setBusy(false)
    }

    camBtn.addEventListener('click', () => camInput.click())
    if (galBtn && galInput) galBtn.addEventListener('click', () => galInput.click())
    ;[camInput, galInput].forEach((input) => {
      if (!input) return
      input.addEventListener('change', () => {
        const files = Array.from(input.files || [])
        input.value = ''
        upload(files)
      })
    })
  }
  setupCamera()

  // ---------- Precarga de fotos (evita que se pinten por franjas) ----------
  const warmImage = (url) => {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    if (img.decode) img.decode().catch(() => { })
  }
    ;[1, 2, 3, 4, 5, 10, 11, 12, 13, 14].forEach((n) => warmImage(`./imagenes/foto-${n}.jpg`))
  const galleryBox = document.querySelector('#moments-gallery')
  if (galleryBox) {
    const warmed = new Set()
    const warmGallery = () => galleryBox.querySelectorAll('.moment-slide[data-src]').forEach((slide) => {
      if (warmed.has(slide.dataset.src)) return
      warmed.add(slide.dataset.src)
      warmImage(slide.dataset.src)
    })
    new MutationObserver(warmGallery).observe(galleryBox, { childList: true })
    warmGallery()
  }

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const target = document.querySelector(link.getAttribute('href'))
      if (!target) return
      event.preventDefault()
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  })
})()
