import { useEffect, useRef, useState, type FormEvent } from 'react'
import * as demo from './lib/demo'
import './App.css'

type Snapshot = Awaited<ReturnType<typeof demo.snapshot>>
type Toast = { id: number; state: 'pending' | 'confirmed' | 'failed'; title: string; detail: string; hash?: string }
type IconName = 'shield' | 'arrow' | 'clock' | 'check' | 'copy' | 'close' | 'refresh' | 'plus' | 'box'
const units = { minutes: 60, hours: 3600, days: 86400 }
const roleDescriptions = ['Resolve disputes', 'Create & fund deals', 'Deliver & get paid', 'Try public release']

function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, string> = {
    shield: 'M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z M8 12l3 3 5-6',
    arrow: 'M5 12h14m-6-6 6 6-6 6', clock: 'M12 8v4l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    check: 'm5 12 4 4L19 6', copy: 'M9 9h11v11H9z M15 5V3H3v12h2', close: 'm6 6 12 12M6 18 18 6',
    refresh: 'M20 7v5h-5 M4 17v-5h5 M6 7a7 7 0 0 1 12-1l2 6 M4 12l2 6a7 7 0 0 0 12-1',
    plus: 'M12 5v14M5 12h14', box: 'm3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4M12 11v10M7 5l9 4',
  }
  return <svg className={`icon ${className}`} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}

function countdown(deadline: bigint, now: bigint) {
  const seconds = deadline - now
  if (seconds <= 0n) return 'Deadline reached'
  const days = seconds / 86400n
  const hours = seconds % 86400n / 3600n
  const minutes = seconds % 3600n / 60n
  return `${days > 0n ? `${days}d ` : ''}${days > 0n || hours > 0n ? `${hours}h ` : ''}${minutes}m ${seconds % 60n}s`
}
function timestamp(value: bigint) { return new Date(Number(value) * 1000).toLocaleString() }
function shortAddress(value: string) { return `${value.slice(0, 6)}...${value.slice(-4)}` }
function receiptHash(result: unknown): string | undefined {
  if (result && typeof result === 'object' && 'transactionHash' in result && typeof result.transactionHash === 'string') return result.transactionHash
}

function ToastCard({ toast, dismiss }: { toast: Toast; dismiss: () => void }) {
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  async function copyHash() {
    try {
      await navigator.clipboard.writeText(toast.hash!)
      setCopied(true); setCopyFailed(false)
    } catch { setCopyFailed(true) }
  }
  return <div className={`toast ${toast.state}`} role={toast.state === 'failed' ? 'alert' : 'status'}>
    <div className="toast-symbol">{toast.state === 'pending' ? <span className="spinner" /> : <Icon name={toast.state === 'confirmed' ? 'check' : 'close'} />}</div>
    <div className="toast-body"><strong>{toast.title}</strong><p>{toast.detail}</p>
      {toast.hash && <><button className="hash-button mono" onClick={() => void copyHash()} aria-label="Copy transaction hash"><Icon name="copy" />{copied ? 'Copied' : `Copy hash ${shortAddress(toast.hash)}`}</button>
        {copyFailed && <p className="mono selectable">Copy manually: {toast.hash}</p>}</>}
    </div>
    {toast.state !== 'pending' && <button className="icon-button" onClick={dismiss} aria-label="Dismiss notification"><Icon name="close" /></button>}
  </div>
}

function Timeline({ status }: { status: demo.DemoDeal['status'] }) {
  const step = status === 'Funded' ? 0 : status === 'Completed' || status === 'Refunded' ? 2 : 1
  // A refunded snapshot does not tell us whether delivery happened before arbitration.
  const steps = ['Funded', status === 'Disputed' ? 'Disputed' : status === 'Refunded' ? 'Closed' : 'Delivered', status === 'Refunded' ? 'Refunded' : 'Completed']
  return <ol className={`timeline ${status}`} aria-label="Deal progress">{steps.map((label, index) => <li key={label} className={index === step ? 'current' : index < step ? 'done' : ''} aria-current={index === step ? 'step' : undefined}>
    <span className="step-dot">{index < step ? <Icon name="check" /> : index + 1}</span><span>{label}</span>
  </li>)}</ol>
}

