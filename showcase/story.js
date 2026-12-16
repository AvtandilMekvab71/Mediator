// Timing follows the supplied narration and its measured sentence pauses, in seconds.
export const captions = [
  [2.24, 8.4, 'Buying from someone online often starts with a message—and a question: can I trust this person?'],
  [8.82, 15.1, 'Mediator helps structure that exchange by holding the buyer’s payment in escrow until the deal reaches a clear outcome.'],
  [15.6, 21.0, 'The buyer enters an amount, describes the agreement, and sets delivery and confirmation deadlines.'],
  [21.26, 24.4, 'Creating the deal locks the payment in the smart contract.'],
  [24.68, 28.7, 'Here, one test ETH moves from the buyer’s balance into escrow.'],
  [29.02, 31.8, 'The seller delivers and marks the deal as delivered.'],
  [32.02, 36.05, 'Once the buyer confirms receipt, the contract releases payment to the seller.'],
  [36.32, 40.8, 'The timeline, status badge, and account balances make each step visible.'],
  [41.14, 43.0, 'What if the buyer stays silent?'],
  [43.24, 48.45, 'After the confirmation deadline, anyone can trigger payment release, provided no dispute was opened.'],
  [48.72, 53.4, 'Our local demo’s time controls let us demonstrate that deadline without waiting days.'],
  [53.62, 57.1, 'If something goes wrong, the buyer can dispute before the deadline.'],
  [57.38, 62.55, 'Funds stay locked while the designated arbiter decides whether to pay the seller or refund the buyer.'],
  [62.8, 67.55, 'This prototype runs entirely on a local blockchain with worthless test ETH.'],
  [67.78, 69.95, 'No wallet or real funds are involved.'],
  [70.28, 73.8, 'Future milestones include Sepolia testing and wallet connection.'],
  [74.08, 78.9, 'Mediator: a clearer path from agreement to payment.'],
]

export const scenes = [
  { start: 0, end: 8.82, name: 'THE TRUST QUESTION' },
  { start: 8.82, end: 15.6, name: 'MEET MEDIATOR' },
  { start: 15.6, end: 24.68, name: 'CREATE & FUND' },
  { start: 24.68, end: 29.02, name: 'PAYMENT IN ESCROW' },
  { start: 29.02, end: 32.02, name: 'SELLER DELIVERY' },
  { start: 32.02, end: 41.14, name: 'BUYER CONFIRMATION' },
  { start: 41.14, end: 48.72, name: 'DEADLINE RELEASE' },
  { start: 48.72, end: 53.62, name: 'DEMO TIME CONTROLS' },
  { start: 53.62, end: 57.38, name: 'OPEN A DISPUTE' },
  { start: 57.38, end: 62.8, name: 'ARBITER RESOLUTION' },
  { start: 62.8, end: 70.28, name: 'LOCAL BY DESIGN' },
  { start: 70.28, end: 74.08, name: 'WHAT COMES NEXT' },
  { start: 74.08, end: 82.16, name: 'MEDIATOR' },
]

const C = { bg: '#090a0f', card: '#12141d', surface: '#1a1d2b', text: '#f4f1fb', muted: '#a4a4b9', accent: '#b383ff', emerald: '#6fdbb2', amber: '#edc071', rose: '#f69eae', line: 'rgba(255,255,255,.10)' }
const sans = '"Segoe UI", Arial, sans-serif'
const mono = 'Consolas, monospace'
const clamp = value => Math.max(0, Math.min(1, value))
const ease = value => { const t = clamp(value); return 1 - (1 - t) ** 3 }

