// Per-action busy state shared across pages, so no second click can race a pending write.
import { create } from "zustand"
import { explainError, type Sent } from "@/lib/wallet"

export type Stage = "checking" | "signing" | "mining" | "storing" | "reading"

export const STAGE_TEXT: Record<Stage, string> = {
  checking: "Checking on Arc…",
  signing: "Confirm in your wallet…",
  mining: "Waiting for Arc…",
  storing: "Storing on Walrus, up to a minute…",
  reading: "Reading again…",
}

export interface Outcome {
  /** The Arc transaction, once mined. */
  sent?: Sent
  /** A Sui transaction digest or Walrus revision written by the server. */
  suiTx?: string
  note?: string
  error?: string
}

interface ActionStore {
  busy: Record<string, Stage>
  outcome: Record<string, Outcome>
  setStage: (key: string, s: Stage | null) => void
  setOutcome: (key: string, o: Outcome | null) => void
}

export const useActions = create<ActionStore>((set) => ({
  busy: {},
  outcome: {},
  setStage: (key, s) =>
    set((st) => {
      const busy = { ...st.busy }
      if (s) busy[key] = s
      else delete busy[key]
      return { busy }
    }),
  setOutcome: (key, o) =>
    set((st) => {
      const outcome = { ...st.outcome }
      if (o) outcome[key] = o
      else delete outcome[key]
      return { outcome }
    }),
}))

/**
 * Run one write under a key. The function receives a stage setter; whatever it returns is
 * kept as the outcome. A thrown error is kept in plain words, along with any tx already mined.
 */
export function useAction(key: string) {
  const stage = useActions((s) => s.busy[key] ?? null)
  const outcome = useActions((s) => s.outcome[key] ?? null)
  const run = async (fn: (stage: (s: Stage) => void, partial: Outcome) => Promise<Outcome>) => {
    const st = useActions.getState()
    if (st.busy[key]) return
    st.setOutcome(key, null)
    const partial: Outcome = {}
    try {
      const out = await fn((s) => useActions.getState().setStage(key, s), partial)
      useActions.getState().setOutcome(key, out)
    } catch (e) {
      useActions.getState().setOutcome(key, { ...partial, error: explainError(e) })
    } finally {
      useActions.getState().setStage(key, null)
    }
  }
  const clear = () => useActions.getState().setOutcome(key, null)
  return { stage, label: stage ? STAGE_TEXT[stage] : null, outcome, run, clear }
}
