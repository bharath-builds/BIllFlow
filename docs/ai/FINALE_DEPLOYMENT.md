# Finale deployment (₹0)

- **The web app.**
  - It is a static bundle (`npm run build` → `dist/`), served by any static host or by the existing Docker image (nginx).
  - The key-free fallback stays: no account, no AI, books on the device.
- **Local AI is per computer.** A hosted frontend (for example on Vercel) cannot be assumed to reach `localhost` services on every device:
  - Phones cannot reach a laptop's localhost.
  - Browsers may block HTTPS pages from calling `http://localhost`. Chrome's Private Network Access rules apply.

  So the demo runs the app from the same laptop (`npm run preview`, or the Docker image) with Ollama and the voice service beside it. The hosted copy runs in its basic mode and says so in Settings.
- **Phones.**
  - The microphone needs HTTPS, or localhost.
  - A phone on the same Wi-Fi can open the laptop's app only over HTTPS. A self-signed certificate triggers a warning; the honest option for the finale is to demo on the laptop, or to use the hosted copy in basic mode on the phone.
- **Model files.** Silero VAD is shipped in `public/models` (2.2 MB, MIT). The onnxruntime wasm (3.9 MB gzipped) is part of the build and loaded only when voice detection starts.
