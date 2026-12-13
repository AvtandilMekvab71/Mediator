import { useState, type FormEvent } from 'react'
import { configError } from './config'
import type { Deal } from './lib/escrow'
import './App.css'

function App() {
  const [id, setId] = useState('')
  const [deal, setDeal] = useState<Deal | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setDeal(null)
    setError('')
    if (!/^[1-9]\d*$/.test(id.trim())) {
      setError('Enter a positive whole-number deal ID, such as 1.')
      return
    }
    setLoading(true)
    try {
      const { getDeal } = await import('./lib/escrow')
      setDeal(await getDeal(BigInt(id.trim())))
    } catch (cause) {
      // Keep transport internals out of the UI; display useful validation messages.
      setError(cause instanceof Error && cause.name === 'Error'
        ? cause.message : 'Could not read this deal. Check your Sepolia connection and contract configuration, then try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main>
      <header>
        <p className="network">Sepolia testnet · Read only</p>
        <h1>Mediator</h1>
        <p>An escrow safe for small online deals. The buyer locks funds, the seller delivers, and the buyer confirms to release payment.</p>
      </header>

      <section className="lookup" aria-labelledby="lookup-title">
        <h2 id="lookup-title">Deal lookup</h2>
        {configError ? <p role="status" className="notice">{configError}</p> : (
          <form onSubmit={lookup}>
            <label htmlFor="deal-id">Deal ID</label>
            <div className="input-row">
              <input id="deal-id" inputMode="numeric" placeholder="e.g. 1" value={id}
                onChange={event => setId(event.target.value)} disabled={loading} required />
              <button type="submit" disabled={loading}>{loading ? 'Looking up…' : 'Look up deal'}</button>
            </div>
          </form>
        )}
        <div aria-live="polite" aria-busy={loading}>
          {loading && <p>Reading the deal from Sepolia…</p>}
          {error && <p role="alert" className="error">{error}</p>}
          {deal && (
            <article>
              <h3>Deal #{deal.id.toString()}</h3>
              <dl>
                <dt>Status</dt><dd>{deal.status}</dd>
                <dt>Description</dt><dd>{deal.description || 'No description provided.'}</dd>
                <dt>Amount</dt><dd>{deal.amount} ETH</dd>
                <dt>Buyer</dt><dd className="address">{deal.buyer}</dd>
                <dt>Seller</dt><dd className="address">{deal.seller}</dd>
                <dt>Delivery deadline</dt><dd><time dateTime={deal.deliveryDeadline.toISOString()}>{deal.deliveryDeadline.toLocaleString()}</time></dd>
                <dt>Confirmation deadline</dt><dd><time dateTime={deal.confirmDeadline.toISOString()}>{deal.confirmDeadline.toLocaleString()}</time></dd>
              </dl>
              <p className="hint">Times use your device’s time zone. Deal details are a snapshot; look up again to refresh.</p>
            </article>
          )}
        </div>
      </section>
      <footer>Sepolia test ETH only. No wallet connection or transactions are available yet.</footer>
    </main>
  )
}

export default App
