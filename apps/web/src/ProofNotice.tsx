import { countCharacters, serializeProof, type OverchargeProof } from '@sachet/core'
import { download } from './download.js'

/** Tells a buyer that the seller billed too much, and lets them keep the evidence. */
export function ProofNotice({ proof }: { proof: OverchargeProof }) {
  return (
    <section className="proof" role="alert">
      <h2>The seller billed {proof.piece.units} characters for a piece that holds {countCharacters(proof.text)}</h2>
      <p>Nothing more will be paid to it. The seller signed that claim, so you can prove it to anyone. Save the proof, then check it on the bill page.</p>
      <button type="button" onClick={() => download('sachet-proof.json', 'application/json', serializeProof(proof))}>Save the proof</button>
      <p><small>The file holds the text of that one piece.</small></p>
    </section>
  )
}
