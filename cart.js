;(() => {
  const panel = document.querySelector('#cart')
  const get = selector => panel.querySelector(selector)
  const price = n => String(n * 5990).replace(/\B(?=(?:\d{3})+$)/g, ' ') + ' ₽'
  const summary = get('.subtotal strong')
  const next = get('.checkout')
  const reduce = get('[data-step="-1"]')
  const add = get('[data-step="1"]')
  const item = get('.item')
  const message = get('.receipt')
  let qty = 1
  let complete = false

  const countText = n => {
    const form = (n % 100 >= 11 && n % 100 <= 14) ? 'товаров'
      : n % 10 === 1 ? 'товар'
      : [2,3,4].includes(n%10) ? 'товара' : 'товаров'
    return n + ' ' + form
  }
  function draw() {
    const empty = qty === 0
    get('#cart-name').textContent = complete ? 'Готово' : 'Корзина'
    get('.count').textContent = complete ? 'Демо завершено' : empty ? 'Пока пусто' : countText(qty)
    get('output').value = qty
    reduce.disabled = qty <= 1
    add.disabled = qty >= 99
    item.hidden = complete || empty
    message.hidden = !item.hidden
    message.textContent = complete
      ? 'Это был пробный заказ. Деньги не списаны, доставка не оформлена.'
      : empty ? 'Вы убрали колонку из корзины.' : ''
    get('.disclaimer').hidden = complete || empty
    get('.subtotal').hidden = complete || empty
    summary.textContent = price(qty)
    next.querySelector('span').textContent = complete ? 'Вернуться на сайт' : empty ? 'Вернуть колонку' : 'Оформить заказ'
  }
  for (const b of document.querySelectorAll('.buy')) {
    b.addEventListener('click', () => {
      if (!qty || complete) qty = 1
      complete = false
      draw()
      panel.showModal()
      panel.scrollTop = 0
    })
  }
  for (const step of [reduce,add]) {
    step.addEventListener('click', () => {
      qty = Math.max(1, Math.min(99,qty+Number(step.dataset.step)))
      draw()
    })
  }
  get('.remove').addEventListener('click', () => {
    qty = 0
    draw()
    next.focus()
  })
  next.addEventListener('click', () => {
    if (complete) return panel.close()
    if (qty === 0) qty = 1
    else complete = true
    draw()
    panel.scrollTop = 0
  })
  get('.basket-close').addEventListener('click', () => panel.close())
  panel.addEventListener('click', e => {
    if (e.target === panel && e.clientX < panel.getBoundingClientRect().left) panel.close()
  })
})()
