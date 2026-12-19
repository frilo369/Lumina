export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

// A cached collection may only replace the snapshot it successfully decoded.
export function localCollection<T>(key: string, label: string, decode: (value: unknown) => T[]) {
  let snapshot: string | null | undefined
  let rows: T[] = []
  let error = ''
  try {
    const raw = localStorage.getItem(key)
    rows = decode(JSON.parse(raw ?? '[]'))
    snapshot = raw
  } catch {
    error = `Could not read the saved ${label}. Saving is disabled to protect the existing data. Reopen Lumina to retry.`
  }
  return {
    rows, error,
    write(raw: string) {
      if (error) throw new Error(error)
      if (localStorage.getItem(key) !== snapshot) {
        throw new Error(`The saved ${label} changed elsewhere. Reopen Lumina before saving.`)
      }
      writeLocalStores(localStorage, [{ key, value: raw }], 'save the ' + label)
      snapshot = raw
    },
  }
}

export function writeLocalStores(
  storage: StorageLike,
  ops: readonly { key: string; value: string | null }[],
  operation: string,
) {
  const snapshots = ops.map(op => ({ key: op.key, previous: storage.getItem(op.key) }))
  const applied: Array<{ key: string; previous: string | null }> = []
  try {
    for (let i = 0; i < ops.length; i++) {
      const { key, value } = ops[i]
      applied.push(snapshots[i])
      if (value === null) storage.removeItem(key)
      else storage.setItem(key, value)
    }
    for (const op of ops) {
      if (storage.getItem(op.key) !== op.value) {
        throw new Error('Stored data could not be verified on disk.')
      }
    }
  } catch (writeError) {
    let rollbackFailed = false
    for (let i = applied.length - 1; i >= 0; i--) {
      const { key, previous } = applied[i]
      try {
        if (storage.getItem(key) !== previous) {
          if (previous === null) storage.removeItem(key)
          else storage.setItem(key, previous)
        }
        if (storage.getItem(key) !== previous) rollbackFailed = true
      } catch {
        rollbackFailed = true
      }
    }
    const reason = writeError instanceof Error ? writeError.message : 'Storage write failed.'
    if (rollbackFailed) {
      throw new Error(`Could not ${operation} (${reason}), and rolling back previous local storage also failed. Export any intact data before restarting.`)
    }
    throw new Error(`Could not ${operation} (${reason}). Your previous local workspace was restored unchanged.`)
  }
}
