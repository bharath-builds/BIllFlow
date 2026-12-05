# Speech recognition fine-tuning: architecture and evaluation plan (Kaggle, free)

Status: **plan only.** Nothing here has been run. Budget ₹0: Kaggle's free GPU quota, public datasets with open licences, and recordings made with consent.

## 1. Where we start

Measured on synthetic macOS voices (MULTILINGUAL_BENCHMARKS.md), intent correct out of 20:

| | hi | te | ta | mr | bn | en |
|---|---|---|---|---|---|---|
| IndicConformer 600M (CTC) | 10 | 19 | 16 | 15 | 14 | not supported |
| Whisper large-v3-turbo | 10 | 8 | 11 | 11 | 6 | 19 |

**Decision so far:**
- IndicConformer is the leading candidate for hi, te, ta, mr and bn.
- Whisper stays for English and for mixed-language evaluation.
- **Synthetic speech is not evidence about shopkeepers.** The first deliverable is a real-speech test set (section 4). Fine-tuning comes only after we have a real baseline.

## 2. The blocker to solve first: a trainable checkpoint

The copy of `ai4bharat/indic-conformer-600m-multilingual` on this Mac contains **only inference graphs** (ONNX and TorchScript, plus `model_onnx.py`). Those can't be fine-tuned.

Before any Kaggle time is spent:
- Find AI4Bharat's released **NeMo training checkpoints** for IndicConformer (per language or multilingual). Confirm their licence and that they match the model we benchmarked.
- **If none is available:** fall back to fine-tuning Whisper (small or turbo) with LoRA through Hugging Face PEFT, which is trainable as published. Then compare it against zero-shot IndicConformer on the same real test set.

Stop if neither is possible. Don't invent a substitute.

## 3. Data (open licences only; each to be checked before download)

| Use | Source | Why |
|---|---|---|
| Training: real, varied Indian speech | AI4Bharat **IndicVoices** (CC-BY-4.0, per its card) | Spontaneous and read speech from many districts and speakers, in all five regional languages |
| Training: extra read speech | Mozilla **Common Voice** (CC0) for hi, ta, mr, bn, te | More speakers; per-speaker IDs make splitting easy |
| Robustness | **MUSAN** noise (CC-BY-4.0) mixed in at 5–20 dB | Shop noise: traffic, TV, people talking |
| Domain text | Our own phrase lists: products in six languages, numbers, units, customer-name patterns | The words a kirana counter actually uses |
| Evaluation only, never trained on | Google **FLEURS** test split (CC-BY-4.0) for the five languages | Standard, comparable read-speech test |
| Evaluation only, never trained on | **BillFlow counter set**: the 120-command script (`tests/fixtures/human-speech/commands.json`) read by real people, with consent | What matters for us: intents, amounts, names |

**Rules:**
- **Speaker-disjoint splits.** No speaker appears in both training and evaluation.
- **Counter-set recordings never go to Kaggle.** They're scored only on the Mac, so the test can't leak into training.
- **No customer data is uploaded anywhere.**

## 4. Evaluation methodology

Every model is scored the same way, on the Mac, with the same scripts (`services/voice/bench_stt*.py` and `tests/live/stt-intent.livetest.ts`):

1. **WER and CER** per language, on FLEURS test and on the counter set.
2. **Intent accuracy:** the transcript goes through the app's parser, as today.
3. **Number accuracy:** quantities and amounts read back exactly ("डेढ़ किलो", "నూట యాభై"). A wrong number is a wrong bill, so this metric decides ties.
4. **Entity accuracy:** product and customer names resolved to the right catalogue entry.
5. **Clean and noisy:** the counter set again with MUSAN noise at 10 dB.
6. **Latency and memory on this Mac:** median and 90th-percentile time per command, real-time factor, peak memory. The model must still run on CPU, through onnxruntime, after export.

**Acceptance (all required):**
- Counter-set intent and number accuracy improve over zero-shot IndicConformer in each language, at 95% confidence (paired bootstrap over utterances).
- No language gets worse.
- English stays on Whisper, unchanged.
- Latency stays within 1.5× today's (about 55 ms per command).

## 5. Training architecture on Kaggle

Free tier, as published by Kaggle: a T4 ×2 or P100 GPU, a weekly GPU quota and a time limit per session. Every notebook saves checkpoints to `/kaggle/working` and can resume, because sessions end.

- **Notebook 1, data:** download the sets above, filter to hi/te/ta/mr/bn, resample to 16 kHz mono, normalise text (Unicode NFC, numerals to words as the model expects), and write NeMo manifests with speaker-disjoint train/dev splits. Output it as a private Kaggle dataset.
- **Notebook 2, fine-tune** (NeMo, fp16):
  - Start from the multilingual checkpoint; freeze the lower encoder layers; low learning rate.
  - Mix 70% IndicVoices, 20% Common Voice and 10% domain phrases (synthesised or recorded).
  - Validate every epoch on the dev split. Keep the best checkpoint by dev WER, and stop early after two epochs without improvement.
- **Notebook 3, export:** export the best checkpoint to ONNX in the same layout as today's model, so `bench_stt_indic.py` and the app's runtime work unchanged. Download it, then run every section-4 evaluation on the Mac.

**Cheaper option to try first (no GPU):** bias decoding towards our vocabulary, using hotword boosting or a small n-gram language model over product, number and unit words. That's measured with the same section-4 method. If it closes most of the gap, fine-tuning can wait.

## 6. Order of work

1. Record the counter set with real people (consent form, five regional languages plus English). Measure the zero-shot real baseline.
2. Settle the trainable-checkpoint question (section 2).
3. Try the decoding-bias option.
4. Kaggle data notebook, then fine-tune, then export.
5. Evaluate on the Mac and decide by the acceptance rules.

Each step ends with measured numbers in this folder. Nothing is reported that wasn't measured.
