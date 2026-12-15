import { animate, spring } from 'motion'
import { defaultPaperMonth, monthForYear, constrainPaper, layoutPapers } from './board.mjs'

class PaperBoard extends HTMLElement {
  connectedCallback() {
    if (this.controller) return
    this.controller = new AbortController()
    const options = { signal: this.controller.signal }
    this.board = this.querySelector('.paper-board')
    this.yearInput = this.querySelector('select[name="year"]')
    this.input = this.querySelector('select[name="month"]')
    const months = Array.from(this.input.options, (option) => option.value).filter(Boolean)
    this.count = this.querySelector('[data-paper-count]')
    this.empty = this.querySelector('[data-paper-empty]')
    this.positions = new Map()
    this.yearInput.addEventListener('change', () => this.selectPeriod(this.yearInput.value), options)
    this.input.addEventListener('change', () => this.selectPeriod(this.input.value), options)
    this.board.addEventListener(
      'pointerdown',
      (event) => {
        const trigger = event.target.closest('.paper-fold-trigger')
        if (!trigger || event.button !== 0 || event.isPrimary === false) return
        const paper = trigger.closest('paper-fold')
        this.drag = {
          paper,
          trigger,
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          left: parseFloat(paper.style.left),
          top: parseFloat(paper.style.top),
          moved: false,
        }
        this.suppressClick = false
        trigger.setPointerCapture(event.pointerId)
      },
      options,
    )
    this.board.addEventListener(
      'pointermove',
      (event) => {
        const drag = this.drag
        if (!drag || event.pointerId !== drag.id) return
        const dx = event.clientX - drag.x,
          dy = event.clientY - drag.y
        if (!drag.moved && Math.hypot(dx, dy) < 6) return
        drag.moved = true
        drag.paper.classList.add('is-dragging')
        this.move(drag.paper, drag.left + dx, drag.top + dy)
      },
      options,
    )
    const endDrag = (event) => {
      if (!this.drag || event.pointerId !== this.drag.id) return
      this.suppressClick = this.drag.moved && event.type === 'pointerup'
      this.drag.paper.classList.remove('is-dragging')
      const trigger = this.drag.trigger
      this.drag = null
      if (trigger.hasPointerCapture(event.pointerId))
        trigger.releasePointerCapture(event.pointerId)
    }
    this.board.addEventListener('pointerup', endDrag, options)
    this.board.addEventListener('pointercancel', endDrag, options)
    this.board.addEventListener('lostpointercapture', endDrag, options)
    this.board.addEventListener(
      'click',
      (event) => {
        if (this.suppressClick && event.detail !== 0) {
          event.preventDefault()
          event.stopPropagation()
          this.suppressClick = false
        }
      },
      { ...options, capture: true },
    )
    this.board.addEventListener(
      'keydown',
      (event) => {
        if (!event.target.matches('.paper-fold-trigger')) return
        const direction = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[event.key]
        if (!direction) return
        event.preventDefault()
        const paper = event.target.closest('paper-fold'),
          step = event.shiftKey ? 30 : 10
        this.move(
          paper,
          parseFloat(paper.style.left) + direction[0] * step,
          parseFloat(paper.style.top) + direction[1] * step,
        )
      },
      options,
    )
    this.observer = new ResizeObserver(() => this.arrange())
    this.observer.observe(this.board)
    const paperId = new URL(window.location.href).searchParams.get('paper')
    const matchingTemplate = paperId && Array.from(this.querySelectorAll('template[data-month]'))
      .find((template) => Array.from(template.content.querySelectorAll('paper-fold')).some((paper) => paper.dataset.paperId === paperId))
    this.input.value = matchingTemplate?.dataset.month ?? defaultPaperMonth(months)
    this.selectPeriod(this.input.value)
    this.bindMode(options, months)
    if (matchingTemplate) {
      const paper = Array.from(this.board.querySelectorAll('paper-fold')).find((item) => item.dataset.paperId === paperId)
      const trigger = paper?.querySelector('.paper-fold-trigger')
      if (trigger && !trigger.hidden) trigger.click()
      else if (paper) paper.querySelector('details').open = true
    }
  }

