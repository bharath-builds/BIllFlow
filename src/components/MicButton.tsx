import { Loader2, Mic, Square, Volume2 } from 'lucide-react';
import { cancelVoice, startListening, stopListening } from '../state/voiceController';
import { useStore } from '../state/store';

/**
 * The microphone. `hero` is the large home-screen button (~40% of a phone's
 * width); `compact` is the floating button on other screens.
 */
export function MicButton({ size = 'compact', className = '' }: { size?: 'hero' | 'compact' | 'inline' | 'pill'; className?: string }) {
  const status = useStore((s) => s.voice.status);
  const listening = status === 'listening';
  const speaking = status === 'speaking';
  const processing = status === 'processing' || status === 'transcribing';

  const onClick = () => {
    if (listening) stopListening();
    else if (speaking || processing) cancelVoice();
    else startListening();
  };

  const label = listening ? 'Stop listening' : speaking ? 'Stop speaking' : processing ? 'Cancel voice command' : 'Tap and speak a command';
  const dims =
    size === 'hero'
      ? 'h-[min(40vw,11rem)] w-[min(40vw,11rem)]'
      : size === 'inline'
        ? 'h-14 w-14'
        : size === 'pill'
          ? 'h-11 w-11'
          : 'h-16 w-16 shadow-soft';
  const iconSize = size === 'hero' ? 52 : size === 'pill' ? 21 : 26;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={listening}
      aria-busy={processing || undefined}
      data-testid={size === 'hero' ? 'mic-hero' : 'mic'}
      className={`relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full text-white transition-[background-color,transform] duration-200 active:scale-95 ${
        listening ? 'anim-pulse bg-emerald-deep' : 'bg-emerald hover:bg-emerald-deep'
      } ${dims} ${className}`}
    >
      {processing ? (
        <Loader2 size={iconSize} className="animate-spin" aria-hidden />
      ) : listening ? (
        <Square size={iconSize * 0.7} fill="currentColor" aria-hidden />
      ) : speaking ? (
        <Volume2 size={iconSize} aria-hidden />
      ) : (
        <Mic size={iconSize} strokeWidth={1.75} aria-hidden />
      )}
    </button>
  );
}
