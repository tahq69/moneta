import { useEffect, useRef, useState } from 'react'

const PAUSE = 300 // ms without a change before the question is asked

/**
 * What the server says about something that people are changing. It is asked a moment after the last change, and
 * an answer that comes too late is dropped. Until the next one comes, the old one stays.
 * @param question stands for everything the answer depends on. Undefined: there is nothing to ask.
 */
export function useAnswer<Answer>(question: string | undefined, onAsk: () => Promise<Answer>) {
  const [last, setLast] = useState<{ question?: string; answer?: Answer; problem?: string }>({})
  const ask = useRef(onAsk)
  const first = useRef(true)
  useEffect(() => {
    ask.current = onAsk
  })

  useEffect(() => {
    if (question === undefined) return
    let wanted = true
    const timer = setTimeout(
      () => {
        first.current = false
        ask.current().then(
          (answer) => wanted && setLast({ question, answer }),
          (problem: Error) => wanted && setLast({ question, problem: problem.message }),
        )
      },
      first.current ? 0 : PAUSE,
    )
    return () => {
      wanted = false
      clearTimeout(timer)
    }
  }, [question])

  const waiting = question !== undefined && last.question !== question
  return { problem: last.problem, answer: question === undefined ? undefined : last.answer, waiting }
}