  bindMode(options, months) {
    const track = this.querySelector('.paper-mode')
    const thumb = track.querySelector('.paper-thumb')
    const buttons = track.querySelectorAll('button')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let position = 1
    let motion, drag
    let dragged = false

    // The middle of the track stretches the pill. Spring overshoot compresses it.
    const draw = (x) => {
      position = x
      const stretch = reduced.matches ? 0 : 0.22 * Math.sin(Math.PI * x)
      thumb.style.transform = `translateX(${x * 100}%) scale(${1 + stretch}, ${1 - stretch * 0.35})`
    }
    const settle = (monthly, instant = false) => {
      const target = Number(monthly)
      motion?.stop()
      const start = position
      if (instant || reduced.matches || start === target) draw(target)
      else motion = animate((t) => draw(start + (target - start) * t), {
        easing: spring({ stiffness: 520, damping: 25 }),
      })
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === target)))
      this.yearInput.parentElement.hidden = monthly
      this.input.parentElement.hidden = !monthly
      const period = monthly
        ? monthForYear(months, this.yearInput.value, this.input.value)
        : this.input.value.slice(0, 4)
      if (period !== this.period) this.selectPeriod(period)
    }
    settle(true, true)
    track.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return
      dragged = false
      const rect = track.getBoundingClientRect()
      drag = { id: event.pointerId, x: event.clientX, center: rect.x + rect.width / 2, width: thumb.offsetWidth }
      event.target.setPointerCapture(event.pointerId)
    }, options)
    track.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId) return
      if (!dragged && Math.abs(event.clientX - drag.x) < 4) return
      if (!dragged) {
        motion?.stop()
        dragged = true
        track.dataset.dragging = ''
      }
      // Leave a little travel for the spring when released at either end.
      const x = 0.5 + (event.clientX - drag.center) / drag.width
      draw(Math.max(0.06, Math.min(0.94, x)))
    }, options)
    const end = (event) => {
      if (drag?.id !== event.pointerId) return
      drag = null
      delete track.dataset.dragging
      if (dragged) settle(event.type === 'pointerup' ? position >= 0.5 : !this.input.parentElement.hidden)
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      track.addEventListener(type, end, options)
    track.addEventListener('click', (event) => {
      if (dragged && event.detail) return
      const button = event.target.closest('button')
      if (button) settle(button.value === 'month', event.detail === 0)
    }, options)
    options.signal.addEventListener('abort', () => motion?.stop())
  }

  selectPeriod(period) {
    this.yearInput.value = period.slice(0, 4)
    if (period.length === 7) this.input.value = period
    this.period = period
    this.drag = null
    this.suppressClick = false
    const templates = Array.from(this.querySelectorAll('template[data-month]'))
    this.board.replaceChildren(...templates
      .filter((item) => period && item.dataset.month.startsWith(period))
      .map((item) => item.content.cloneNode(true)))
    this.count.textContent = `${this.board.children.length} 张纸`
    this.empty.hidden = this.board.children.length !== 0
    this.empty.textContent = '这里还没有留下记忆。'
    this.arrange()
  }

  arrange() {
    const papers = Array.from(this.board.querySelectorAll('paper-fold'))
    const width = this.board.clientWidth
    const { height, positions } = layoutPapers(papers.length, width)
    this.board.style.height = `${height}px`
    const saved = this.positions.get(this.period)
    papers.forEach((paper, index) => {
      const position = saved?.get(index)
      const point = position
        ? constrainPaper(position.x * width, position.y * height, width, height)
        : positions[index]
      paper.style.left = `${point.x}px`
      paper.style.top = `${point.y}px`
    })
    this.board.dataset.ready = ''
  }

  move(paper, x, y) {
    const width = this.board.clientWidth,
      height = this.board.clientHeight
    const position = constrainPaper(x, y, width, height)
    paper.style.left = `${position.x}px`
    paper.style.top = `${position.y}px`
    if (!this.positions.has(this.period))
      this.positions.set(this.period, new Map())
    this.positions
      .get(this.period)
      .set(Array.from(this.board.children).indexOf(paper), {
        x: position.x / width,
        y: position.y / height,
      })
  }

  disconnectedCallback() {
    this.controller?.abort()
    this.observer?.disconnect()
    this.controller = null
  }
}

if (!customElements.get('paper-board'))
  customElements.define('paper-board', PaperBoard)