type RunAction = (key: string, title: string, action: () => Promise<unknown>, transaction?: boolean) => Promise<void>
function DealCard({ deal, data, role, pending, run }: { deal: demo.DemoDeal; data: Snapshot; role: demo.Role; pending: string | null; run: RunAction }) {
  const account = data.accounts[demo.roles.indexOf(role)].toLowerCase()
  const buyer = account === deal.buyer.toLowerCase()
  const seller = account === deal.seller.toLowerCase()
  let primary: { label: string; action: () => Promise<unknown> } | undefined
  let secondary: typeof primary
  let waiting = 'Deal settled'
  let hint = 'The full payment has been settled. No further action is needed.'
  const deliveryOpen = data.now < deal.deliveryDeadline
  const confirmationOpen = data.now < deal.confirmDeadline
  if (deal.status === 'Funded') {
    if (deliveryOpen) {
      waiting = 'Waiting for the seller to deliver'
      hint = 'The seller must mark delivery before the delivery deadline.'
      if (seller) primary = { label: 'Mark as delivered', action: () => demo.markDelivered(role, deal.id) }
    } else {
      waiting = 'Waiting for the buyer to claim a refund'
      hint = 'Delivery was not marked in time. The buyer can reclaim the full payment.'
      if (buyer) primary = { label: 'Claim refund', action: () => demo.claimRefund(role, deal.id) }
    }
  } else if (deal.status === 'Delivered') {
    if (confirmationOpen) {
      waiting = 'Waiting for the buyer to confirm'
      hint = 'The buyer can confirm receipt or open a dispute before the deadline.'
      if (buyer) {
        primary = { label: 'Confirm receipt', action: () => demo.confirmReceipt(role, deal.id) }
        secondary = { label: 'Open dispute', action: () => demo.openDispute(role, deal.id) }
      }
    } else {
      primary = { label: 'Release payment', action: () => demo.release(role, deal.id) }
      hint = 'The confirmation window has ended. Any account can release payment to the seller.'
    }
  } else if (deal.status === 'Disputed') {
    waiting = 'Waiting for the arbiter to decide'
    hint = 'Funds stay locked until the arbiter pays the seller or refunds the buyer.'
    if (role === 'Arbiter') {
      primary = { label: 'Pay seller', action: () => demo.resolveDispute(role, deal.id, true) }
      secondary = { label: 'Refund buyer', action: () => demo.resolveDispute(role, deal.id, false) }
    }
  }
  const deadline = deal.status === 'Funded' ? deal.deliveryDeadline : deal.confirmDeadline
  const active = deal.status === 'Funded' || deal.status === 'Delivered'
  const actionKey = `deal-${deal.id}`
  return <article className="deal-card">
    <div className="deal-topline"><span className="eyebrow mono">DEAL #{deal.id.toString().padStart(3, '0')}</span><span className={`badge ${deal.status}`}><span />{deal.status}</span></div>
    <h3 className="deal-amount mono">{deal.amount}<span> ETH</span></h3>
    <p className="description">{deal.description || 'Untitled deal'}</p>
    <Timeline status={deal.status} />
    <div className="participants"><span>Buyer <span className="mono" title={deal.buyer}>{shortAddress(deal.buyer)}</span></span><Icon name="arrow" /><span>Seller <span className="mono" title={deal.seller}>{shortAddress(deal.seller)}</span></span></div>
    <div className="deadline-box"><div><span className="muted">{active ? deal.status === 'Funded' ? 'Delivery window' : 'Confirmation window' : deal.status === 'Disputed' ? 'Arbitration' : 'Payment'}</span>
      <strong className="mono">{active ? countdown(deadline, data.now) : deal.status === 'Disputed' ? 'Decision pending' : deal.status === 'Refunded' ? 'Returned to buyer' : 'Released to seller'}</strong></div><Icon name={active ? 'clock' : deal.status === 'Disputed' ? 'shield' : 'check'} /></div>
    <dl className="deadline-details"><div><dt>Delivery deadline</dt><dd className="mono">{timestamp(deal.deliveryDeadline)}</dd></div><div><dt>Confirm by</dt><dd className="mono">{timestamp(deal.confirmDeadline)}</dd></div></dl>
    <div className="card-actions"><button className={primary ? 'primary' : 'waiting-button'} disabled={!!pending || !primary} onClick={() => primary && void run(actionKey, primary.label, primary.action)}>
      {pending === actionKey ? <><span className="spinner" />Confirming...</> : primary ? <>{primary.label}<Icon name="arrow" /></> : waiting}
    </button>{secondary && <button className="secondary" disabled={!!pending} onClick={() => void run(actionKey, secondary.label, secondary.action)}>{secondary.label}</button>}</div>
    <p className="card-hint">{hint}</p>
  </article>
}

