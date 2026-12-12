import type { Lang } from '../../types';

export const LISTENING_COPY: Record<Lang, { speakNow: string; transcribing: string; working: string }> = {
  hi: { speakNow: 'अब बोलिए…', transcribing: 'आपकी बात लिख रहा हूँ…', working: 'आपकी बात समझ रहा हूँ…' },
  te: { speakNow: 'ఇప్పుడు మాట్లాడండి…', transcribing: 'మీ మాటలను అక్షరాలుగా మారుస్తున్నాను…', working: 'మీ మాటలను అర్థం చేసుకుంటున్నాను…' },
  ta: { speakNow: 'இப்போது பேசுங்கள்…', transcribing: 'உங்கள் பேச்சை எழுத்தாக்குகிறேன்…', working: 'உங்கள் கோரிக்கையைப் புரிந்துகொள்கிறேன்…' },
  mr: { speakNow: 'आता बोला…', transcribing: 'तुमचे बोलणे लिहित आहे…', working: 'तुमचे म्हणणे समजून घेत आहे…' },
  bn: { speakNow: 'এখন বলুন…', transcribing: 'আপনার কথা লিখছি…', working: 'আপনার কথা বুঝছি…' },
  en: { speakNow: 'Speak now…', transcribing: 'Transcribing your speech…', working: 'Working on your command…' },
};
