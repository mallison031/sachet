import film from '../../../video/sachet-demo.mp4'
import poster from '../../../video/poster.jpg'

const CHAT = 'https://sachet-bill.vercel.app/chat'
const FOR_SELLERS = 'https://github.com/mallison031/sachet/blob/main/docs/BILL_FORMAT.md'

/** The top of the public page: what Sachet is, a short film, and where to go next. */
export function Welcome() {
  return (
    <header className="welcome">
      <div className="welcome-words">
        <p className="brand">Sachet</p>
        <h1>A bill for AI that both sides sign</h1>
        <p>You pay for each piece of an answer as it arrives, on Stellar. Your app counts every character, and the seller signs every piece.</p>
        <p><strong>If the seller bills 12 characters for 10, you hold the proof.</strong></p>
        <div className="actions">
          <a className="button" href="#check">Check a bill</a>
          <a className="button quiet" href={CHAT}>Try the chat</a>
          <a className="button quiet" href={FOR_SELLERS}>Add it to your service</a>
        </div>
        <p><small>Free test money only. The chat runs on a free server, so the first visit can take a minute.</small></p>
      </div>
      <video controls playsInline preload="none" poster={poster} width={1920} height={1080} aria-label="Sachet in under a minute, with a voice and on-screen words">
        <source src={film} type="video/mp4" />
      </video>
    </header>
  )
}
