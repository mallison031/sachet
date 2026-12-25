import type { Check } from '@sachet/core'

/** Lists each check of a bill, with what went wrong under the ones that failed. */
export function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="checks">
      {checks.map(({ name, problems }) => (
        <li key={name} data-ok={problems.length === 0}>
          {name}
          {problems.slice(0, 3).map((problem) => <small key={problem}>{problem}</small>)}
          {problems.length > 3 && <small>And {problems.length - 3} more like this</small>}
        </li>
      ))}
    </ul>
  )
}
