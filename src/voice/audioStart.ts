/**
 * "The app's voice has started": fired by both voices (natural and device) when sound begins,
 * so the pilot metrics can measure end of speech → first audio without the voice modules
 * depending on the app's state.
 */
type Listener = () => void;
const listeners = new Set<Listener>();

export function onAudioStart(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function emitAudioStart() {
  for (const l of listeners) l();
}
