import { createSignal } from 'solid-js'

const [comfortable, setComfortable] = createSignal(false)

export { comfortable, setComfortable }

export const rowHeight = () => (comfortable() ? 2 : 1)