export function makePainter(canvas, assets, snapshots) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const WIDTH = 1920, HEIGHT = 1080
  function rect(x, y, width, height, fill = C.card, radius = 24, stroke = C.line) {
    ctx.beginPath(); ctx.roundRect(x, y, width, height, radius)
    ctx.fillStyle = fill; ctx.fill()
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke() }
  }
  function text(value, x, y, size = 28, color = C.text, weight = 400, family = sans) {
    ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${family}`; ctx.textBaseline = 'alphabetic'; ctx.fillText(value, x, y)
  }
  function words(value, x, y, width, size = 28, color = C.muted, lineHeight = size * 1.5, weight = 400) {
    ctx.font = `${weight} ${size}px ${sans}`
    const lines = []; let line = ''
    for (const word of value.split(' ')) { const candidate = line ? `${line} ${word}` : word; if (ctx.measureText(candidate).width > width && line) { lines.push(line); line = word } else line = candidate }
    if (line) lines.push(line)
    lines.forEach((item, index) => text(item, x, y + index * lineHeight, size, color, weight))
    return lines.length
  }
  function pill(label, x, y, color = C.muted, fill = C.surface, size = 18) {
    ctx.font = `500 ${size}px ${mono}`; const width = ctx.measureText(label).width + 36
    rect(x, y, width, 40, fill, 20); text(label, x + 18, y + 27, size, color, 500, mono)
    return width
  }
  function logo(x, y, width, opacity = 1) {
    ctx.save(); ctx.globalAlpha *= opacity; ctx.globalCompositeOperation = 'screen'; ctx.drawImage(assets.logo, x, y, width, width); ctx.restore()
  }
  function heading(first, second, note, color = C.accent, size = 76) {
    text(first, 112, 295, size, C.text, 650)
    text(second, 112, 295 + size * 1.15, size, color, 650)
    if (note) words(note, 116, 295 + size * 1.15 + 74, 700, 28, C.muted, 42)
  }
  function arrow(x, y, width = 90, color = C.accent) {
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + width, y); ctx.lineTo(x + width - 12, y - 10); ctx.moveTo(x + width, y); ctx.lineTo(x + width - 12, y + 10); ctx.stroke()
  }
  function check(x, y, radius = 21, color = C.emerald) {
    rect(x - radius, y - radius, radius * 2, radius * 2, `${color}16`, radius, `${color}50`)
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 8, y); ctx.lineTo(x - 1, y + 6); ctx.lineTo(x + 10, y - 7); ctx.stroke()
  }
  function screenshot(name, label, time, maxHeight = 700, y = 180) {
    const image = assets[name]
    const scale = Math.min(700 / image.width, maxHeight / image.height) * (1 + Math.min(time, 12) * .0012)
    const width = image.width * scale, height = image.height * scale, x = 1395 - width / 2
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 45; ctx.shadowOffsetY = 22; ctx.drawImage(image, x, y, width, height); ctx.restore()
    text(label, x, y - 26, 17, C.muted, 500, mono)
    return { x, y, width, height }
  }
  function screenshotWindow(name, label, y, height, pan = 0, width = 780, x = 994) {
    const image = assets[name]
    rect(x, y, width, height, C.card)
    text(label, x + 24, y + 35, 17, C.muted, 500, mono)
    ctx.save(); ctx.beginPath(); ctx.roundRect(x + 2, y + 55, width - 4, height - 57, 20); ctx.clip()
    const scale = width / image.width
    const available = Math.max(0, image.height * scale - (height - 55))
    ctx.drawImage(image, x, y + 55 - available * clamp(pan), width, image.height * scale)
    ctx.restore()
  }
  function balanceRow(label, amount, y, active = false) {
    rect(112, y, 695, 80, active ? '#132420' : C.card, 20, active ? '#6fdbb250' : C.line)
    text(label, 140, y + 47, 24, C.muted)
    text(`${amount.toFixed(4)} ETH`, 388, y + 49, 28, active ? C.emerald : C.text, 500, mono)
  }
  function cursor(x, y, press) {
    ctx.save(); ctx.translate(x, y)
    if (press > 0 && press < 1) { ctx.globalAlpha = 1 - press; ctx.strokeStyle = C.accent; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 16 + press * 46, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1 }
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 29); ctx.lineTo(8, 22); ctx.lineTo(15, 36); ctx.lineTo(23, 32); ctx.lineTo(16, 19); ctx.lineTo(28, 17); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#090a0f'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore()
  }
  function chat(value, x, y, width, active = false) {
    rect(x, y, width, 76, active ? '#211833' : C.card, 24, active ? '#b383ff45' : C.line)
    text(value, x + 28, y + 47, 26, active ? '#d7beff' : C.muted)
  }
  function subtitle(time) {
    const entry = captions.find(([start, end]) => time >= start && time <= end)
    if (!entry) return
    ctx.font = `500 31px ${sans}`
    const maxWidth = 1510, lines = []; let line = ''
    for (const word of entry[2].split(' ')) { const candidate = line ? `${line} ${word}` : word; if (ctx.measureText(candidate).width > maxWidth && line) { lines.push(line); line = word } else line = candidate }
    if (line) lines.push(line)
    const h = lines.length * 44 + 24, y = 1035 - h
    const longest = Math.max(...lines.map(value => ctx.measureText(value).width))
    rect((WIDTH - longest) / 2 - 28, y, longest + 56, h, 'rgba(5,6,10,.93)', 18, 'rgba(255,255,255,.06)')
    lines.forEach((value, i) => { const width = ctx.measureText(value).width; text(value, (WIDTH - width) / 2, y + 43 + i * 44, 31, '#f8f7fd', 500) })
  }

  function draw(time) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, WIDTH, HEIGHT)
    const glow = ctx.createRadialGradient(1350 + Math.sin(time / 10) * 70, 360, 0, 1350, 360, 1000)
    glow.addColorStop(0, '#251436'); glow.addColorStop(.55, '#100e1b'); glow.addColorStop(1, C.bg)
    ctx.fillStyle = glow; ctx.fillRect(0, 0, WIDTH, HEIGHT)
    ctx.strokeStyle = 'rgba(255,255,255,.018)'; ctx.lineWidth = 1
    for (let x = 0; x < WIDTH; x += 80) { ctx.beginPath(); ctx.moveTo(x, 130); ctx.lineTo(x, 935); ctx.stroke() }
    for (let y = 130; y < 935; y += 80) { ctx.beginPath(); ctx.moveTo(80, y); ctx.lineTo(1840, y); ctx.stroke() }
    logo(87, 27, 82)
    text('Mediator', 183, 77, 31, C.text, 650)
    text('A SAFER WAY TO DEAL', 185, 102, 12, C.muted, 500, mono)
    pill('LOCAL DEMO / TEST ETH', 1514, 50, C.muted, '#12141d', 16)
    ctx.fillStyle = C.line; ctx.fillRect(112, 131, 1696, 1)
    const index = Math.max(0, scenes.findIndex(scene => time >= scene.start && time < scene.end))
    const scene = scenes[index], local = time - scene.start, duration = scene.end - scene.start
    text(`${String(index + 1).padStart(2, '0')} / ${scene.name}`, 112, 183, 17, C.muted, 500, mono)
    ctx.save()
    ctx.globalAlpha = ease(local / .42) * ease((duration - local) / .32)
    ctx.translate(0, 20 * (1 - ease(local / .65)))
    if (index === 0) {
      heading('Can I trust', 'this person?', 'Every online deal starts with a little uncertainty.', C.accent, 86)
      logo(1000, 126 + Math.sin(time * .6) * 7, 820)
      if (local > 2.6) { ctx.save(); ctx.globalAlpha *= ease((local - 2.6) / .5); chat('Is it still available?', 112, 565, 420); ctx.restore() }
      if (local > 5.5) { ctx.save(); ctx.globalAlpha *= ease((local - 5.5) / .5); chat('How do we make this safe?', 218, 665, 520, true); ctx.restore() }
    } else if (index === 1) {
      heading('Confidence,', 'held in escrow.', 'An agreement with a clear path from locked funds to a final outcome.')
      screenshotWindow('overview', 'THE WORKING MEDIATOR DEMO', 220, 610, .055 + local * .001, 825, 970)
      ;['BUYER', 'ESCROW', 'SELLER'].forEach((label, i) => { const x = 112 + i * 240; pill(label, x, 650, i === 1 ? C.accent : C.muted); if (i < 2) arrow(x + 135, 670, 65) })
      words('Payment stays in the contract until the deal’s rules allow settlement.', 116, 764, 680, 25)
    } else if (index === 2) {
      heading('Agree on', 'the details.', 'One agreement. Two deadlines. A payment locked when the deal is created.')
      const bulletY = 570
      ;[['01', 'Amount', '1 test ETH'], ['02', 'Agreement', 'Handmade ceramic coffee set'], ['03', 'Deadlines', 'Delivery: 1 hour / confirm: 2 days']].forEach(([number, title, detail], i) => {
        const visible = ease((local - i * .7) / .6); ctx.save(); ctx.globalAlpha *= visible
        text(number, 116, bulletY + i * 97, 21, C.accent, 500, mono); text(title, 174, bulletY + i * 97, 26, C.text, 550); text(detail, 174, bulletY + 34 + i * 97, 23, C.muted); ctx.restore()
      })
      screenshotWindow('create', 'BUYER / CREATE & FUND', 205, 665, clamp((local - .5) / 5.9), 610, 1090)
      if (local > 6.2) cursor(1550, 750, ((local - 6.2) % 2) / 2)
    } else if (index === 3) {
      heading('1 test ETH.', 'Safely locked.', 'The buyer’s payment is now held by the contract.')
      const progress = ease((local - .4) / 1.5)
      const initial = Number(snapshots.initial.balances[1]), funded = Number(snapshots.funded.balances[1])
      balanceRow('Buyer', initial + (funded - initial) * progress, 550, progress > .3)
      balanceRow('In escrow', progress, 650, progress > .3)
      text('Balances include simulated transaction gas.', 120, 790, 19, C.muted)
      screenshot('funded', 'FUNDED / PAYMENT HELD', local)
    } else if (index === 4) {
      heading('The seller', 'takes the next step.', 'Deliver the order, then mark it as delivered.', C.accent, 68)
      pill('SELLER #2', 116, 580, C.accent)
      words('Delivery must be marked before the delivery deadline.', 116, 674, 650, 28)
      const box = screenshot(local < 1.8 ? 'seller' : 'delivered', local < 1.8 ? 'SELLER / MARK AS DELIVERED' : 'DELIVERED / BUYER CAN REVIEW', local)
      if (local < 1.8) cursor(box.x + box.width * .78, box.y + box.height * .83, clamp((local - .8) / .8))
    } else if (index === 5) {
      heading('A confirmation.', 'A completed deal.', 'The buyer confirms receipt. The seller receives the payment.', C.emerald, 72)
      const done = local > 3.4
      screenshot(done ? 'completed' : 'delivered', done ? 'COMPLETED / PAYMENT RELEASED' : 'BUYER / CONFIRM RECEIPT', local)
      if (done) {
        check(138, 570); text('Receipt confirmed', 179, 580, 27, C.text, 500)
        check(138, 650); text('Full payment released', 179, 660, 27, C.text, 500)
        const initial = Number(snapshots.initial.balances[2]), completed = Number(snapshots.completed.balances[2])
        balanceRow('Seller', initial + (completed - initial) * ease((local - 3.4) / 1.4), 725, true)
      } else {
        pill('BUYER #1', 116, 585, C.accent)
        words('Review the delivery, then confirm receipt to release the full amount.', 116, 685, 660, 28)
      }
    } else if (index === 6) {
      heading('Silence doesn’t', 'stop settlement.', 'A delivered, undisputed deal can be released after its confirmation deadline.', C.accent, 72)
      const expired = local > 3.3
      screenshot(expired ? 'release' : 'silent', expired ? 'STRANGER / PUBLIC RELEASE AVAILABLE' : 'DELIVERED / WAITING FOR BUYER', local)
      pill(expired ? 'CONFIRMATION WINDOW ENDED' : 'BUYER HAS NOT RESPONDED', 116, 592, expired ? C.amber : C.muted)
      words('A transaction must trigger the payout. Passing time alone never sends funds.', 116, 713, 670, 28)
    } else if (index === 7) {
      heading('Days pass.', 'In one click.', 'Local time travel makes deadline paths easy to demonstrate.')
      screenshot(local > 3.5 ? 'released' : 'release', local > 3.5 ? 'COMPLETED / SELLER PAID' : 'STRANGER #3 / RELEASE PAYMENT', local, 615, 245)
      text('LOCAL DEMO TOOL', 116, 580, 19, C.muted, 500, mono)
      ;['+1 hour', '+1 day', '+3 days'].forEach((label, i) => {
        const x = 112 + i * 218, active = i === 2 && local > 1
        rect(x, 625, 198, 76, active ? '#422568' : C.surface, 22, active ? '#b383ff90' : C.line)
        text(label, x + 30, 674, 26, active ? '#f3e7ff' : C.muted, 500, mono)
      })
      cursor(685, 672, clamp((local - 1) / .9))
      text('Increase chain time + mine a block', 116, 774, 24, C.muted)
    } else if (index === 8) {
      heading('A problem?', 'Pause the payment.', 'The buyer can dispute a delivered deal before the confirmation deadline.', C.rose, 72)
      screenshot(local > 2.2 ? 'arbiter' : 'dispute-buyer', local > 2.2 ? 'DISPUTED / FUNDS REMAIN LOCKED' : 'BUYER / OPEN DISPUTE', local)
      pill('BEFORE THE CONFIRMATION DEADLINE', 116, 595, C.rose)
      words('Opening a dispute blocks the normal deadline-release path.', 116, 710, 670, 28)
    } else if (index === 9) {
      heading('One dispute.', 'A clear decision.', 'The designated arbiter chooses the full payout or the full refund.', C.rose, 72)
      const refunded = local > 4.0
      screenshot(refunded ? 'refunded' : 'arbiter', refunded ? 'REFUNDED / BUYER REPAID' : 'ARBITER #0 / RESOLVE DISPUTE', local)
      rect(112, 570, 318, 112, C.card); text('Pay seller', 145, 637, 30, C.emerald, 550)
      rect(454, 570, 350, 112, refunded ? '#20242f' : C.card, 24, refunded ? '#b5bfce70' : C.line); text('Refund buyer', 486, 637, 30, '#bdc5d4', 550)
      text('Until the decision, the funds stay locked.', 116, 761, 25, C.muted)
    } else if (index === 10) {
      heading('A real workflow.', 'Only test funds.', 'This prototype runs entirely on a local Hardhat blockchain.', C.accent, 74)
      logo(1090, 190, 650)
      pill('CHAIN ID 31337', 116, 580, C.accent)
      ;['Built-in demo accounts', 'No wallet connection', 'No real money or private keys'].forEach((line, i) => { check(135, 680 + i * 64, 16); text(line, 176, 689 + i * 64, 27, C.text) })
    } else if (index === 11) {
      heading('Next stop:', 'Sepolia.', 'The next milestones are planned, not enabled in this local demo.', C.accent, 86)
      pill('PLANNED / FUTURE WORK', 116, 620, C.muted)
      rect(1010, 260, 740, 200, C.card)
      text('01', 1050, 325, 25, C.accent, 500, mono); text('Sepolia testing', 1130, 327, 40, C.text, 550)
      text('Take the workflow onto a public testnet.', 1050, 404, 27, C.muted)
      rect(1010, 505, 740, 200, C.card)
      text('02', 1050, 570, 25, C.accent, 500, mono); text('Wallet connection', 1130, 572, 40, C.text, 550)
      text('Let users interact through their own wallets.', 1050, 649, 27, C.muted)
    } else {
      logo(80, 145, 730)
      text('Mediator', 845, 373, 98, C.text, 650)
      text('A clearer path from', 850, 480, 48, C.text, 450)
      text('agreement to payment.', 850, 550, 48, C.accent, 550)
      pill('LOCAL DEMO / TEST ETH ONLY', 853, 645, C.muted)
      text('A SAFER WAY TO DEAL.', 857, 759, 20, C.muted, 500, mono)
    }
    ctx.restore()
    subtitle(time)
    const progress = clamp(time / 82.16)
    const gradient = ctx.createLinearGradient(0, 0, WIDTH, 0); gradient.addColorStop(0, '#8951db'); gradient.addColorStop(.75, '#be89ff'); gradient.addColorStop(1, '#34c8d1')
    ctx.fillStyle = '#181520'; ctx.fillRect(0, 1076, WIDTH, 4); ctx.fillStyle = gradient; ctx.fillRect(0, 1076, WIDTH * progress, 4)
  }
  return draw
}