function App() {
  const [role, setRole] = useState<demo.Role>('Buyer')
  const [data, setData] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [toasts, setToasts] = useState<Toast[]>([])
  const [changedBalances, setChangedBalances] = useState<number[]>([])
  const [amount, setAmount] = useState('1')
  const [description, setDescription] = useState('Demo shop order')
  const [delivery, setDelivery] = useState('1')
  const [confirm, setConfirm] = useState('2')
  const [deliveryUnit, setDeliveryUnit] = useState<keyof typeof units>('hours')
  const [confirmUnit, setConfirmUnit] = useState<keyof typeof units>('days')
  const lastSnapshot = useRef<Snapshot | null>(null)
  const locked = useRef(false)
  const snapshotVersion = useRef(0)
  const toastId = useRef(0)
  const createRef = useRef<HTMLHeadingElement>(null)
  const bytes = new TextEncoder().encode(description).length

  function applySnapshot(next: Snapshot) {
    const before = lastSnapshot.current
    if (before) {
      const changed = next.balances.flatMap((balance, index) => balance !== before.balances[index] ? [index] : [])
      if (changed.length) setChangedBalances(changed)
    }
    lastSnapshot.current = next
    setData(next)
    setError('')
  }

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    // Poll mined snapshots; never extrapolate blockchain time from the computer clock.
    async function poll() {
      if (!locked.current) {
        const version = snapshotVersion.current
        try {
          const next = await demo.snapshot()
          if (active && !locked.current && version === snapshotVersion.current) applySnapshot(next)
        } catch (cause) {
          if (active && !locked.current && version === snapshotVersion.current) { setError(demo.friendlyError(cause)); setData(null) }
        } finally { if (active) setLoading(false) }
      }
      if (active) timer = setTimeout(() => void poll(), 2000)
    }
    void poll()
    return () => { active = false; clearTimeout(timer) }
  }, [])

  useEffect(() => {
    if (!changedBalances.length) return
    const timer = setTimeout(() => setChangedBalances([]), 2400)
    return () => clearTimeout(timer)
  }, [changedBalances])

  async function run(key: string, title: string, action: () => Promise<unknown>, transaction = true) {
    if (locked.current) return
    locked.current = true
    // Discard polls that started before this action, so they cannot overwrite its receipt snapshot.
    snapshotVersion.current++
    setPending(key); setError('')
    const id = ++toastId.current
    const update = (state: Toast['state'], detail: string, hash?: string) => setToasts(previous => {
      const next = { id, state, title: `${title}${state === 'pending' ? ' - pending' : state === 'confirmed' ? ' - confirmed' : ' - failed'}`, detail, hash }
      return [...previous.filter(toast => toast.id !== id).slice(-3), next]
    })
    update('pending', transaction ? 'Confirming on the local chain. Keep this page open.' : 'Updating the local chain snapshot.')
    let result: unknown
    try {
      result = await action()
    } catch (cause) {
      update('failed', demo.friendlyError(cause))
      try { applySnapshot(await demo.snapshot()) } catch (refreshError) { setError(demo.friendlyError(refreshError)); setData(null) }
      locked.current = false; setPending(null)
      return
    }
    update('confirmed', transaction ? 'Transaction confirmed. Payment and deal status are updated below.' : 'Local chain updated.', receiptHash(result))
    try { applySnapshot(await demo.snapshot()) }
    catch (cause) { setError(`Action succeeded, but refresh failed. ${demo.friendlyError(cause)}`); setData(null) }
    finally { locked.current = false; setPending(null) }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run('create', 'Create deal', () => demo.createDeal(role, amount, description, Number(delivery) * units[deliveryUnit], Number(confirm) * units[confirmUnit]))
  }
  function firstDeal() {
    setRole('Buyer')
    // Focus after the Buyer form is rendered, including when Buyer is already selected.
    requestAnimationFrame(() => { createRef.current?.focus(); createRef.current?.scrollIntoView({ block: 'center' }) })
  }
  const activeCount = data?.deals.filter(deal => !['Completed', 'Refunded'].includes(deal.status)).length ?? 0
  const sortedDeals = data ? [...data.deals].sort((a, b) => role === 'Arbiter' && (a.status === 'Disputed') !== (b.status === 'Disputed') ? Number(b.status === 'Disputed') - Number(a.status === 'Disputed') : Number(b.id - a.id)) : []

  return <>
    <header className="site-header"><div className="header-inner"><a className="brand" href="#main" aria-label="Mediator home"><img src="/mediator-logo.jpeg" width="48" height="48" alt="" /><span>Mediator<span className="brand-caption">A safer way to deal.</span></span></a>
      <span className="network-pill"><span className={`connection-dot ${data ? 'connected' : ''}`} />Local demo<span className="network-id mono">31337</span></span></div></header>
    <main id="main">
      <section className="hero" aria-labelledby="hero-title"><div><p className="eyebrow">TRUST, BUILT INTO EVERY DEAL</p><h1 id="hero-title">Your deal.<br />A safer <span>journey.</span></h1><p className="hero-copy">Lock funds. Deliver with confidence. Release payment when the deal is done.</p><p className="local-note"><Icon name="shield" />Local simulation. Test ETH only. No wallet needed.</p></div>
        <div className="hero-art"><img src="/mediator-logo.jpeg" width="340" height="340" alt="Purple origami boat carrying an Ethereum symbol over glowing waves" /><span className="art-caption">AGREEMENT. ASSURANCE. MEDIATOR.</span></div></section>

      <section className="account-section" aria-labelledby="accounts-title"><div className="section-heading"><div><p className="eyebrow">STEP INTO A ROLE</p><h2 id="accounts-title">One demo. Every perspective.</h2></div><button className="icon-button refresh-button" disabled={!!pending || loading} onClick={() => void run('refresh', 'Refresh', async () => {}, false)} aria-label="Refresh balances and deals"><Icon name="refresh" /></button></div>
        <div className="roles" aria-busy={loading}>{demo.roles.map((name, index) => <button key={name} className={`role-pill ${role === name ? 'selected' : ''} ${changedBalances.includes(index) ? 'balance-changed' : ''}`} disabled={!!pending} onClick={() => setRole(name)} aria-pressed={role === name}>
          <span className="role-title"><span className="role-number mono">0{index}</span>{name}{role === name && <Icon name="check" />}</span><span className="role-description">{roleDescriptions[index]}</span>
          <strong className="balance mono" title={data ? `${data.balances[index]} ETH` : undefined}>{loading ? <span className="skeleton balance-skeleton" /> : data ? <>{Number(data.balances[index]).toFixed(6)} <span>ETH</span></> : '-- ETH'}</strong>
        </button>)}</div>
        <div className="account-meta"><span>Acting as <strong>{role}</strong>{data && <span className="mono selected-address" title={data.accounts[demo.roles.indexOf(role)]}>{data.accounts[demo.roles.indexOf(role)]}</span>}</span><span>Public Hardhat test accounts</span></div>
      </section>

      {error && <div className="error-banner" role="alert"><Icon name="shield" /><div><strong>Let's get the demo connected</strong><p>{error}</p></div></div>}

      {data?.chainId === 31337 && <section className="demo-tool" aria-labelledby="time-title"><div className="demo-tool-main"><span className="tool-icon"><Icon name="clock" /></span><div><div className="tool-title"><h2 id="time-title">Fast-forward the story</h2><span className="demo-label">Local demo</span></div><p>Test a deadline in seconds. Skip time and mine a new block.</p></div></div>
        <div className="time-controls">{[[3600, '+1 hour'], [86400, '+1 day'], [259200, '+3 days']].map(([seconds, label]) => <button className="secondary mono" key={seconds} disabled={!!pending} onClick={() => void run(`time-${seconds}`, `Skip ${label}`, () => demo.skipTime(Number(seconds)), false)}>{pending === `time-${seconds}` ? <span className="spinner" /> : <Icon name="plus" />}{label}</button>)}</div>
        <div className="chain-time"><span>Current chain time <strong className="mono">{timestamp(data.now)}</strong></span><span className="muted">Countdowns follow mined blocks, never your device clock.</span></div>
      </section>}

      <div className={`workspace ${role !== 'Buyer' ? 'full-width' : ''}`}>
        {role === 'Buyer' && <section className="panel create-panel" aria-labelledby="create-title"><div className="section-heading"><div><p className="eyebrow">MAKE IT OFFICIAL</p><h2 id="create-title" ref={createRef} tabIndex={-1}>Create a deal</h2></div><Icon name="plus" /></div><p className="muted intro">You're the buyer. Seller #2 will deliver, and your test ETH stays in escrow until settlement.</p>
          <form onSubmit={create}><fieldset disabled={!!pending || !data}>
            <label htmlFor="amount">Amount</label><div className="amount-input"><input id="amount" className="mono" required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="1.00" /><span className="mono">ETH</span></div>
            <label htmlFor="description">What's the deal?</label><textarea id="description" value={description} onChange={e => setDescription(e.target.value)} rows={3} aria-describedby="byte-count" placeholder="Describe what the seller will deliver" /><p id="byte-count" className={`byte-count mono ${bytes > 280 ? 'over-limit' : ''}`}>{bytes} / 280 bytes</p>
            <label htmlFor="delivery">Delivery deadline <span className="label-note">from now</span></label><div className="input-row"><input id="delivery" className="mono" required type="number" min="1" step="1" value={delivery} onChange={e => setDelivery(e.target.value)} /><select aria-label="Delivery time unit" value={deliveryUnit} onChange={e => setDeliveryUnit(e.target.value as keyof typeof units)}>{Object.keys(units).map(unit => <option key={unit}>{unit}</option>)}</select></div>
            <label htmlFor="confirmation">Confirmation deadline <span className="label-note">from now</span></label><div className="input-row"><input id="confirmation" className="mono" required type="number" min="1" step="1" value={confirm} onChange={e => setConfirm(e.target.value)} /><select aria-label="Confirmation time unit" value={confirmUnit} onChange={e => setConfirmUnit(e.target.value as keyof typeof units)}>{Object.keys(units).map(unit => <option key={unit}>{unit}</option>)}</select></div>
            <p className="form-note"><Icon name="clock" />Confirmation must be later than delivery. Both windows start at the current chain time.</p>
            <button className="primary create-button" type="submit" disabled={bytes > 280}>{pending === 'create' ? <><span className="spinner" />Confirming...</> : <><Icon name="shield" />Create & lock ETH<Icon name="arrow" /></>}</button>
          </fieldset></form><p className="form-footer">Simulated funds. Real peace of mind.</p>
        </section>}
        <section className="deals-section" aria-labelledby="deals-title" aria-busy={loading || !!pending}><div className="section-heading"><div><p className="eyebrow">YOUR ESCROW ACTIVITY</p><h2 id="deals-title">{role === 'Arbiter' ? 'Review & resolve' : 'Deal overview'} <span className="count mono">{data?.deals.length ?? 0}</span></h2></div>{data && <span className="active-count mono">{activeCount} active</span>}</div>
          {role === 'Arbiter' && <p className="muted">Disputed deals appear first. Choose where the full payment goes.</p>}
          {loading ? <div className="deal-grid">{[0, 1].map(index => <div className="deal-card skeleton-card" key={index} aria-label="Loading deal"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-amount" /><div className="skeleton skeleton-line" /><div className="skeleton skeleton-timeline" /><div className="skeleton skeleton-button" /></div>)}</div> : !data ? <div className="empty-state"><span className="empty-icon"><Icon name="shield" /></span><h3>Your demo is a connection away</h3><p>Start the local chain and deploy the contract. This page reconnects automatically.</p><button className="secondary" disabled={!!pending} onClick={() => void run('refresh', 'Reconnect', async () => {}, false)}><Icon name="refresh" />Try again</button></div> : data.deals.length === 0 ? <div className="empty-state"><span className="empty-icon"><Icon name="box" /></span><h3>Good deals start here.</h3><p>Create your first deal, then switch roles to follow the payment from start to finish.</p><button className="primary" onClick={firstDeal}><Icon name="plus" />Create your first deal</button><span className="muted">Takes less than a minute. Only test ETH.</span></div> : <div className="deal-grid">{sortedDeals.map(deal => <DealCard key={deal.id.toString()} deal={deal} data={data} role={role} pending={pending} run={run} />)}</div>}
        </section>
      </div>
      <footer><span className="footer-brand"><Icon name="shield" />Mediator <span>Built for a fair exchange.</span></span><span>Local Hardhat demo / 31337 / No real funds</span><p>Restarting Hardhat clears the demo. Deploy again and restart Vite to begin a new session.</p></footer>
    </main>
    <aside className="toast-stack" aria-label="Action notifications">{toasts.map(toast => <ToastCard key={toast.id} toast={toast} dismiss={() => setToasts(previous => previous.filter(item => item.id !== toast.id))} />)}</aside>
  </>
}
export default App
